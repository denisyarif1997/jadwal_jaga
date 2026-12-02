import sqlWasmJsUrl from 'sql.js/dist/sql-wasm-browser.js?url'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import { get } from 'idb-keyval'

const LEGACY_KEY = 'pic-jaga-sqlite'
let sqlLoader

function loadSqlJs() {
  if (!sqlLoader) {
    sqlLoader = new Promise((resolve, reject) => {
      if (window.initSqlJs) {
        resolve(window.initSqlJs)
        return
      }
      const script = document.createElement('script')
      script.src = sqlWasmJsUrl
      script.onload = () => resolve(window.initSqlJs)
      script.onerror = () => reject(new Error('Gagal memuat modul SQLite untuk migrasi'))
      document.head.appendChild(script)
    })
  }
  return sqlLoader
}

function readTable(db, table) {
  const result = db.exec(`SELECT * FROM ${table}`)[0]
  if (!result) return []
  return result.values.map((values) => Object.fromEntries(
    result.columns.map((column, index) => [column, values[index]]),
  ))
}

function normalizeLegacyDatabase(bytes) {
  return loadSqlJs().then(async (initSqlJs) => {
    const SQL = await initSqlJs({ locateFile: () => wasmUrl })
    const db = new SQL.Database(bytes)
    try {
      const tables = db.exec("SELECT name FROM sqlite_master WHERE type='table'")[0]?.values.flat() ?? []
      const required = ['user', 'rumah_sakit', 'wilayah', 'nama_support_jaga']
      if (!required.every((table) => tables.includes(table))) {
        throw new Error('File bukan database deni-workspace yang valid')
      }
      const now = new Date().toISOString()
      const fallback = (row, key, value) => row[key] === undefined ? value : row[key]
      return {
        version: 1,
        tables: {
          wilayah: readTable(db, 'wilayah').map((row) => ({
            id: row.id,
            nama: row.nama,
            aktif: fallback(row, 'aktif', 1),
            created_at: fallback(row, 'created_at', now),
          })),
          user: readTable(db, 'user').map((row) => ({
            id: row.id,
            nama: row.nama,
            no_hp: fallback(row, 'no_hp', null),
            wilayah_id: fallback(row, 'wilayah_id', null),
            role: fallback(row, 'role', 'support'),
            aktif: fallback(row, 'aktif', 1),
            created_at: fallback(row, 'created_at', now),
          })),
          rumah_sakit: readTable(db, 'rumah_sakit').map((row) => ({
            id: row.id,
            nama: row.nama,
            iprs: row.iprs,
            tingkat_keramaian_grup: fallback(row, 'tingkat_keramaian_grup', 'hijau'),
            wilayah_id: fallback(row, 'wilayah_id', null),
            aktif: fallback(row, 'aktif', 1),
            created_at: fallback(row, 'created_at', now),
          })),
          nama_support_jaga: readTable(db, 'nama_support_jaga').map((row) => ({
            id: row.id,
            batch_id: row.batch_id,
            tanggal: row.tanggal,
            rumah_sakit_id: row.rumah_sakit_id,
            user_id: row.user_id,
            bobot: row.bobot,
            created_at: fallback(row, 'created_at', now),
          })),
        },
      }
    } finally {
      db.close()
    }
  })
}

export const readLegacySqliteFile = (bytes) => normalizeLegacyDatabase(bytes)

export async function readLegacyLocalData() {
  const saved = await get(LEGACY_KEY)
  if (!saved) throw new Error('Tidak ditemukan database lokal lama di browser ini')
  return normalizeLegacyDatabase(saved)
}
