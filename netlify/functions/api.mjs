import { createHmac, timingSafeEqual } from 'node:crypto'
import { createClient } from '@libsql/client/http'

const SESSION_COOKIE = 'pic_jaga_session'
const SESSION_SECONDS = 12 * 60 * 60
let db
let initialized

const schema = [
  `CREATE TABLE IF NOT EXISTS wilayah (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nama TEXT NOT NULL UNIQUE,
    aktif INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )`,
  `CREATE TABLE IF NOT EXISTS user (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nama TEXT NOT NULL,
    no_hp TEXT,
    wilayah_id INTEGER REFERENCES wilayah(id) ON DELETE SET NULL,
    role TEXT NOT NULL DEFAULT 'support' CHECK(role IN ('admin','support')),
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
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )`,
  `CREATE TABLE IF NOT EXISTS nama_support_jaga (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id TEXT NOT NULL,
    tanggal TEXT NOT NULL,
    rumah_sakit_id INTEGER NOT NULL REFERENCES rumah_sakit(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    bobot INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )`,
  'CREATE INDEX IF NOT EXISTS idx_jaga_tanggal ON nama_support_jaga(tanggal)',
  'CREATE INDEX IF NOT EXISTS idx_jaga_user ON nama_support_jaga(user_id)',
  'CREATE INDEX IF NOT EXISTS idx_jaga_rs ON nama_support_jaga(rumah_sakit_id)',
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

function signedSession(username) {
  const payload = Buffer.from(JSON.stringify({
    username,
    expiresAt: Math.floor(Date.now() / 1000) + SESSION_SECONDS,
  })).toString('base64url')
  const signature = createHmac('sha256', sessionSecret()).update(payload).digest('base64url')
  return `${payload}.${signature}`
}

function getCookie(event, name) {
  const cookies = event.headers.cookie || event.headers.Cookie || ''
  const item = cookies.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))
  return item ? decodeURIComponent(item.slice(name.length + 1)) : ''
}

function hasSession(event) {
  const value = getCookie(event, SESSION_COOKIE)
  const separator = value.lastIndexOf('.')
  if (separator < 1) return false
  const payload = value.slice(0, separator)
  const supplied = Buffer.from(value.slice(separator + 1))
  const expected = Buffer.from(createHmac('sha256', sessionSecret()).update(payload).digest('base64url'))
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return false
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    return data.username === process.env.ADMIN_USERNAME && data.expiresAt > Math.floor(Date.now() / 1000)
  } catch {
    return false
  }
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

async function initialize() {
  if (!initialized) {
    initialized = (async () => {
      const client = getDb()
      await client.batch(schema, 'write')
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
    })().catch((error) => {
      initialized = null
      throw error
    })
  }
  return initialized
}

async function listUsers() {
  return execute(`SELECT u.*, w.nama AS wilayah_nama FROM user u
    LEFT JOIN wilayah w ON w.id=u.wilayah_id ORDER BY u.nama`)
}

async function listHospitals(where = '', args = []) {
  return execute(`SELECT r.*, w.nama AS wilayah_nama FROM rumah_sakit r
    LEFT JOIN wilayah w ON w.id=r.wilayah_id ${where} ORDER BY r.nama`, args)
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
      if (existing.length) {
        await tx.execute({
          sql: 'UPDATE rumah_sakit SET nama=?,iprs=?,tingkat_keramaian_grup=?,wilayah_id=?,aktif=? WHERE id=?',
          args: [row.nama.trim(), row.iprs.trim(), row.grup, wilayahId, row.aktif, existing[0].id],
        })
        updated++
      } else {
        await tx.execute({
          sql: 'INSERT INTO rumah_sakit(nama,iprs,tingkat_keramaian_grup,wilayah_id,aktif) VALUES(?,?,?,?,?)',
          args: [row.nama.trim(), row.iprs.trim(), row.grup, wilayahId, row.aktif],
        })
        added++
      }
    }
    return { added, updated }
  })
}

async function saveBatch(batchId, tanggal, hasil) {
  if (!batchId || !tanggal || !Array.isArray(hasil)) throw new Error('Data hasil jaga tidak valid')
  await transaction(async (tx) => {
    await tx.execute({ sql: 'DELETE FROM nama_support_jaga WHERE tanggal=?', args: [tanggal] })
    for (const item of hasil) {
      await tx.execute({
        sql: 'INSERT INTO nama_support_jaga(batch_id,tanggal,rumah_sakit_id,user_id,bobot) VALUES(?,?,?,?,?)',
        args: [batchId, tanggal, item.rumah_sakit_id, item.user_id, item.bobot],
      })
    }
  })
  return { saved: hasil.length }
}

async function backupExport() {
  const tables = {}
  for (const table of ['wilayah', 'user', 'rumah_sakit', 'nama_support_jaga']) {
    tables[table] = await execute(`SELECT * FROM ${table} ORDER BY id`)
  }
  return { version: 1, tables }
}

async function backupImport(data) {
  const required = ['wilayah', 'user', 'rumah_sakit', 'nama_support_jaga']
  if (data?.version !== 1 || !required.every((table) => Array.isArray(data.tables?.[table]))) {
    throw new Error('File backup PIC Jaga tidak valid')
  }
  await transaction(async (tx) => {
    for (const table of ['nama_support_jaga', 'rumah_sakit', 'user', 'wilayah']) {
      await tx.execute({ sql: `DELETE FROM ${table}` })
    }
    for (const row of data.tables.wilayah) {
      await tx.execute({
        sql: 'INSERT INTO wilayah(id,nama,aktif,created_at) VALUES(?,?,?,?)',
        args: [row.id, row.nama, row.aktif, row.created_at],
      })
    }
    for (const row of data.tables.user) {
      await tx.execute({
        sql: 'INSERT INTO user(id,nama,no_hp,wilayah_id,role,aktif,created_at) VALUES(?,?,?,?,?,?,?)',
        args: [row.id, row.nama, row.no_hp, row.wilayah_id, row.role, row.aktif, row.created_at],
      })
    }
    for (const row of data.tables.rumah_sakit) {
      await tx.execute({
        sql: 'INSERT INTO rumah_sakit(id,nama,iprs,tingkat_keramaian_grup,wilayah_id,aktif,created_at) VALUES(?,?,?,?,?,?,?)',
        args: [row.id, row.nama, row.iprs, row.tingkat_keramaian_grup, row.wilayah_id, row.aktif, row.created_at],
      })
    }
    for (const row of data.tables.nama_support_jaga) {
      await tx.execute({
        sql: 'INSERT INTO nama_support_jaga(id,batch_id,tanggal,rumah_sakit_id,user_id,bobot,created_at) VALUES(?,?,?,?,?,?,?)',
        args: [row.id, row.batch_id, row.tanggal, row.rumah_sakit_id, row.user_id, row.bobot, row.created_at],
      })
    }
  })
  return { imported: true }
}

async function resetData() {
  await transaction(async (tx) => {
    for (const table of ['nama_support_jaga', 'rumah_sakit', 'user', 'wilayah']) {
      await tx.execute({ sql: `DELETE FROM ${table}` })
    }
    await tx.execute({ sql: "DELETE FROM sqlite_sequence WHERE name IN ('nama_support_jaga','rumah_sakit','user','wilayah')" })
    for (const nama of ['Wilayah 1', 'Wilayah 2', 'Wilayah 3', 'Wilayah 4']) {
      await tx.execute({ sql: 'INSERT INTO wilayah(nama,aktif) VALUES(?,1)', args: [nama] })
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

async function dispatch(action, input) {
  switch (action) {
    case 'users': return listUsers()
    case 'addUser':
      await execute('INSERT INTO user(nama,no_hp,wilayah_id,role,aktif) VALUES(?,?,?,?,?)',
        [input.nama, input.noHp, input.wilayahId || null, input.role, input.aktif])
      return { saved: true }
    case 'updateUser':
      await execute('UPDATE user SET nama=?,no_hp=?,wilayah_id=?,role=?,aktif=? WHERE id=?',
        [input.nama, input.noHp, input.wilayahId || null, input.role, input.aktif, input.id])
      return { saved: true }
    case 'deleteUser':
      await execute('DELETE FROM user WHERE id=?', [input.id])
      return { deleted: true }
    case 'rumahSakit': return listHospitals()
    case 'activeRS': return listHospitals('WHERE r.aktif=1')
    case 'addRS':
      await execute('INSERT INTO rumah_sakit(nama,iprs,tingkat_keramaian_grup,wilayah_id,aktif) VALUES(?,?,?,?,?)',
        [input.nama, input.iprs, input.grup, input.wilayahId || null, input.aktif])
      return { saved: true }
    case 'updateRS':
      await execute('UPDATE rumah_sakit SET nama=?,iprs=?,tingkat_keramaian_grup=?,wilayah_id=?,aktif=? WHERE id=?',
        [input.nama, input.iprs, input.grup, input.wilayahId || null, input.aktif, input.id])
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
    case 'activeSupport':
      return execute(`SELECT u.*, w.nama AS wilayah_nama FROM user u
        LEFT JOIN wilayah w ON w.id=u.wilayah_id
        WHERE u.role='support' AND u.aktif=1 ORDER BY u.nama`)
    case 'historyWindow':
      return execute(`SELECT user_id,rumah_sakit_id,bobot,tanggal FROM nama_support_jaga
        WHERE tanggal>=date('now','localtime',?) ORDER BY tanggal ASC,id ASC`,
      [`-${Math.max(1, Math.min(365, Number(input.days) || 30))} days`])
    case 'existingDate':
      return execute('SELECT * FROM nama_support_jaga WHERE tanggal=? LIMIT 1', [input.tanggal])
    case 'saveBatch': return saveBatch(input.batchId, input.tanggal, input.hasil)
    case 'deleteBatch':
      await execute('DELETE FROM nama_support_jaga WHERE batch_id=?', [input.batchId])
      return { deleted: true }
    case 'history': {
      const filters = input.filters || {}
      const where = []
      const args = []
      if (filters.tanggal) { where.push('j.tanggal=?'); args.push(filters.tanggal) }
      if (filters.rsId) { where.push('j.rumah_sakit_id=?'); args.push(Number(filters.rsId)) }
      if (filters.userId) { where.push('j.user_id=?'); args.push(Number(filters.userId)) }
      return execute(`SELECT j.*,u.nama AS support_nama,r.nama AS rs_nama,r.iprs,
        r.tingkat_keramaian_grup,w.nama AS wilayah_nama
        FROM nama_support_jaga j
        JOIN user u ON u.id=j.user_id
        JOIN rumah_sakit r ON r.id=j.rumah_sakit_id
        LEFT JOIN wilayah w ON w.id=r.wilayah_id
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY j.tanggal DESC,j.id DESC`, args)
    }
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
      return jsonResponse(200, { authenticated: hasSession(event) })
    } catch (error) {
      return jsonResponse(500, { error: error.message })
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
      const usernameMatches = constantTimeEqual(body.username, expectedUsername)
      const passwordMatches = constantTimeEqual(body.password, expectedPassword)
      if (!usernameMatches || !passwordMatches) {
        return jsonResponse(401, { error: 'Username atau password salah' })
      }
      try {
        await initialize()
      } catch (error) {
        console.error('Turso initialization failed:', error)
        return jsonResponse(503, { error: 'Database Turso belum dapat diakses. Periksa URL dan auth token di Netlify.' })
      }
      const token = signedSession(expectedUsername)
      return jsonResponse(200, { authenticated: true }, {
        'Set-Cookie': cookie(token, SESSION_SECONDS),
      })
    } catch (error) {
      return jsonResponse(500, { error: error.message })
    }
  }

  if (method === 'POST' && action === 'logout') {
    return jsonResponse(200, { authenticated: false }, { 'Set-Cookie': cookie('', 0) })
  }

  if (method !== 'POST') return jsonResponse(405, { error: 'Metode tidak diizinkan' })

  try {
    if (!hasSession(event)) return jsonResponse(401, { error: 'Sesi login berakhir. Silakan login kembali.' })
    await initialize()
    const input = JSON.parse(event.body || '{}')
    const result = await dispatch(action, input)
    return jsonResponse(200, { result })
  } catch (error) {
    const statusCode = error.statusCode || 500
    console.error('Turso API request failed:', error)
    const message = error.message.includes('UNIQUE constraint failed: rumah_sakit.iprs')
      ? 'IPRS sudah digunakan'
      : error.message.includes('UNIQUE constraint failed: wilayah.nama')
        ? 'Nama wilayah sudah digunakan'
        : statusCode === 500 ? 'Operasi database gagal' : error.message
    return jsonResponse(statusCode, { error: message })
  }
}
