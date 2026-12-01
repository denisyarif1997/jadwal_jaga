import sqlWasmJsUrl from 'sql.js/dist/sql-wasm-browser.js?url'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import { get, set } from 'idb-keyval'
import { SCHEMA_SQL, seedIfEmpty, migrate } from './schema'

const IDB_KEY = 'pic-jaga-sqlite'
let SQL
let db
let sqlLoader

function loadSqlJs() {
  if (sqlLoader) return sqlLoader
  sqlLoader = new Promise((resolve, reject) => {
    if (window.initSqlJs) {
      resolve(window.initSqlJs)
      return
    }
    const script = document.createElement('script')
    script.src = sqlWasmJsUrl
    script.onload = () => resolve(window.initSqlJs)
    script.onerror = () => reject(new Error('Gagal memuat modul SQL.js'))
    document.head.appendChild(script)
  })
  return sqlLoader
}

export async function initDb() {
  if (db) return db
  const initSqlJs = await loadSqlJs()
  SQL = await initSqlJs({ locateFile: () => wasmUrl })
  const saved = await get(IDB_KEY)
  db = saved ? new SQL.Database(saved) : new SQL.Database()
  db.run(SCHEMA_SQL)
  migrate(db)
  seedIfEmpty(db)
  await persist()
  return db
}

export async function persist() {
  if (db) await set(IDB_KEY, db.export())
}

export function query(sql, params = []) {
  const stmt = db.prepare(sql)
  stmt.bind(params)
  const rows = []
  while (stmt.step()) rows.push(stmt.getAsObject())
  stmt.free()
  return rows
}

export async function exec(sql, params = []) {
  db.run(sql, params)
  await persist()
}

export function exportBytes() {
  return db.export()
}

export async function importBytes(bytes) {
  const test = new SQL.Database(bytes)
  const result = test.exec("SELECT name FROM sqlite_master WHERE type='table'")
  const tables = result[0]?.values.flat() ?? []
  const required = ['user', 'rumah_sakit', 'wilayah', 'nama_support_jaga']
  if (!required.every((table) => tables.includes(table))) {
    test.close()
    throw new Error('File bukan database PIC Jaga yang valid')
  }
  db = test
  db.run('PRAGMA foreign_keys = ON;')
  await persist()
}

export async function resetDb() {
  db.run('PRAGMA foreign_keys = OFF')
  db.run('DELETE FROM nama_support_jaga')
  db.run('DELETE FROM rumah_sakit')
  db.run('DELETE FROM wilayah')
  db.run('DELETE FROM user')
  db.run('DELETE FROM sqlite_sequence')
  db.run('PRAGMA foreign_keys = ON')
  seedIfEmpty(db)
  await persist()
}

export async function importRumahSakit(rows) {
  let added = 0
  let updated = 0

  db.run('BEGIN')
  try {
    for (const row of rows) {
      let wilayahId = null
      if (row.wilayah) {
        const wilayahRows = db.exec(
          'SELECT id FROM wilayah WHERE lower(trim(nama)) = lower(trim(?)) LIMIT 1',
          [row.wilayah],
        )[0]?.values
        if (wilayahRows?.length) {
          wilayahId = wilayahRows[0][0]
        } else {
          db.run('INSERT INTO wilayah(nama,aktif) VALUES(?,1)', [row.wilayah.trim()])
          const inserted = db.exec('SELECT last_insert_rowid()')[0].values[0][0]
          wilayahId = inserted
        }
      }

      const existing = db.exec(
        'SELECT id FROM rumah_sakit WHERE lower(trim(iprs)) = lower(trim(?)) LIMIT 1',
        [row.iprs],
      )[0]?.values
      if (existing?.length) {
        db.run(
          'UPDATE rumah_sakit SET nama=?,iprs=?,tingkat_keramaian_grup=?,wilayah_id=?,aktif=? WHERE id=?',
          [row.nama, row.iprs, row.grup, wilayahId, row.aktif, existing[0][0]],
        )
        updated++
      } else {
        db.run(
          'INSERT INTO rumah_sakit(nama,iprs,tingkat_keramaian_grup,wilayah_id,aktif) VALUES(?,?,?,?,?)',
          [row.nama, row.iprs, row.grup, wilayahId, row.aktif],
        )
        added++
      }
    }
    db.run('COMMIT')
  } catch (error) {
    db.run('ROLLBACK')
    throw error
  }
  await persist()
  return { added, updated }
}

export async function saveJagaBatch(batchId, tanggal, hasil) {
  db.run('BEGIN')
  try {
    db.run('DELETE FROM nama_support_jaga WHERE tanggal=?', [tanggal])
    for (const item of hasil) {
      db.run(
        'INSERT INTO nama_support_jaga(batch_id,tanggal,rumah_sakit_id,user_id,bobot) VALUES(?,?,?,?,?)',
        [batchId, tanggal, item.rumah_sakit_id, item.user_id, item.bobot],
      )
    }
    db.run('COMMIT')
  } catch (error) {
    db.run('ROLLBACK')
    throw error
  }
  await persist()
}
