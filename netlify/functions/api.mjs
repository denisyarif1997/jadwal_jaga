import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from 'node:crypto'
import { createClient } from '@libsql/client/http'

const SESSION_COOKIE = 'pic_jaga_session'
const SESSION_SECONDS = 12 * 60 * 60
let db
let initialized

const schema = [
  `CREATE TABLE IF NOT EXISTS jabatan (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nama TEXT NOT NULL COLLATE NOCASE UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )`,
  `CREATE TABLE IF NOT EXISTS akun_login (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nama TEXT NOT NULL,
    username TEXT NOT NULL COLLATE NOCASE UNIQUE,
    password_hash TEXT NOT NULL,
    jabatan_id INTEGER REFERENCES jabatan(id) ON DELETE SET NULL,
    aktif INTEGER NOT NULL DEFAULT 1,
    session_version INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )`,
  `CREATE TABLE IF NOT EXISTS wilayah (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nama TEXT NOT NULL UNIQUE,
    aktif INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )`,
  `CREATE TABLE IF NOT EXISTS shift (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nama TEXT NOT NULL COLLATE NOCASE UNIQUE,
    kode TEXT NOT NULL COLLATE NOCASE UNIQUE,
    jam_mulai TEXT NOT NULL DEFAULT '',
    jam_selesai TEXT NOT NULL DEFAULT '',
    aktif INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )`,
  `CREATE TABLE IF NOT EXISTS user (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nama TEXT NOT NULL,
    no_hp TEXT,
    wilayah_id INTEGER REFERENCES wilayah(id) ON DELETE SET NULL,
    role TEXT NOT NULL DEFAULT 'support' CHECK(role IN ('admin','support')),
    jenis_support TEXT NOT NULL DEFAULT 'dispatcher' CHECK(jenis_support IN ('dispatcher','resolver')),
    login_account_id INTEGER REFERENCES akun_login(id) ON DELETE SET NULL,
    aktif INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )`,
  `CREATE TABLE IF NOT EXISTS rumah_sakit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nama TEXT NOT NULL,
    iprs TEXT NOT NULL UNIQUE,
    tingkat_keramaian_grup TEXT NOT NULL DEFAULT 'hijau' CHECK(tingkat_keramaian_grup IN ('hijau','kuning','merah')),
    wilayah_id INTEGER REFERENCES wilayah(id) ON DELETE SET NULL,
    aktif INTEGER NOT NULL DEFAULT 1,
    kontak_it TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )`,
  `CREATE TABLE IF NOT EXISTS nama_support_jaga (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id TEXT NOT NULL,
    tanggal TEXT NOT NULL,
    rumah_sakit_id INTEGER NOT NULL REFERENCES rumah_sakit(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    shift_id INTEGER REFERENCES shift(id) ON DELETE SET NULL,
    bobot INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )`,
  `CREATE TABLE IF NOT EXISTS jadwal_jaga_v2 (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id TEXT NOT NULL,
    tanggal TEXT NOT NULL,
    rumah_sakit_id INTEGER NOT NULL REFERENCES rumah_sakit(id) ON DELETE CASCADE,
    dispatcher_id INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    resolver_id INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    shift_id INTEGER REFERENCES shift(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )`,
  `CREATE TABLE IF NOT EXISTS jadwal_share (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT NOT NULL UNIQUE,
    version TEXT NOT NULL CHECK(version IN ('v1','v2')),
    tanggal TEXT NOT NULL,
    shift_id INTEGER,
    token_ciphertext TEXT,
    token_migrated INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS bookmark (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nama TEXT NOT NULL,
    url TEXT NOT NULL,
    deskripsi TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )`,
  `CREATE TABLE IF NOT EXISTS kendala_rs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rumah_sakit_id INTEGER NOT NULL REFERENCES rumah_sakit(id) ON DELETE CASCADE,
    no_ticket TEXT NOT NULL DEFAULT '',
    operan_ke TEXT NOT NULL DEFAULT '',
    judul TEXT NOT NULL,
    deskripsi TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'baru' CHECK(status IN ('baru','diproses','selesai')),
    prioritas TEXT NOT NULL DEFAULT 'proses' CHECK(prioritas IN ('backlog','proses','complete')),
    tanggal_tindak_lanjut TEXT,
    pinned INTEGER NOT NULL DEFAULT 0 CHECK(pinned IN (0,1)),
    created_by_name TEXT,
    updated_by_name TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS log_aktivitas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_nama TEXT NOT NULL,
    actor_username TEXT NOT NULL,
    aksi TEXT NOT NULL,
    kategori TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )`,
  'CREATE INDEX IF NOT EXISTS idx_jaga_tanggal ON nama_support_jaga(tanggal)',
  'CREATE INDEX IF NOT EXISTS idx_jaga_user ON nama_support_jaga(user_id)',
  'CREATE INDEX IF NOT EXISTS idx_jaga_rs ON nama_support_jaga(rumah_sakit_id)',
  'CREATE INDEX IF NOT EXISTS idx_jaga_v2_tanggal ON jadwal_jaga_v2(tanggal)',
  'CREATE INDEX IF NOT EXISTS idx_kendala_rs_status ON kendala_rs(status,pinned,tanggal_tindak_lanjut)',
  'CREATE INDEX IF NOT EXISTS idx_log_created ON log_aktivitas(created_at DESC, id DESC)',
]

function jsonResponse(statusCode, body, extraHeaders = {}) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  }
}

function constantTimeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left ?? ''))
  const rightBuffer = Buffer.from(String(right ?? ''))
  if (leftBuffer.length !== rightBuffer.length) {
    timingSafeEqual(leftBuffer, Buffer.alloc(leftBuffer.length))
    return false
  }
  return timingSafeEqual(leftBuffer, rightBuffer)
}

function sessionSecret() {
  const secret = process.env.SESSION_SECRET
  if (!secret || secret.length < 32) {
    throw new Error('SESSION_SECRET harus diatur dengan minimal 32 karakter')
  }
  return secret
}

function scheduleShareEncryptionKey() {
  return createHmac('sha256', sessionSecret())
    .update('jadwal-share-token-encryption-v1')
    .digest()
}

function encryptScheduleShareToken(token) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', scheduleShareEncryptionKey(), iv)
  cipher.setAAD(Buffer.from('jadwal-share-token-v1'))
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])
  return `v1:${Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url')}`
}

function decryptScheduleShareToken(value) {
  const [version, encoded] = String(value || '').split(':')
  const payload = Buffer.from(encoded || '', 'base64url')
  if (version !== 'v1' || payload.length < 29) {
    throw new Error('Token tautan jadwal tersimpan tidak valid')
  }
  const decipher = createDecipheriv('aes-256-gcm', scheduleShareEncryptionKey(), payload.subarray(0, 12))
  decipher.setAAD(Buffer.from('jadwal-share-token-v1'))
  decipher.setAuthTag(payload.subarray(12, 28))
  return Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]).toString('utf8')
}

function signedSession(identity) {
  const payload = Buffer.from(JSON.stringify({
    ...identity,
    expiresAt: Math.floor(Date.now() / 1000) + SESSION_SECONDS,
  })).toString('base64url')
  const signature = createHmac('sha256', sessionSecret()).update(payload).digest('base64url')
  return `${payload}.${signature}`
}

function sessionExpiry(token) {
  const payload = token.slice(0, token.lastIndexOf('.'))
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).expiresAt * 1000
}

function getCookie(event, name) {
  const cookies = event.headers.cookie || event.headers.Cookie || ''
  const item = cookies.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))
  return item ? decodeURIComponent(item.slice(name.length + 1)) : ''
}

function readSession(event) {
  const value = getCookie(event, SESSION_COOKIE)
  const separator = value.lastIndexOf('.')
  if (separator < 1) return null
  const payload = value.slice(0, separator)
  const supplied = Buffer.from(value.slice(separator + 1))
  const expected = Buffer.from(createHmac('sha256', sessionSecret()).update(payload).digest('base64url'))
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (data.expiresAt <= Math.floor(Date.now() / 1000)) return null
    if (data.type === 'admin' && data.username === process.env.ADMIN_USERNAME) return data
    if (data.type === 'account' && Number.isInteger(data.accountId) && Number.isInteger(data.sessionVersion)) return data
    return null
  } catch {
    return null
  }
}

async function authenticatedSession(event) {
  const session = readSession(event)
  if (!session) return null
  if (session.type === 'admin') {
    return { ...session, nama: 'Admin Utama', username: session.username }
  }
  await initialize()
  const accounts = await execute(
    'SELECT nama,username,aktif,session_version FROM akun_login WHERE id=?',
    [session.accountId],
  )
  if (!accounts.length || !accounts[0].aktif || accounts[0].session_version !== session.sessionVersion) return null
  return { ...session, nama: accounts[0].nama, username: accounts[0].username }
}

function validateOrigin(event) {
  const origin = event.headers.origin
  const host = event.headers.host
  if (!origin || !host) return true
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

function cookie(value, maxAge) {
  return `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`
}

function getDb() {
  if (!db) {
    const url = process.env.TURSO_DATABASE_URL
    const authToken = process.env.TURSO_AUTH_TOKEN
    if (!url || !authToken) {
      throw new Error('TURSO_DATABASE_URL dan TURSO_AUTH_TOKEN harus diatur di Netlify')
    }
    db = createClient({ url, authToken, intMode: 'number' })
  }
  return db
}

async function execute(sql, args = [], connection = getDb()) {
  const result = await connection.execute({ sql, args })
  return result.rows.map((row) => Object.fromEntries(
    result.columns.map((column, index) => [column, row[index]]),
  ))
}

async function transaction(callback) {
  const tx = await getDb().transaction('write')
  try {
    const result = await callback(tx)
    await tx.commit()
    return result
  } catch (error) {
    await tx.rollback()
    throw error
  }
}

async function migrateKendalaPriority() {
  const rows = await execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='kendala_rs'")
  if (rows[0]?.sql.includes("'backlog'") && rows[0]?.sql.includes("'proses'") && rows[0]?.sql.includes("'complete'")) {
    return
  }
  const columns = (await execute('PRAGMA table_info(kendala_rs)')).map((row) => row.name)
  const operanKeColumn = columns.includes('operan_ke') ? 'operan_ke' : "''"

  await transaction(async (tx) => {
    await tx.execute({ sql: 'DROP INDEX IF EXISTS idx_kendala_rs_status' })
    await tx.execute({
      sql: `CREATE TABLE kendala_rs_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        rumah_sakit_id INTEGER NOT NULL REFERENCES rumah_sakit(id) ON DELETE CASCADE,
        no_ticket TEXT NOT NULL DEFAULT '',
        operan_ke TEXT NOT NULL DEFAULT '',
        judul TEXT NOT NULL,
        deskripsi TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'baru' CHECK(status IN ('baru','diproses','selesai')),
        prioritas TEXT NOT NULL DEFAULT 'proses' CHECK(prioritas IN ('backlog','proses','complete')),
        tanggal_tindak_lanjut TEXT,
        pinned INTEGER NOT NULL DEFAULT 0 CHECK(pinned IN (0,1)),
        created_by_name TEXT,
        updated_by_name TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
    })
    await tx.execute({
      sql: `INSERT INTO kendala_rs_new
        (id,rumah_sakit_id,no_ticket,operan_ke,judul,deskripsi,status,prioritas,tanggal_tindak_lanjut,pinned,
         created_by_name,updated_by_name,created_at,updated_at)
        SELECT id,rumah_sakit_id,no_ticket,${operanKeColumn},judul,deskripsi,status,
          CASE prioritas
            WHEN 'rendah' THEN 'backlog'
            WHEN 'sedang' THEN 'proses'
            WHEN 'tinggi' THEN 'complete'
            ELSE 'proses'
          END,
          tanggal_tindak_lanjut,pinned,created_by_name,updated_by_name,created_at,updated_at
        FROM kendala_rs`,
    })
    await tx.execute({ sql: 'DROP TABLE kendala_rs' })
    await tx.execute({ sql: 'ALTER TABLE kendala_rs_new RENAME TO kendala_rs' })
    await tx.execute({
      sql: 'CREATE INDEX idx_kendala_rs_status ON kendala_rs(status,pinned,tanggal_tindak_lanjut)',
    })
  })
}

async function initialize() {
  if (!initialized) {
    initialized = (async () => {
      const client = getDb()
      await client.batch(schema, 'write')
      const shareColumns = (await execute('PRAGMA table_info(jadwal_share)')).map((row) => row.name)
      if (!shareColumns.includes('shift_id')) {
        await execute('ALTER TABLE jadwal_share ADD COLUMN shift_id INTEGER')
      }
      if (!shareColumns.includes('token_ciphertext')) {
        await execute('ALTER TABLE jadwal_share ADD COLUMN token_ciphertext TEXT')
      }
      if (!shareColumns.includes('token_migrated')) {
        await execute('ALTER TABLE jadwal_share ADD COLUMN token_migrated INTEGER NOT NULL DEFAULT 0')
      }
      await execute('CREATE INDEX IF NOT EXISTS idx_jadwal_share_lookup ON jadwal_share(version,tanggal,shift_id)')
      const kendalaColumns = (await execute('PRAGMA table_info(kendala_rs)')).map((row) => row.name)
      if (!kendalaColumns.includes('created_by_name')) {
        await execute('ALTER TABLE kendala_rs ADD COLUMN created_by_name TEXT')
      }
      if (!kendalaColumns.includes('updated_by_name')) {
        await execute('ALTER TABLE kendala_rs ADD COLUMN updated_by_name TEXT')
      }
      await migrateKendalaPriority()
      const currentKendalaColumns = (await execute('PRAGMA table_info(kendala_rs)')).map((row) => row.name)
      if (!currentKendalaColumns.includes('operan_ke')) {
        await execute("ALTER TABLE kendala_rs ADD COLUMN operan_ke TEXT NOT NULL DEFAULT ''")
      }
      const userColumns = (await execute('PRAGMA table_info(user)')).map((row) => row.name)
      if (!userColumns.includes('jenis_support')) {
        await execute("ALTER TABLE user ADD COLUMN jenis_support TEXT NOT NULL DEFAULT 'dispatcher' CHECK(jenis_support IN ('dispatcher','resolver'))")
      }
      if (!userColumns.includes('login_account_id')) {
        await execute('ALTER TABLE user ADD COLUMN login_account_id INTEGER REFERENCES akun_login(id) ON DELETE SET NULL')
      }
      await execute('CREATE UNIQUE INDEX IF NOT EXISTS idx_user_login_account ON user(login_account_id)')
      await execute("UPDATE user SET role='support',jenis_support='dispatcher' WHERE role!='support' OR jenis_support!='dispatcher'")
      const jagaColumns = (await execute("PRAGMA table_info(nama_support_jaga)")).map((row) => row.name)
      if (!jagaColumns.includes('shift_id')) {
        await execute('ALTER TABLE nama_support_jaga ADD COLUMN shift_id INTEGER REFERENCES shift(id) ON DELETE SET NULL')
      }
      const hospitalColumns = (await execute('PRAGMA table_info(rumah_sakit)')).map((row) => row.name)
      if (!hospitalColumns.includes('kontak_it')) {
        await execute("ALTER TABLE rumah_sakit ADD COLUMN kontak_it TEXT NOT NULL DEFAULT '[]'")
      }
      await execute(`UPDATE jadwal_share SET shift_id=(
        SELECT j.shift_id FROM nama_support_jaga j
        WHERE j.tanggal=jadwal_share.tanggal ORDER BY j.id LIMIT 1
      ) WHERE version='v1' AND shift_id IS NULL`)
      await execute(`UPDATE jadwal_share SET shift_id=(
        SELECT j.shift_id FROM jadwal_jaga_v2 j
        WHERE j.tanggal=jadwal_share.tanggal ORDER BY j.id LIMIT 1
      ) WHERE version='v2' AND shift_id IS NULL`)
      await transaction(async (tx) => {
        const count = async (table) => Number((await execute(
          `SELECT COUNT(*) AS count FROM ${table}`,
          [],
          tx,
        ))[0].count)

        if (!await count('user')) {
          for (const nama of ['Andi', 'Budi', 'Citra', 'Dewi', 'Eko', 'Fajar']) {
            await tx.execute({
              sql: "INSERT INTO user(nama,role,aktif) VALUES(?,'support',1)",
              args: [nama],
            })
          }
        }
        if (!await count('wilayah')) {
          for (const nama of ['Wilayah 1', 'Wilayah 2', 'Wilayah 3', 'Wilayah 4']) {
            await tx.execute({ sql: 'INSERT INTO wilayah(nama,aktif) VALUES(?,1)', args: [nama] })
          }
        }
        if (!await count('shift')) {
          for (const [nama, kode] of [['Office', 'OFFICE'], ['Shift 1', 'SHIFT1'], ['Shift 2', 'SHIFT2'], ['Shift 3', 'SHIFT3']]) {
            await tx.execute({
              sql: 'INSERT INTO shift(nama,kode,jam_mulai,jam_selesai,aktif) VALUES(?,?,?,?,1)',
              args: [nama, kode, '', ''],
            })
          }
        }
        if (!await count('rumah_sakit')) {
          const hospitals = [
            ['RS Harapan Bunda', 'IPRS001', 'hijau'],
            ['RS Melati', 'IPRS002', 'kuning'],
            ['RS Sehat Sentosa', 'IPRS003', 'merah'],
            ['RS Permata', 'IPRS004', 'hijau'],
            ['RS Nusantara', 'IPRS005', 'kuning'],
          ]
          for (const [nama, iprs, grup] of hospitals) {
            await tx.execute({
              sql: 'INSERT INTO rumah_sakit(nama,iprs,tingkat_keramaian_grup,aktif) VALUES(?,?,?,1)',
              args: [nama, iprs, grup],
            })
          }
        }
      })
      await migrateLegacyScheduleShareTokens()
    })().catch((error) => {
      initialized = null
      throw error
    })
  }
  return initialized
}

async function migrateLegacyScheduleShareTokens() {
  const candidates = await execute(
    `SELECT id FROM jadwal_share
     WHERE token_ciphertext IS NULL AND token_migrated=0 AND expires_at>?`,
    [new Date().toISOString()],
  )

  for (const candidate of candidates) {
    await transaction(async (tx) => {
      const shares = await execute(
        `SELECT id,version,tanggal,shift_id,expires_at FROM jadwal_share
         WHERE id=? AND token_ciphertext IS NULL AND token_migrated=0 AND expires_at>?`,
        [candidate.id, new Date().toISOString()],
        tx,
      )
      const share = shares[0]
      if (!share) return

      const scheduleTable = share.version === 'v1' ? 'nama_support_jaga' : 'jadwal_jaga_v2'
      const schedules = await execute(
        `SELECT 1 AS available FROM ${scheduleTable}
         WHERE tanggal=? AND shift_id IS ? LIMIT 1`,
        [share.tanggal, share.shift_id],
        tx,
      )
      const update = await tx.execute({
        sql: 'UPDATE jadwal_share SET token_migrated=1 WHERE id=? AND token_ciphertext IS NULL AND token_migrated=0',
        args: [share.id],
      })
      if (!update.rowsAffected || !schedules.length) return

      const token = randomBytes(32).toString('base64url')
      await tx.execute({
        sql: `INSERT INTO jadwal_share
          (token_hash,version,tanggal,shift_id,token_ciphertext,expires_at)
          VALUES(?,?,?,?,?,?)`,
        args: [
          createHash('sha256').update(token).digest('hex'),
          share.version,
          share.tanggal,
          share.shift_id,
          encryptScheduleShareToken(token),
          share.expires_at,
        ],
      })
    })
  }
}

async function listUsers() {
  return execute(`SELECT u.id,u.nama,u.no_hp,u.wilayah_id,u.aktif,u.created_at,
      u.login_account_id,'support' AS role,
      w.nama AS wilayah_nama,a.nama AS login_account_nama,a.username AS login_account_username
    FROM user u
    LEFT JOIN wilayah w ON w.id=u.wilayah_id
    LEFT JOIN akun_login a ON a.id=u.login_account_id
    ORDER BY u.nama`)
}

function requiredText(value, label, maxLength = 100) {
  if (typeof value !== 'string') throw badRequest(`${label} wajib diisi`)
  const text = value.trim()
  if (!text) throw badRequest(`${label} wajib diisi`)
  if (text.length > maxLength) throw badRequest(`${label} maksimal ${maxLength} karakter`)
  return text
}

function badRequest(message) {
  return Object.assign(new Error(message), { statusCode: 400 })
}

function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 256) {
    throw badRequest('Password harus 8-256 karakter')
  }
  return password
}

function validateEmail(value) {
  if (typeof value !== 'string') throw badRequest('Email tidak valid')
  const email = value.trim().toLowerCase()
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw badRequest('Email tidak valid')
  }
  return email
}

function derivePassword(password, salt, length) {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, length, (error, key) => {
      if (error) reject(error)
      else resolve(key)
    })
  })
}

async function hashPassword(password) {
  const salt = randomBytes(16)
  const hash = await derivePassword(password, salt, 64)
  return `scrypt$${salt.toString('base64url')}$${Buffer.from(hash).toString('base64url')}`
}

async function verifyPassword(password, encoded) {
  const [algorithm, saltValue, hashValue] = String(encoded).split('$')
  if (algorithm !== 'scrypt' || !saltValue || !hashValue) return false
  const salt = Buffer.from(saltValue, 'base64url')
  const expected = Buffer.from(hashValue, 'base64url')
  if (salt.length !== 16 || expected.length !== 64) return false
  const actual = Buffer.from(await derivePassword(password, salt, expected.length))
  return timingSafeEqual(actual, expected)
}

function parseJabatanId(value) {
  if (value === '' || value === null || value === undefined) return null
  const id = Number(value)
  if (!Number.isInteger(id) || id < 1) throw badRequest('Jabatan tidak valid')
  return id
}

async function validateJabatanId(id) {
  if (id === null) return
  const rows = await execute('SELECT id FROM jabatan WHERE id=?', [id])
  if (!rows.length) throw badRequest('Jabatan tidak ditemukan')
}

function parseLoginAccountId(value) {
  if (value === '' || value === null || value === undefined) return null
  const id = Number(value)
  if (!Number.isInteger(id) || id < 1) throw badRequest('Akun aplikasi tidak valid')
  return id
}

async function validateLoginAccountId(accountId, userId = null) {
  if (accountId === null) return
  const accounts = await execute('SELECT id FROM akun_login WHERE id=?', [accountId])
  if (!accounts.length) throw badRequest('Akun aplikasi tidak ditemukan')
  const args = userId === null ? [accountId] : [accountId, userId]
  const where = userId === null ? 'login_account_id=?' : 'login_account_id=? AND id!=?'
  const mappedUsers = await execute(`SELECT id FROM user WHERE ${where}`, args)
  if (mappedUsers.length) throw badRequest('Akun aplikasi sudah dipetakan ke user support lain')
}

async function listLoginAccounts() {
  return execute(`SELECT a.id,a.nama,a.username,a.jabatan_id,a.aktif,a.created_at,
      j.nama AS jabatan_nama
    FROM akun_login a
    LEFT JOIN jabatan j ON j.id=a.jabatan_id
    ORDER BY a.nama`)
}

async function addLoginAccount(input) {
  const nama = requiredText(input.nama, 'Nama')
  const username = validateEmail(input.username)
  if (username.toLowerCase() === String(process.env.ADMIN_USERNAME || '').trim().toLowerCase()) {
    throw badRequest('Email tersebut dipakai oleh akun admin')
  }
  const passwordHash = await hashPassword(validatePassword(input.password))
  const jabatanId = parseJabatanId(input.jabatanId)
  await validateJabatanId(jabatanId)
  const aktif = Number(input.aktif)
  if (![0, 1].includes(aktif)) throw badRequest('Status akun tidak valid')
  await execute(
    'INSERT INTO akun_login(nama,username,password_hash,jabatan_id,aktif) VALUES(?,?,?,?,?)',
    [nama, username, passwordHash, jabatanId, aktif],
  )
  return { saved: true }
}

async function updateLoginAccount(input) {
  const id = Number(input.id)
  if (!Number.isInteger(id) || id < 1) throw badRequest('Akun tidak valid')
  const nama = requiredText(input.nama, 'Nama')
  const username = validateEmail(input.username)
  if (username.toLowerCase() === String(process.env.ADMIN_USERNAME || '').trim().toLowerCase()) {
    throw badRequest('Email tersebut dipakai oleh akun admin')
  }
  const jabatanId = parseJabatanId(input.jabatanId)
  await validateJabatanId(jabatanId)
  const aktif = Number(input.aktif)
  if (![0, 1].includes(aktif)) throw badRequest('Status akun tidak valid')
  const accounts = await execute('SELECT username,aktif FROM akun_login WHERE id=?', [id])
  if (!accounts.length) throw Object.assign(new Error('Akun tidak ditemukan'), { statusCode: 404 })

  const passwordHash = input.password ? await hashPassword(validatePassword(input.password)) : null
  const revokeSessions = Boolean(passwordHash)
    || username !== accounts[0].username
    || aktif !== accounts[0].aktif
  const updates = ['nama=?', 'username=?', 'jabatan_id=?', 'aktif=?']
  const args = [nama, username, jabatanId, aktif]
  if (passwordHash) {
    updates.push('password_hash=?')
    args.push(passwordHash)
  }
  if (revokeSessions) updates.push('session_version=session_version+1')
  args.push(id)
  await execute(`UPDATE akun_login SET ${updates.join(',')} WHERE id=?`, args)
  return { saved: true }
}

async function deleteLoginAccount(idValue) {
  const id = Number(idValue)
  if (!Number.isInteger(id) || id < 1) throw badRequest('Akun tidak valid')
  await transaction(async (tx) => {
    await tx.execute({ sql: 'UPDATE user SET login_account_id=NULL WHERE login_account_id=?', args: [id] })
    await tx.execute({ sql: 'DELETE FROM akun_login WHERE id=?', args: [id] })
  })
  return { deleted: true }
}

async function listJabatan() {
  return execute('SELECT * FROM jabatan ORDER BY nama')
}

async function addJabatan(input) {
  const nama = requiredText(input.nama, 'Nama jabatan')
  await execute('INSERT INTO jabatan(nama) VALUES(?)', [nama])
  return { saved: true }
}

async function updateJabatan(input) {
  const id = Number(input.id)
  if (!Number.isInteger(id) || id < 1) throw badRequest('Jabatan tidak valid')
  const nama = requiredText(input.nama, 'Nama jabatan')
  const existing = await execute('SELECT id FROM jabatan WHERE id=?', [id])
  if (!existing.length) throw Object.assign(new Error('Jabatan tidak ditemukan'), { statusCode: 404 })
  await execute('UPDATE jabatan SET nama=? WHERE id=?', [nama, id])
  return { saved: true }
}

async function deleteJabatan(idValue) {
  const id = Number(idValue)
  if (!Number.isInteger(id) || id < 1) throw badRequest('Jabatan tidak valid')
  await transaction(async (tx) => {
    const existing = await execute('SELECT id FROM jabatan WHERE id=?', [id], tx)
    if (!existing.length) throw Object.assign(new Error('Jabatan tidak ditemukan'), { statusCode: 404 })
    await tx.execute({ sql: 'UPDATE akun_login SET jabatan_id=NULL WHERE jabatan_id=?', args: [id] })
    await tx.execute({ sql: 'DELETE FROM jabatan WHERE id=?', args: [id] })
  })
  return { deleted: true }
}

async function listHospitals(where = '', args = []) {
  const rows = await execute(`SELECT r.*, w.nama AS wilayah_nama FROM rumah_sakit r
    LEFT JOIN wilayah w ON w.id=r.wilayah_id ${where} ORDER BY r.nama`, args)
  return rows.map((row) => ({ ...row, kontak_it: parseHospitalContacts(row.kontak_it) }))
}

function normalizeHospitalContacts(contacts) {
  if (!Array.isArray(contacts)) throw badRequest('Daftar kontak IT tidak valid')
  return contacts.reduce((result, contact) => {
    if (!contact || typeof contact !== 'object' || Array.isArray(contact)) {
      throw badRequest('Kontak IT tidak valid')
    }
    const nama = typeof contact.nama === 'string' ? contact.nama.trim() : ''
    const noHp = typeof contact.no_hp === 'string' ? contact.no_hp.trim() : ''
    if (!nama && !noHp) return result
    const digits = noHp.replace(/\D/g, '')
    if (!noHp || !/^[+\d\s()-]+$/.test(noHp) || digits.length < 7 || digits.length > 15) {
      throw badRequest('Nomor kontak IT tidak valid')
    }
    result.push({ nama, no_hp: noHp })
    return result
  }, [])
}

function parseHospitalContacts(value) {
  if (value === undefined || value === null || value === '') return []
  let contacts = value
  if (typeof value === 'string') {
    try {
      contacts = JSON.parse(value)
    } catch {
      throw new Error('Data kontak IT rumah sakit tidak valid')
    }
  }
  return normalizeHospitalContacts(contacts)
}

async function importHospitals(rows) {
  if (!Array.isArray(rows)) throw new Error('Data import rumah sakit tidak valid')
  return transaction(async (tx) => {
    let added = 0
    let updated = 0
    for (const row of rows) {
      if (!row.nama?.trim() || !row.iprs?.trim()) {
        throw new Error('Nama dan IPRS wajib diisi untuk setiap rumah sakit')
      }
      let wilayahId = null
      if (row.wilayah?.trim()) {
        const wilayah = await execute(
          'SELECT id FROM wilayah WHERE lower(trim(nama))=lower(trim(?)) LIMIT 1',
          [row.wilayah],
          tx,
        )
        if (wilayah.length) wilayahId = wilayah[0].id
        else {
          await tx.execute({ sql: 'INSERT INTO wilayah(nama,aktif) VALUES(?,1)', args: [row.wilayah.trim()] })
          const inserted = await execute('SELECT last_insert_rowid() AS id', [], tx)
          wilayahId = inserted[0].id
        }
      }
      const existing = await execute(
        'SELECT id FROM rumah_sakit WHERE lower(trim(iprs))=lower(trim(?)) LIMIT 1',
        [row.iprs],
        tx,
      )
      const hasContacts = Object.prototype.hasOwnProperty.call(row, 'kontak_it')
      const kontakIt = hasContacts ? JSON.stringify(parseHospitalContacts(row.kontak_it)) : null
      if (existing.length) {
        await tx.execute({
          sql: hasContacts
            ? 'UPDATE rumah_sakit SET nama=?,iprs=?,tingkat_keramaian_grup=?,wilayah_id=?,aktif=?,kontak_it=? WHERE id=?'
            : 'UPDATE rumah_sakit SET nama=?,iprs=?,tingkat_keramaian_grup=?,wilayah_id=?,aktif=? WHERE id=?',
          args: hasContacts
            ? [row.nama.trim(), row.iprs.trim(), row.grup, wilayahId, row.aktif, kontakIt, existing[0].id]
            : [row.nama.trim(), row.iprs.trim(), row.grup, wilayahId, row.aktif, existing[0].id],
        })
        updated++
      } else {
        await tx.execute({
          sql: 'INSERT INTO rumah_sakit(nama,iprs,tingkat_keramaian_grup,wilayah_id,aktif,kontak_it) VALUES(?,?,?,?,?,?)',
          args: [row.nama.trim(), row.iprs.trim(), row.grup, wilayahId, row.aktif, kontakIt || '[]'],
        })
        added++
      }
    }
    return { added, updated }
  })
}

function resolveBatchShiftId(hasil, requestedShiftId) {
  const shiftIds = new Set(hasil.map((item) => {
    if (item?.shift_id === undefined || item.shift_id === null || item.shift_id === '') return null
    const shiftId = Number(item.shift_id)
    if (!Number.isInteger(shiftId) || shiftId < 1) throw badRequest('Shift jadwal tidak valid')
    return shiftId
  }))
  if (shiftIds.size > 1) throw badRequest('Satu jadwal hanya dapat berisi satu shift')

  const itemShiftId = shiftIds.values().next().value
  const hasRequestedShift = requestedShiftId !== undefined && requestedShiftId !== null && requestedShiftId !== ''
  const requested = hasRequestedShift ? Number(requestedShiftId) : itemShiftId
  if (requested !== undefined && requested !== null && (!Number.isInteger(requested) || requested < 1)) {
    throw badRequest('Shift jadwal tidak valid')
  }
  if (hasRequestedShift && itemShiftId !== undefined && itemShiftId !== requested) {
    throw badRequest('Shift pilihan tidak sesuai dengan hasil jadwal')
  }
  return requested ?? null
}

async function saveBatch(batchId, tanggal, hasil, requestedShiftId) {
  if (!batchId || !tanggal || !Array.isArray(hasil)) throw new Error('Data hasil jaga tidak valid')
  const shiftId = resolveBatchShiftId(hasil, requestedShiftId)
  await transaction(async (tx) => {
    await tx.execute({
      sql: 'DELETE FROM nama_support_jaga WHERE tanggal=? AND shift_id IS ?',
      args: [tanggal, shiftId],
    })
    for (const item of hasil) {
      await tx.execute({
        sql: 'INSERT INTO nama_support_jaga(batch_id,tanggal,rumah_sakit_id,user_id,shift_id,bobot) VALUES(?,?,?,?,?,?)',
        args: [batchId, tanggal, item.rumah_sakit_id, item.user_id, item.shift_id || null, item.bobot],
      })
    }
  })
  return { saved: hasil.length }
}

async function saveBatchV2(batchId, tanggal, hasil) {
  if (!batchId || !tanggal || !Array.isArray(hasil) || !hasil.length) {
    throw badRequest('Data hasil Kocok Jaga V2 tidak valid')
  }
  const shiftId = resolveBatchShiftId(hasil)
  const dispatcherIds = new Set()
  const resolverIds = new Set()
  const hospitalIds = new Set()
  for (const item of hasil) {
    if (!item || typeof item !== 'object'
      || ![item.rumah_sakit_id, item.dispatcher_id, item.resolver_id].every((id) => Number.isInteger(id) && id > 0)) {
      throw badRequest('Data Dispatcher, Resolver, atau rumah sakit tidak valid')
    }
    if (item.dispatcher_id === item.resolver_id) {
      throw badRequest('Satu user tidak dapat menjadi Dispatcher dan Resolver sekaligus')
    }
    if (hospitalIds.has(item.rumah_sakit_id)) {
      throw badRequest('Rumah sakit muncul lebih dari sekali dalam hasil V2')
    }
    hospitalIds.add(item.rumah_sakit_id)
    dispatcherIds.add(item.dispatcher_id)
    resolverIds.add(item.resolver_id)
  }
  if ([...resolverIds].some((id) => dispatcherIds.has(id))) {
    throw badRequest('Satu user tidak dapat menjadi Dispatcher dan Resolver sekaligus')
  }
  const userIds = [...new Set([...dispatcherIds, ...resolverIds])]
  const users = await execute(
    `SELECT id,aktif FROM user WHERE id IN (${userIds.map(() => '?').join(',')})`,
    userIds,
  )
  if (users.length !== userIds.length || users.some((user) => user.aktif !== 1)) {
    throw badRequest('Semua Dispatcher dan Resolver harus merupakan user aktif')
  }
  await transaction(async (tx) => {
    await tx.execute({
      sql: 'DELETE FROM jadwal_jaga_v2 WHERE tanggal=? AND shift_id IS ?',
      args: [tanggal, shiftId],
    })
    for (const item of hasil) {
      await tx.execute({
        sql: `INSERT INTO jadwal_jaga_v2
          (batch_id,tanggal,rumah_sakit_id,dispatcher_id,resolver_id,shift_id)
          VALUES(?,?,?,?,?,?)`,
        args: [
          batchId,
          tanggal,
          item.rumah_sakit_id,
          item.dispatcher_id,
          item.resolver_id,
          item.shift_id || null,
        ],
      })
    }
  })
  return { saved: hasil.length }
}

function scheduleShareExpiry(tanggal) {
  if (typeof tanggal !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
    throw badRequest('Tanggal jadwal tidak valid')
  }
  const expiry = new Date(`${tanggal}T16:59:59.999Z`)
  if (Number.isNaN(expiry.getTime()) || expiry.toISOString().slice(0, 10) !== tanggal) {
    throw badRequest('Tanggal jadwal tidak valid')
  }
  if (expiry.getTime() <= Date.now()) {
    throw badRequest('Tautan hanya dapat dibuat sebelum pukul 23.59 WIB pada tanggal jadwal')
  }
  return expiry.toISOString()
}

async function createScheduleShare(input) {
  const version = input.version
  if (version !== 'v1' && version !== 'v2') throw badRequest('Versi jadwal tidak valid')
  const tanggal = input.tanggal
  const shiftId = Number(input.shiftId)
  if (!Number.isInteger(shiftId) || shiftId < 1) throw badRequest('Shift jadwal tidak valid')
  const expiresAt = scheduleShareExpiry(tanggal)
  const scheduleTable = version === 'v1' ? 'nama_support_jaga' : 'jadwal_jaga_v2'
  const existing = await execute(
    `SELECT 1 AS available FROM ${scheduleTable} WHERE tanggal=? AND shift_id=? LIMIT 1`,
    [tanggal, shiftId],
  )
  if (!existing.length) throw badRequest('Simpan jadwal terlebih dahulu sebelum membagikannya')

  const token = randomBytes(32).toString('base64url')
  const tokenHash = createHash('sha256').update(token).digest('hex')
  const tokenCiphertext = encryptScheduleShareToken(token)
  await transaction(async (tx) => {
    await tx.execute({
      sql: 'DELETE FROM jadwal_share WHERE version=? AND tanggal=? AND shift_id=?',
      args: [version, tanggal, shiftId],
    })
    await tx.execute({
      sql: `INSERT INTO jadwal_share
        (token_hash,version,tanggal,shift_id,token_ciphertext,expires_at)
        VALUES(?,?,?,?,?,?)`,
      args: [tokenHash, version, tanggal, shiftId, tokenCiphertext, expiresAt],
    })
  })
  return { token, expiresAt }
}

async function listActiveScheduleShares() {
  const rows = await execute(`
    WITH schedule_regions AS (
      SELECT 'v1' AS version,j.tanggal,j.shift_id,r.wilayah_id,
        COALESCE(w.nama,'Tanpa wilayah') AS wilayah_nama,
        COUNT(DISTINCT r.id) AS jumlah_rs
      FROM nama_support_jaga j
      JOIN rumah_sakit r ON r.id=j.rumah_sakit_id
      LEFT JOIN wilayah w ON w.id=r.wilayah_id
      GROUP BY j.tanggal,j.shift_id,r.wilayah_id
      UNION ALL
      SELECT 'v2' AS version,j.tanggal,j.shift_id,r.wilayah_id,
        COALESCE(w.nama,'Tanpa wilayah') AS wilayah_nama,
        COUNT(DISTINCT r.id) AS jumlah_rs
      FROM jadwal_jaga_v2 j
      JOIN rumah_sakit r ON r.id=j.rumah_sakit_id
      LEFT JOIN wilayah w ON w.id=r.wilayah_id
      GROUP BY j.tanggal,j.shift_id,r.wilayah_id
    )
    SELECT s.id,s.version,s.tanggal,s.shift_id,s.expires_at,s.token_ciphertext,
      regions.wilayah_id,regions.wilayah_nama,regions.jumlah_rs,sh.nama AS shift_nama
    FROM jadwal_share s
    JOIN schedule_regions regions
      ON regions.version=s.version
      AND regions.tanggal=s.tanggal
      AND regions.shift_id IS s.shift_id
    LEFT JOIN shift sh ON sh.id=regions.shift_id
    WHERE s.expires_at>? AND s.token_ciphertext IS NOT NULL
    ORDER BY s.tanggal DESC,regions.wilayah_nama,s.version,s.shift_id
  `, [new Date().toISOString()])

  const decryptedTokens = new Map()
  return rows.map((row) => {
    let token = decryptedTokens.get(row.id)
    if (!token) {
      token = decryptScheduleShareToken(row.token_ciphertext)
      decryptedTokens.set(row.id, token)
    }
    return {
      id: row.id,
      version: row.version,
      tanggal: row.tanggal,
      shift_id: row.shift_id,
      expires_at: row.expires_at,
      wilayah_id: row.wilayah_id,
      wilayah_nama: row.wilayah_nama,
      jumlah_rs: row.jumlah_rs,
      shift_nama: row.shift_nama,
      token,
    }
  })
}

async function getSharedSchedule(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    throw Object.assign(new Error('Tautan jadwal tidak ditemukan atau sudah kedaluwarsa'), { statusCode: 404 })
  }
  const tokenHash = createHash('sha256').update(token).digest('hex')
  const shares = await execute(
    'SELECT version,tanggal,shift_id,expires_at FROM jadwal_share WHERE token_hash=?',
    [tokenHash],
  )
  const share = shares[0]
  if (!share || Date.parse(share.expires_at) <= Date.now()) {
    throw Object.assign(new Error('Tautan jadwal tidak ditemukan atau sudah kedaluwarsa'), { statusCode: 404 })
  }

  const rows = share.version === 'v1'
    ? await execute(`SELECT r.nama AS rumah_sakit_nama,r.iprs,r.tingkat_keramaian_grup,
        u.nama AS support_nama,
        s.nama AS shift_nama
      FROM nama_support_jaga j
      JOIN rumah_sakit r ON r.id=j.rumah_sakit_id
      JOIN user u ON u.id=j.user_id
      LEFT JOIN shift s ON s.id=j.shift_id
      WHERE j.tanggal=? AND j.shift_id IS ?
      ORDER BY u.nama COLLATE NOCASE,r.nama COLLATE NOCASE`, [share.tanggal, share.shift_id])
    : await execute(`SELECT r.nama AS rumah_sakit_nama,r.iprs,r.tingkat_keramaian_grup,
        d.nama AS dispatcher_nama,
        resolver.nama AS resolver_nama,s.nama AS shift_nama
      FROM jadwal_jaga_v2 j
      JOIN rumah_sakit r ON r.id=j.rumah_sakit_id
      JOIN user d ON d.id=j.dispatcher_id
      JOIN user resolver ON resolver.id=j.resolver_id
      LEFT JOIN shift s ON s.id=j.shift_id
      WHERE j.tanggal=? AND j.shift_id IS ?
      ORDER BY d.nama COLLATE NOCASE,resolver.nama COLLATE NOCASE,r.nama COLLATE NOCASE`, [share.tanggal, share.shift_id])
  if (!rows.length) {
    throw Object.assign(new Error('Jadwal pada tautan ini tidak lagi tersedia'), { statusCode: 404 })
  }
  return {
    version: share.version,
    tanggal: share.tanggal,
    expiresAt: share.expires_at,
    rows,
  }
}

async function updateJagaUser(input) {
  const id = Number(input.id)
  const userId = Number(input.userId)
  if (!Number.isInteger(id) || id < 1 || !Number.isInteger(userId) || userId < 1) {
    throw badRequest('Data jadwal atau support tidak valid')
  }
  const [rows, users] = await Promise.all([
    execute('SELECT id FROM nama_support_jaga WHERE id=?', [id]),
    execute('SELECT id FROM user WHERE id=?', [userId]),
  ])
  if (!rows.length) throw Object.assign(new Error('Jadwal jaga tidak ditemukan'), { statusCode: 404 })
  if (!users.length) throw badRequest('Support tidak ditemukan')
  await execute('UPDATE nama_support_jaga SET user_id=? WHERE id=?', [userId, id])
  return { saved: true }
}

async function swapJagaUsers(input) {
  const firstId = Number(input.firstId)
  const secondId = Number(input.secondId)
  if (!Number.isInteger(firstId) || firstId < 1 || !Number.isInteger(secondId) || secondId < 1 || firstId === secondId) {
    throw badRequest('Pilih dua jadwal yang berbeda untuk ditukar')
  }
  await transaction(async (tx) => {
    const rows = await execute(
      'SELECT id,user_id FROM nama_support_jaga WHERE id IN (?,?)',
      [firstId, secondId],
      tx,
    )
    if (rows.length !== 2) throw Object.assign(new Error('Jadwal jaga tidak ditemukan'), { statusCode: 404 })
    const first = rows.find((row) => row.id === firstId)
    const second = rows.find((row) => row.id === secondId)
    await tx.execute({ sql: 'UPDATE nama_support_jaga SET user_id=? WHERE id=?', args: [second.user_id, first.id] })
    await tx.execute({ sql: 'UPDATE nama_support_jaga SET user_id=? WHERE id=?', args: [first.user_id, second.id] })
  })
  return { swapped: true }
}

async function listBookmarks() {
  return execute('SELECT * FROM bookmark ORDER BY nama COLLATE NOCASE, id DESC')
}

function optionalText(value, label, maxLength = 500) {
  if (value === null || value === undefined) return ''
  if (typeof value !== 'string') throw badRequest(`${label} tidak valid`)
  const text = value.trim()
  if (text.length > maxLength) throw badRequest(`${label} maksimal ${maxLength} karakter`)
  return text
}

function validateBookmarkUrl(value) {
  const urlText = requiredText(value, 'URL', 500)
  if (/\s/.test(urlText)) throw badRequest('URL tidak boleh mengandung spasi')
  if (/^[a-z][a-z\d+.-]*:(?!\d+(?:[/?#]|$))/i.test(urlText) && !/^https?:\/\//i.test(urlText)) {
    throw badRequest('URL harus menggunakan http:// atau https://')
  }
  const candidate = /^https?:\/\//i.test(urlText) ? urlText : `https://${urlText}`
  try {
    const parsed = new URL(candidate)
    if (!parsed.hostname) throw new Error('Invalid host')
  } catch {
    throw badRequest('Format URL tidak valid')
  }
  return urlText
}

async function addBookmark(input) {
  const nama = requiredText(input.nama, 'Nama bookmark', 150)
  const url = validateBookmarkUrl(input.url)
  const deskripsi = optionalText(input.deskripsi, 'Deskripsi', 500)
  await execute(
    'INSERT INTO bookmark(nama,url,deskripsi) VALUES(?,?,?)',
    [nama, url, deskripsi],
  )
  return { saved: true }
}

async function updateBookmark(input) {
  const id = Number(input.id)
  if (!Number.isInteger(id) || id < 1) throw badRequest('Bookmark tidak valid')
  const nama = requiredText(input.nama, 'Nama bookmark', 150)
  const url = validateBookmarkUrl(input.url)
  const deskripsi = optionalText(input.deskripsi, 'Deskripsi', 500)
  const existing = await execute('SELECT id FROM bookmark WHERE id=?', [id])
  if (!existing.length) throw Object.assign(new Error('Bookmark tidak ditemukan'), { statusCode: 404 })
  await execute(
    'UPDATE bookmark SET nama=?,url=?,deskripsi=? WHERE id=?',
    [nama, url, deskripsi, id],
  )
  return { saved: true }
}

async function deleteBookmark(idValue) {
  const id = Number(idValue)
  if (!Number.isInteger(id) || id < 1) throw badRequest('Bookmark tidak valid')
  await execute('DELETE FROM bookmark WHERE id=?', [id])
  return { deleted: true }
}

function validateKendalaRSInput(input) {
  const rumahSakitId = Number(input.rumah_sakit_id)
  if (!Number.isInteger(rumahSakitId) || rumahSakitId < 1) throw badRequest('Rumah sakit wajib dipilih')
  const judul = requiredText(input.judul, 'Judul kendala', 150)
  const noTicket = optionalText(input.no_ticket, 'No. ticket', 100)
  const operanKe = optionalText(input.operan_ke, 'Operan ke', 254)
  const deskripsi = optionalText(input.deskripsi, 'Catatan', 2000)
  const status = input.status || 'baru'
  if (!['baru', 'diproses', 'selesai'].includes(status)) throw badRequest('Status kendala tidak valid')
  const prioritas = normalizeKendalaPriority(input.prioritas)
  const tanggalTindakLanjut = optionalText(input.tanggal_tindak_lanjut, 'Tanggal tindak lanjut', 10)
  if (tanggalTindakLanjut) {
    const parsedDate = Date.parse(`${tanggalTindakLanjut}T00:00:00.000Z`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggalTindakLanjut)
      || !Number.isFinite(parsedDate)
      || new Date(parsedDate).toISOString().slice(0, 10) !== tanggalTindakLanjut) {
      throw badRequest('Tanggal tindak lanjut tidak valid')
    }
  }
  let pinned
  if (input.pinned === true || input.pinned === 1) pinned = 1
  else if (input.pinned === false || input.pinned === 0 || input.pinned === undefined) pinned = 0
  else throw badRequest('Status pin tidak valid')
  return {
    rumahSakitId,
    noTicket,
    operanKe,
    judul,
    deskripsi,
    status,
    prioritas,
    tanggalTindakLanjut: tanggalTindakLanjut || null,
    pinned,
  }
}

function normalizeKendalaPriority(value) {
  const legacyValues = new Map([
    ['rendah', 'backlog'],
    ['sedang', 'proses'],
    ['tinggi', 'complete'],
  ])
  const prioritas = legacyValues.get(value) || value || 'proses'
  if (!['backlog', 'proses', 'complete'].includes(prioritas)) {
    throw badRequest('Prioritas kendala tidak valid')
  }
  return prioritas
}

async function validateKendalaRumahSakit(id) {
  const rows = await execute('SELECT id FROM rumah_sakit WHERE id=?', [id])
  if (!rows.length) throw badRequest('Rumah sakit tidak ditemukan')
}

async function listKendalaRS() {
  return execute(`SELECT k.*,r.nama AS rs_nama,r.iprs,
      COALESCE(NULLIF(a.nama,''),k.operan_ke) AS operan_ke_nama
    FROM kendala_rs k
    JOIN rumah_sakit r ON r.id=k.rumah_sakit_id
    LEFT JOIN akun_login a ON a.username=k.operan_ke
    ORDER BY k.pinned DESC,
      CASE k.status WHEN 'selesai' THEN 1 ELSE 0 END,
      CASE WHEN k.tanggal_tindak_lanjut IS NULL THEN 1 ELSE 0 END,
      k.tanggal_tindak_lanjut ASC,k.updated_at DESC,k.id DESC`)
}

async function addKendalaRS(input, session) {
  const kendala = validateKendalaRSInput(input)
  await validateKendalaRumahSakit(kendala.rumahSakitId)
  await execute(
    `INSERT INTO kendala_rs
      (rumah_sakit_id,no_ticket,operan_ke,judul,deskripsi,status,prioritas,tanggal_tindak_lanjut,pinned,created_by_name,updated_by_name,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,datetime('now'),datetime('now'))`,
    [
      kendala.rumahSakitId,
      kendala.noTicket,
      kendala.operanKe,
      kendala.judul,
      kendala.deskripsi,
      kendala.status,
      kendala.prioritas,
      kendala.tanggalTindakLanjut,
      kendala.pinned,
      session.nama,
      session.nama,
    ],
  )
  return { saved: true }
}

async function updateKendalaRS(input, session) {
  const id = Number(input.id)
  if (!Number.isInteger(id) || id < 1) throw badRequest('Catatan kendala tidak valid')
  const kendala = validateKendalaRSInput(input)
  await validateKendalaRumahSakit(kendala.rumahSakitId)
  const existing = await execute('SELECT id FROM kendala_rs WHERE id=?', [id])
  if (!existing.length) throw Object.assign(new Error('Catatan kendala tidak ditemukan'), { statusCode: 404 })
  await execute(
    `UPDATE kendala_rs SET rumah_sakit_id=?,no_ticket=?,operan_ke=?,judul=?,deskripsi=?,status=?,prioritas=?,
      tanggal_tindak_lanjut=?,pinned=?,updated_by_name=?,updated_at=datetime('now') WHERE id=?`,
    [
      kendala.rumahSakitId,
      kendala.noTicket,
      kendala.operanKe,
      kendala.judul,
      kendala.deskripsi,
      kendala.status,
      kendala.prioritas,
      kendala.tanggalTindakLanjut,
      kendala.pinned,
      session.nama,
      id,
    ],
  )
  return { saved: true }
}

async function deleteKendalaRS(idValue) {
  const id = Number(idValue)
  if (!Number.isInteger(id) || id < 1) throw badRequest('Catatan kendala tidak valid')
  const existing = await execute('SELECT id FROM kendala_rs WHERE id=?', [id])
  if (!existing.length) throw Object.assign(new Error('Catatan kendala tidak ditemukan'), { statusCode: 404 })
  await execute('DELETE FROM kendala_rs WHERE id=?', [id])
  return { deleted: true }
}

function buildActivityEntry(action, input, result) {
  switch (action) {
    case 'addRS':
      return { kategori: 'Rumah Sakit', aksi: 'Tambah RS', detail: `${input.nama} (${input.iprs})` }
    case 'updateRS':
      return { kategori: 'Rumah Sakit', aksi: 'Ubah RS', detail: `${input.nama} (${input.iprs})` }
    case 'deleteRS':
      return { kategori: 'Rumah Sakit', aksi: 'Hapus RS', detail: `ID #${input.id}` }
    case 'importRS':
      return {
        kategori: 'Rumah Sakit',
        aksi: 'Import CSV RS',
        detail: `${result?.added ?? 0} ditambahkan, ${result?.updated ?? 0} diperbarui`,
      }
    case 'addWilayah':
      return { kategori: 'Wilayah', aksi: 'Tambah wilayah', detail: input.nama }
    case 'updateWilayah':
      return { kategori: 'Wilayah', aksi: 'Ubah wilayah', detail: input.nama }
    case 'deleteWilayah':
      return { kategori: 'Wilayah', aksi: 'Hapus wilayah', detail: `ID #${input.id}` }
    case 'addShift':
      return { kategori: 'Shift', aksi: 'Tambah shift', detail: `${input.nama} (${input.kode})` }
    case 'updateShift':
      return { kategori: 'Shift', aksi: 'Ubah shift', detail: `${input.nama} (${input.kode})` }
    case 'deleteShift':
      return { kategori: 'Shift', aksi: 'Hapus shift', detail: `ID #${input.id}` }
    case 'addUser':
      return { kategori: 'User Support', aksi: 'Tambah support', detail: input.nama }
    case 'updateUser':
      return { kategori: 'User Support', aksi: 'Ubah support', detail: input.nama }
    case 'deleteUser':
      return { kategori: 'User Support', aksi: 'Hapus support', detail: `ID #${input.id}` }
    case 'addLoginAccount':
      return { kategori: 'Manajemen User', aksi: 'Tambah akun login', detail: `${input.nama} (${input.username})` }
    case 'updateLoginAccount':
      return { kategori: 'Manajemen User', aksi: 'Ubah akun login', detail: `${input.nama} (${input.username})` }
    case 'deleteLoginAccount':
      return { kategori: 'Manajemen User', aksi: 'Hapus akun login', detail: `ID #${input.id}` }
    case 'addJabatan':
      return { kategori: 'Jabatan', aksi: 'Tambah jabatan', detail: input.nama }
    case 'updateJabatan':
      return { kategori: 'Jabatan', aksi: 'Ubah jabatan', detail: input.nama }
    case 'deleteJabatan':
      return { kategori: 'Jabatan', aksi: 'Hapus jabatan', detail: `ID #${input.id}` }
    case 'addBookmark':
      return { kategori: 'Bookmark', aksi: 'Tambah bookmark', detail: `${input.nama} (${input.url})` }
    case 'updateBookmark':
      return { kategori: 'Bookmark', aksi: 'Ubah bookmark', detail: `${input.nama} (${input.url})` }
    case 'deleteBookmark':
      return { kategori: 'Bookmark', aksi: 'Hapus bookmark', detail: `ID #${input.id}` }
    case 'addKendalaRS':
      return { kategori: 'Kendala RS', aksi: 'Tambah catatan kendala', detail: `${input.no_ticket ? `Ticket ${input.no_ticket} - ` : ''}${input.judul}` }
    case 'updateKendalaRS':
      return { kategori: 'Kendala RS', aksi: 'Ubah catatan kendala', detail: `${input.no_ticket ? `Ticket ${input.no_ticket} - ` : ''}${input.judul}` }
    case 'deleteKendalaRS':
      return { kategori: 'Kendala RS', aksi: 'Hapus catatan kendala', detail: `ID #${input.id}` }
    case 'saveBatch':
      return { kategori: 'Jadwal', aksi: 'Simpan jadwal', detail: `Tanggal ${input.tanggal} (${result?.saved ?? 0} RS)` }
    case 'saveBatchV2':
      return { kategori: 'Jadwal V2', aksi: 'Simpan jadwal Dispatcher/Resolver', detail: `Tanggal ${input.tanggal} (${result?.saved ?? 0} RS)` }
    case 'updateJagaUser':
      return { kategori: 'Jadwal', aksi: 'Ubah PIC jaga', detail: `Jadwal #${input.id} → support #${input.userId}` }
    case 'swapJagaUsers':
      return { kategori: 'Jadwal', aksi: 'Tukar PIC jaga', detail: `Jadwal #${input.firstId} ↔ #${input.secondId}` }
    case 'deleteBatch':
      return { kategori: 'Jadwal', aksi: 'Hapus batch jadwal', detail: `Batch ${input.batchId}` }
    case 'backupImport':
      return { kategori: 'Sistem', aksi: 'Pulihkan backup', detail: `Versi ${input.data?.version ?? '-'}` }
    case 'resetData':
      return { kategori: 'Sistem', aksi: 'Reset data', detail: 'Data dikembalikan ke seed awal' }
    default:
      return null
  }
}

async function logActivity(session, { kategori, aksi, detail = '' }) {
  if (!session) return
  try {
    await execute(
      'INSERT INTO log_aktivitas(actor_nama,actor_username,aksi,kategori,detail) VALUES(?,?,?,?,?)',
      [session.nama || 'Admin', session.username || '-', aksi, kategori, String(detail || '').slice(0, 500)],
    )
  } catch (error) {
    console.error('Activity log insert failed:', error)
  }
}

async function listActivityLogs(filters = {}) {
  const where = []
  const args = []
  if (filters.kategori) {
    where.push('kategori=?')
    args.push(String(filters.kategori))
  }
  if (filters.search) {
    const q = `%${String(filters.search).trim()}%`
    where.push('(actor_nama LIKE ? OR actor_username LIKE ? OR aksi LIKE ? OR detail LIKE ?)')
    args.push(q, q, q, q)
  }
  const limit = Math.max(1, Math.min(500, Number(filters.limit) || 200))
  args.push(limit)
  return execute(
    `SELECT * FROM log_aktivitas ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT ?`,
    args,
  )
}

async function backupExport() {
  const tables = {}
  for (const table of ['jabatan', 'akun_login', 'wilayah', 'shift', 'user', 'rumah_sakit', 'nama_support_jaga', 'jadwal_jaga_v2', 'bookmark', 'kendala_rs', 'log_aktivitas']) {
    tables[table] = await execute(`SELECT * FROM ${table} ORDER BY id`)
  }
  return { version: 5, tables }
}

async function backupImport(data) {
  const coreTables = ['wilayah', 'user', 'rumah_sakit', 'nama_support_jaga']
  const hasCoreTables = coreTables.every((table) => Array.isArray(data?.tables?.[table]))
  const isVersion1 = data?.version === 1
  const isVersion2 = data?.version === 2
  const isVersion3 = data?.version === 3 && Array.isArray(data?.tables?.jadwal_jaga_v2)
  const isVersion4 = data?.version === 4
    && Array.isArray(data?.tables?.jadwal_jaga_v2)
    && Array.isArray(data?.tables?.kendala_rs)
  const isVersion5 = data?.version === 5
    && Array.isArray(data?.tables?.jadwal_jaga_v2)
    && Array.isArray(data?.tables?.kendala_rs)
  const hasAccountTables = Array.isArray(data?.tables?.jabatan) && Array.isArray(data?.tables?.akun_login)
  if ((!isVersion1 && !isVersion2 && !isVersion3 && !isVersion4 && !isVersion5)
    || !hasCoreTables
    || ((isVersion2 || isVersion3 || isVersion4 || isVersion5) && !hasAccountTables)) {
    throw new Error('File backup deni-workspace tidak valid')
  }
  await transaction(async (tx) => {
    for (const table of ['jadwal_jaga_v2', 'nama_support_jaga', 'kendala_rs', 'rumah_sakit', 'user', 'wilayah', 'shift']) {
      await tx.execute({ sql: `DELETE FROM ${table}` })
    }
    if (isVersion2 || isVersion3 || isVersion4 || isVersion5) {
      await tx.execute({ sql: 'DELETE FROM akun_login' })
      await tx.execute({ sql: 'DELETE FROM jabatan' })
    }
    if (isVersion2 || isVersion3 || isVersion4 || isVersion5) {
      for (const row of data.tables.jabatan) {
        await tx.execute({
          sql: 'INSERT INTO jabatan(id,nama,created_at) VALUES(?,?,?)',
          args: [row.id, row.nama, row.created_at],
        })
      }
      for (const row of data.tables.akun_login) {
        await tx.execute({
          sql: `INSERT INTO akun_login
            (id,nama,username,password_hash,jabatan_id,aktif,session_version,created_at)
            VALUES(?,?,?,?,?,?,?,?)`,
          args: [row.id, row.nama, row.username, row.password_hash, row.jabatan_id, row.aktif, row.session_version, row.created_at],
        })
      }
    }
    for (const row of data.tables.wilayah) {
      await tx.execute({
        sql: 'INSERT INTO wilayah(id,nama,aktif,created_at) VALUES(?,?,?,?)',
        args: [row.id, row.nama, row.aktif, row.created_at],
      })
    }
    if (Array.isArray(data.tables.shift)) {
      for (const row of data.tables.shift) {
        await tx.execute({
          sql: 'INSERT INTO shift(id,nama,kode,jam_mulai,jam_selesai,aktif,created_at) VALUES(?,?,?,?,?,?,?)',
          args: [row.id, row.nama, row.kode, row.jam_mulai || '', row.jam_selesai || '', row.aktif, row.created_at],
        })
      }
    } else {
      for (const [nama, kode] of [['Office', 'OFFICE'], ['Shift 1', 'SHIFT1'], ['Shift 2', 'SHIFT2'], ['Shift 3', 'SHIFT3']]) {
        await tx.execute({
          sql: 'INSERT INTO shift(nama,kode,jam_mulai,jam_selesai,aktif) VALUES(?,?,?,?,1)',
          args: [nama, kode, '', ''],
        })
      }
    }
    for (const row of data.tables.user) {
      await tx.execute({
        sql: 'INSERT INTO user(id,nama,no_hp,wilayah_id,role,jenis_support,login_account_id,aktif,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
        args: [row.id, row.nama, row.no_hp, row.wilayah_id, 'support', 'dispatcher', row.login_account_id || null, row.aktif, row.created_at],
      })
    }
    for (const row of data.tables.rumah_sakit) {
      await tx.execute({
        sql: 'INSERT INTO rumah_sakit(id,nama,iprs,tingkat_keramaian_grup,wilayah_id,aktif,kontak_it,created_at) VALUES(?,?,?,?,?,?,?,?)',
        args: [row.id, row.nama, row.iprs, row.tingkat_keramaian_grup, row.wilayah_id, row.aktif, JSON.stringify(parseHospitalContacts(row.kontak_it)), row.created_at],
      })
    }
    if (isVersion3 || isVersion4 || isVersion5) {
      for (const row of data.tables.jadwal_jaga_v2) {
        await tx.execute({
          sql: `INSERT INTO jadwal_jaga_v2
            (id,batch_id,tanggal,rumah_sakit_id,dispatcher_id,resolver_id,shift_id,created_at)
            VALUES(?,?,?,?,?,?,?,?)`,
          args: [row.id, row.batch_id, row.tanggal, row.rumah_sakit_id, row.dispatcher_id, row.resolver_id, row.shift_id, row.created_at],
        })
      }
    }
    for (const row of data.tables.nama_support_jaga) {
      await tx.execute({
        sql: 'INSERT INTO nama_support_jaga(id,batch_id,tanggal,rumah_sakit_id,user_id,shift_id,bobot,created_at) VALUES(?,?,?,?,?,?,?,?)',
        args: [row.id, row.batch_id, row.tanggal, row.rumah_sakit_id, row.user_id, row.shift_id || null, row.bobot, row.created_at],
      })
    }
    if (Array.isArray(data.tables.bookmark)) {
      await tx.execute({ sql: 'DELETE FROM bookmark' })
      for (const row of data.tables.bookmark) {
        await tx.execute({
          sql: 'INSERT INTO bookmark(id,nama,url,deskripsi,created_at) VALUES(?,?,?,?,?)',
          args: [row.id, row.nama, row.url, row.deskripsi ?? '', row.created_at],
        })
      }
    }
    if (isVersion4 || isVersion5) {
      for (const row of data.tables.kendala_rs) {
        await tx.execute({
          sql: `INSERT INTO kendala_rs
            (id,rumah_sakit_id,no_ticket,operan_ke,judul,deskripsi,status,prioritas,tanggal_tindak_lanjut,pinned,created_by_name,updated_by_name,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          args: [
            row.id,
            row.rumah_sakit_id,
            row.no_ticket ?? '',
            row.operan_ke ?? '',
            row.judul,
            row.deskripsi ?? '',
            row.status || 'baru',
            normalizeKendalaPriority(row.prioritas),
            row.tanggal_tindak_lanjut || null,
            row.pinned ? 1 : 0,
            row.created_by_name || null,
            row.updated_by_name || null,
            row.created_at,
            row.updated_at || row.created_at,
          ],
        })
      }
    }
    if (Array.isArray(data.tables.log_aktivitas)) {
      await tx.execute({ sql: 'DELETE FROM log_aktivitas' })
      for (const row of data.tables.log_aktivitas) {
        await tx.execute({
          sql: 'INSERT INTO log_aktivitas(id,actor_nama,actor_username,aksi,kategori,detail,created_at) VALUES(?,?,?,?,?,?,?)',
          args: [row.id, row.actor_nama, row.actor_username, row.aksi, row.kategori, row.detail ?? '', row.created_at],
        })
      }
    }
  })
  return { imported: true }
}

async function resetData() {
  await transaction(async (tx) => {
    for (const table of ['jadwal_jaga_v2', 'nama_support_jaga', 'kendala_rs', 'rumah_sakit', 'user', 'wilayah', 'shift']) {
      await tx.execute({ sql: `DELETE FROM ${table}` })
    }
    await tx.execute({ sql: "DELETE FROM sqlite_sequence WHERE name IN ('jadwal_jaga_v2','nama_support_jaga','kendala_rs','rumah_sakit','user','wilayah','shift')" })
    for (const nama of ['Wilayah 1', 'Wilayah 2', 'Wilayah 3', 'Wilayah 4']) {
      await tx.execute({ sql: 'INSERT INTO wilayah(nama,aktif) VALUES(?,1)', args: [nama] })
    }
    for (const [nama, kode] of [['Office', 'OFFICE'], ['Shift 1', 'SHIFT1'], ['Shift 2', 'SHIFT2'], ['Shift 3', 'SHIFT3']]) {
      await tx.execute({
        sql: 'INSERT INTO shift(nama,kode,jam_mulai,jam_selesai,aktif) VALUES(?,?,?,?,1)',
        args: [nama, kode, '', ''],
      })
    }
    for (const nama of ['Andi', 'Budi', 'Citra', 'Dewi', 'Eko', 'Fajar']) {
      await tx.execute({ sql: "INSERT INTO user(nama,role,aktif) VALUES(?,'support',1)", args: [nama] })
    }
    const hospitals = [
      ['RS Harapan Bunda', 'IPRS001', 'hijau'],
      ['RS Melati', 'IPRS002', 'kuning'],
      ['RS Sehat Sentosa', 'IPRS003', 'merah'],
      ['RS Permata', 'IPRS004', 'hijau'],
      ['RS Nusantara', 'IPRS005', 'kuning'],
    ]
    for (const [nama, iprs, grup] of hospitals) {
      await tx.execute({
        sql: 'INSERT INTO rumah_sakit(nama,iprs,tingkat_keramaian_grup,aktif) VALUES(?,?,?,1)',
        args: [nama, iprs, grup],
      })
    }
  })
  return { reset: true }
}

async function dispatch(action, input, session) {
  switch (action) {
    case 'users': return listUsers()
    case 'loginAccounts': return listLoginAccounts()
    case 'addLoginAccount': return addLoginAccount(input)
    case 'updateLoginAccount': return updateLoginAccount(input)
    case 'deleteLoginAccount': return deleteLoginAccount(input.id)
    case 'jabatan': return listJabatan()
    case 'addJabatan': return addJabatan(input)
    case 'updateJabatan': return updateJabatan(input)
    case 'deleteJabatan': return deleteJabatan(input.id)
    case 'addUser': {
      const loginAccountId = parseLoginAccountId(input.loginAccountId)
      await validateLoginAccountId(loginAccountId)
      await execute('INSERT INTO user(nama,no_hp,wilayah_id,role,jenis_support,login_account_id,aktif) VALUES(?,?,?,?,?,?,?)',
        [input.nama, input.noHp, input.wilayahId || null, 'support', 'dispatcher', loginAccountId, input.aktif])
      return { saved: true }
    }
    case 'updateUser': {
      const loginAccountId = parseLoginAccountId(input.loginAccountId)
      await validateLoginAccountId(loginAccountId, Number(input.id))
      await execute('UPDATE user SET nama=?,no_hp=?,wilayah_id=?,role=?,jenis_support=?,login_account_id=?,aktif=? WHERE id=?',
        [input.nama, input.noHp, input.wilayahId || null, 'support', 'dispatcher', loginAccountId, input.aktif, input.id])
      return { saved: true }
    }
    case 'deleteUser':
      await execute('DELETE FROM user WHERE id=?', [input.id])
      return { deleted: true }
    case 'rumahSakit': return listHospitals()
    case 'activeRS': return listHospitals('WHERE r.aktif=1')
    case 'addRS':
      await execute('INSERT INTO rumah_sakit(nama,iprs,tingkat_keramaian_grup,wilayah_id,aktif,kontak_it) VALUES(?,?,?,?,?,?)',
        [input.nama, input.iprs, input.grup, input.wilayahId || null, input.aktif, JSON.stringify(normalizeHospitalContacts(input.kontakIt || []))])
      return { saved: true }
    case 'updateRS':
      await execute('UPDATE rumah_sakit SET nama=?,iprs=?,tingkat_keramaian_grup=?,wilayah_id=?,aktif=?,kontak_it=? WHERE id=?',
        [input.nama, input.iprs, input.grup, input.wilayahId || null, input.aktif, JSON.stringify(normalizeHospitalContacts(input.kontakIt || [])), input.id])
      return { saved: true }
    case 'deleteRS':
      await execute('DELETE FROM rumah_sakit WHERE id=?', [input.id])
      return { deleted: true }
    case 'importRS': return importHospitals(input.rows)
    case 'wilayah': return execute('SELECT * FROM wilayah WHERE aktif=1 ORDER BY nama')
    case 'wilayahAll': return execute('SELECT * FROM wilayah ORDER BY nama')
    case 'addWilayah':
      await execute('INSERT INTO wilayah(nama,aktif) VALUES(?,?)', [input.nama, input.aktif])
      return { saved: true }
    case 'updateWilayah':
      await execute('UPDATE wilayah SET nama=?,aktif=? WHERE id=?', [input.nama, input.aktif, input.id])
      return { saved: true }
    case 'deleteWilayah':
      await execute('DELETE FROM wilayah WHERE id=?', [input.id])
      return { deleted: true }
    case 'shift': return execute('SELECT * FROM shift WHERE aktif=1 ORDER BY id')
    case 'shiftAll': return execute('SELECT * FROM shift ORDER BY id')
    case 'addShift':
      await execute('INSERT INTO shift(nama,kode,jam_mulai,jam_selesai,aktif) VALUES(?,?,?,?,?)',
        [input.nama, input.kode, input.jamMulai || '', input.jamSelesai || '', input.aktif])
      return { saved: true }
    case 'updateShift':
      await execute('UPDATE shift SET nama=?,kode=?,jam_mulai=?,jam_selesai=?,aktif=? WHERE id=?',
        [input.nama, input.kode, input.jamMulai || '', input.jamSelesai || '', input.aktif, input.id])
      return { saved: true }
    case 'deleteShift':
      await execute('DELETE FROM shift WHERE id=?', [input.id])
      return { deleted: true }
    case 'bookmarks': return listBookmarks()
    case 'addBookmark': return addBookmark(input)
    case 'updateBookmark': return updateBookmark(input)
    case 'deleteBookmark': return deleteBookmark(input.id)
    case 'kendalaRS': return listKendalaRS()
    case 'addKendalaRS': return addKendalaRS(input, session)
    case 'updateKendalaRS': return updateKendalaRS(input, session)
    case 'deleteKendalaRS': return deleteKendalaRS(input.id)
    case 'activeSupport':
      return execute(`SELECT u.id,u.nama,u.no_hp,u.wilayah_id,'support' AS role,u.aktif,u.created_at,
          w.nama AS wilayah_nama FROM user u
        LEFT JOIN wilayah w ON w.id=u.wilayah_id
        WHERE u.aktif=1 ORDER BY u.nama`)
    case 'historyWindow':
      return execute(`SELECT user_id,rumah_sakit_id,shift_id,bobot,tanggal FROM nama_support_jaga
        WHERE tanggal>=date('now','localtime',?) ORDER BY tanggal ASC,id ASC`,
      [`-${Math.max(1, Math.min(365, Number(input.days) || 30))} days`])
    case 'existingDate':
      return input.shiftId === undefined
        ? execute('SELECT * FROM nama_support_jaga WHERE tanggal=? LIMIT 1', [input.tanggal])
        : execute('SELECT * FROM nama_support_jaga WHERE tanggal=? AND shift_id=? LIMIT 1', [input.tanggal, Number(input.shiftId)])
    case 'existingDateV2':
      return execute(`SELECT j.*,r.wilayah_id FROM jadwal_jaga_v2 j
        JOIN rumah_sakit r ON r.id=j.rumah_sakit_id
        WHERE j.tanggal=?${input.shiftId === undefined ? '' : ' AND j.shift_id=?'}
        ORDER BY r.wilayah_id,r.nama`,
      input.shiftId === undefined ? [input.tanggal] : [input.tanggal, Number(input.shiftId)])
    case 'activeScheduleShares': return listActiveScheduleShares()
    case 'saveBatch': return saveBatch(input.batchId, input.tanggal, input.hasil, input.shiftId)
    case 'saveBatchV2': return saveBatchV2(input.batchId, input.tanggal, input.hasil)
    case 'createScheduleShare': return createScheduleShare(input)
    case 'updateJagaUser': return updateJagaUser(input)
    case 'swapJagaUsers': return swapJagaUsers(input)
    case 'deleteBatch':
      await execute('DELETE FROM nama_support_jaga WHERE batch_id=?', [input.batchId])
      return { deleted: true }
    case 'history': {
      const filters = input.filters || {}
      const where = []
      const args = []
      if (filters.tanggal) { where.push('j.tanggal=?'); args.push(filters.tanggal) }
      if (filters.month) {
        const month = String(filters.month)
        if (!/^\d{4}-\d{2}$/.test(month)) throw badRequest('Bulan tidak valid')
        where.push("j.tanggal>=? AND j.tanggal<=?")
        args.push(`${month}-01`, `${month}-31`)
      }
      if (filters.rsId) { where.push('j.rumah_sakit_id=?'); args.push(Number(filters.rsId)) }
      if (filters.userId) { where.push('j.user_id=?'); args.push(Number(filters.userId)) }
      if (filters.shiftId) { where.push('j.shift_id=?'); args.push(Number(filters.shiftId)) }
      if (filters.wilayahId) { where.push('r.wilayah_id=?'); args.push(Number(filters.wilayahId)) }
      return execute(`SELECT j.*,u.nama AS support_nama,r.nama AS rs_nama,r.iprs,
        r.tingkat_keramaian_grup,r.wilayah_id,w.nama AS wilayah_nama,
        s.nama AS shift_nama,s.kode AS shift_kode,s.jam_mulai,s.jam_selesai
        FROM nama_support_jaga j
        JOIN user u ON u.id=j.user_id
        JOIN rumah_sakit r ON r.id=j.rumah_sakit_id
        LEFT JOIN wilayah w ON w.id=r.wilayah_id
        LEFT JOIN shift s ON s.id=j.shift_id
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY j.tanggal DESC,j.id DESC`, args)
    }
    case 'historyV2': {
      const filters = input.filters || {}
      const month = String(filters.month || '')
      if (!/^\d{4}-\d{2}$/.test(month) || Number(month.slice(5, 7)) < 1 || Number(month.slice(5, 7)) > 12) {
        throw badRequest('Bulan laporan Dispatcher-Resolver tidak valid')
      }
      const where = ['j.tanggal>=? AND j.tanggal<=?']
      const args = [`${month}-01`, `${month}-31`]
      if (filters.wilayahId) {
        const wilayahId = Number(filters.wilayahId)
        if (!Number.isInteger(wilayahId) || wilayahId < 1) throw badRequest('Wilayah laporan tidak valid')
        where.push('r.wilayah_id=?')
        args.push(wilayahId)
      }
      if (filters.shiftId) {
        const shiftId = Number(filters.shiftId)
        if (!Number.isInteger(shiftId) || shiftId < 1) throw badRequest('Shift laporan tidak valid')
        where.push('j.shift_id=?')
        args.push(shiftId)
      }
      return execute(`SELECT j.id,j.tanggal,j.rumah_sakit_id,j.dispatcher_id,j.resolver_id,j.shift_id,
          r.nama AS rs_nama,r.iprs,r.wilayah_id,w.nama AS wilayah_nama,
          dispatcher.nama AS dispatcher_nama,resolver.nama AS resolver_nama,s.nama AS shift_nama
        FROM jadwal_jaga_v2 j
        JOIN rumah_sakit r ON r.id=j.rumah_sakit_id
        LEFT JOIN wilayah w ON w.id=r.wilayah_id
        JOIN user dispatcher ON dispatcher.id=j.dispatcher_id
        JOIN user resolver ON resolver.id=j.resolver_id
        LEFT JOIN shift s ON s.id=j.shift_id
        WHERE ${where.join(' AND ')}
        ORDER BY j.tanggal DESC,s.nama,r.nama`, args)
    }
    case 'activityLogs': return listActivityLogs(input.filters)
    case 'backupExport': return backupExport()
    case 'backupImport': return backupImport(input.data)
    case 'resetData': return resetData()
    default: throw Object.assign(new Error('Operasi database tidak dikenal'), { statusCode: 404 })
  }
}

export async function handler(event) {
  const method = event.httpMethod
  const action = method === 'GET'
    ? event.queryStringParameters?.action
    : (() => {
      try { return JSON.parse(event.body || '{}').action } catch { return '' }
    })()

  if (method === 'POST' && !validateOrigin(event)) {
    return jsonResponse(403, { error: 'Origin permintaan tidak diizinkan' })
  }

  if (method === 'GET' && action === 'session') {
    try {
      const session = await authenticatedSession(event)
      return jsonResponse(200, {
        authenticated: Boolean(session),
        offlineExpiresAt: session ? session.expiresAt * 1000 : null,
      })
    } catch (error) {
      return jsonResponse(500, { error: error.message })
    }
  }

  if (method === 'GET' && action === 'sharedSchedule') {
    try {
      await initialize()
      return jsonResponse(200, { result: await getSharedSchedule(event.queryStringParameters?.token) })
    } catch (error) {
      const statusCode = error.statusCode || 500
      if (statusCode === 500) console.error('Shared schedule request failed:', error)
      return jsonResponse(statusCode, {
        error: statusCode === 500 ? 'Jadwal tidak dapat dimuat saat ini' : error.message,
      })
    }
  }

  if (method === 'POST' && action === 'login') {
    try {
      const body = JSON.parse(event.body || '{}')
      const expectedUsername = process.env.ADMIN_USERNAME
      const expectedPassword = process.env.ADMIN_PASSWORD
      if (!expectedUsername || !expectedPassword) {
        throw new Error('ADMIN_USERNAME dan ADMIN_PASSWORD harus diatur di Netlify')
      }
      sessionSecret()
      const username = typeof body.username === 'string' ? body.username.trim() : ''
      const password = typeof body.password === 'string' ? body.password : ''
      const usernameMatches = constantTimeEqual(username, expectedUsername)
      const passwordMatches = constantTimeEqual(password, expectedPassword)
      const isAdmin = usernameMatches && passwordMatches
      if (usernameMatches && !isAdmin) {
        return jsonResponse(401, { error: 'Email atau password salah' })
      }
      try {
        await initialize()
      } catch (error) {
        console.error('Turso initialization failed:', error)
        if (error.message.includes('TURSO_DATABASE_URL') || error.message.includes('TURSO_AUTH_TOKEN')) {
          return jsonResponse(503, { error: error.message })
        }
        return jsonResponse(503, { error: 'Database Turso belum dapat diakses. Periksa URL dan auth token di Netlify.' })
      }
      if (isAdmin) {
        const token = signedSession({ type: 'admin', username: expectedUsername })
        const offlineExpiresAt = sessionExpiry(token)
        await logActivity(
          { nama: 'Admin Utama', username: expectedUsername },
          { kategori: 'Autentikasi', aksi: 'Login', detail: 'Masuk ke aplikasi' },
        )
        return jsonResponse(200, { authenticated: true, offlineExpiresAt }, {
          'Set-Cookie': cookie(token, SESSION_SECONDS),
        })
      }

      if (password.length < 8 || password.length > 256) {
        return jsonResponse(401, { error: 'Email atau password salah' })
      }
      const accounts = await execute(
        'SELECT id,nama,username,password_hash,session_version FROM akun_login WHERE username=? COLLATE NOCASE AND aktif=1',
        [username],
      )
      if (!accounts.length || !await verifyPassword(password, accounts[0].password_hash)) {
        return jsonResponse(401, { error: 'Email atau password salah' })
      }
      const account = accounts[0]
      const token = signedSession({
        type: 'account',
        accountId: account.id,
        sessionVersion: account.session_version,
      })
      const offlineExpiresAt = sessionExpiry(token)
      await logActivity(
        { nama: account.nama, username: account.username },
        { kategori: 'Autentikasi', aksi: 'Login', detail: 'Masuk ke aplikasi' },
      )
      return jsonResponse(200, { authenticated: true, offlineExpiresAt }, {
        'Set-Cookie': cookie(token, SESSION_SECONDS),
      })
    } catch (error) {
      return jsonResponse(500, { error: error.message })
    }
  }

  if (method === 'POST' && action === 'logout') {
    const session = readSession(event)
    if (session) {
      try {
        const resolved = await authenticatedSession(event)
        if (resolved) {
          await logActivity(resolved, { kategori: 'Autentikasi', aksi: 'Logout', detail: 'Keluar dari aplikasi' })
        }
      } catch { /* abaikan kegagalan log saat logout */ }
    }
    return jsonResponse(200, { authenticated: false }, { 'Set-Cookie': cookie('', 0) })
  }

  if (method !== 'POST') return jsonResponse(405, { error: 'Metode tidak diizinkan' })

  try {
    const session = await authenticatedSession(event)
    if (!session) return jsonResponse(401, { error: 'Sesi login berakhir. Silakan login kembali.' })
    await initialize()
    const input = JSON.parse(event.body || '{}')
    const result = await dispatch(action, input, session)
    const activity = buildActivityEntry(action, input, result)
    if (activity) await logActivity(session, activity)
    return jsonResponse(200, { result })
  } catch (error) {
    const statusCode = error.statusCode || 500
    console.error('Turso API request failed:', error)
    let message = statusCode === 500 ? 'Operasi database gagal' : error.message
    if (error.message.includes('UNIQUE constraint failed: rumah_sakit.iprs')) {
      message = 'IPRS sudah digunakan'
    } else if (error.message.includes('UNIQUE constraint failed: wilayah.nama')) {
      message = 'Nama wilayah sudah digunakan'
    } else if (error.message.includes('UNIQUE constraint failed: akun_login.username')) {
      message = 'Email sudah digunakan'
    } else if (error.message.includes('UNIQUE constraint failed: jabatan.nama')) {
      message = 'Nama jabatan sudah digunakan'
    }
    return jsonResponse(statusCode, { error: message })
  }
}
