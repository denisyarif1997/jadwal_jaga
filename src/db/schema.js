export const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS user (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL,
  no_hp TEXT,
  wilayah_id INTEGER REFERENCES wilayah(id) ON DELETE SET NULL,
  role TEXT NOT NULL DEFAULT 'support' CHECK(role IN ('admin','support')),
  jenis_support TEXT NOT NULL DEFAULT 'dispatcher' CHECK(jenis_support IN ('dispatcher','resolver')),
  aktif INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS wilayah (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL UNIQUE,
  aktif INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS shift (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL UNIQUE,
  kode TEXT NOT NULL UNIQUE,
  jam_mulai TEXT NOT NULL DEFAULT '',
  jam_selesai TEXT NOT NULL DEFAULT '',
  aktif INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS rumah_sakit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL,
  iprs TEXT NOT NULL UNIQUE,
  tingkat_keramaian_grup TEXT NOT NULL DEFAULT 'hijau' CHECK(tingkat_keramaian_grup IN ('hijau','kuning','merah')),
  wilayah_id INTEGER REFERENCES wilayah(id) ON DELETE SET NULL,
  aktif INTEGER NOT NULL DEFAULT 1,
  kontak_it TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS nama_support_jaga (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id TEXT NOT NULL,
  tanggal TEXT NOT NULL,
  rumah_sakit_id INTEGER NOT NULL REFERENCES rumah_sakit(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  shift_id INTEGER REFERENCES shift(id) ON DELETE SET NULL,
  bobot INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS jadwal_jaga_v2 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id TEXT NOT NULL,
  tanggal TEXT NOT NULL,
  rumah_sakit_id INTEGER NOT NULL REFERENCES rumah_sakit(id) ON DELETE CASCADE,
  dispatcher_id INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  resolver_id INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  shift_id INTEGER REFERENCES shift(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS kendala_rs (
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
);
CREATE INDEX IF NOT EXISTS idx_jaga_tanggal ON nama_support_jaga(tanggal);
CREATE INDEX IF NOT EXISTS idx_jaga_user ON nama_support_jaga(user_id);
CREATE INDEX IF NOT EXISTS idx_jaga_rs ON nama_support_jaga(rumah_sakit_id);
CREATE INDEX IF NOT EXISTS idx_jaga_v2_tanggal ON jadwal_jaga_v2(tanggal);
CREATE INDEX IF NOT EXISTS idx_kendala_rs_status ON kendala_rs(status,pinned,tanggal_tindak_lanjut);
`

export function migrate(db) {
  const kendalaCols = db.exec("PRAGMA table_info(kendala_rs)")[0]?.values.map((row) => row[1]) ?? []
  if (!kendalaCols.includes('created_by_name')) {
    db.run('ALTER TABLE kendala_rs ADD COLUMN created_by_name TEXT')
  }
  if (!kendalaCols.includes('updated_by_name')) {
    db.run('ALTER TABLE kendala_rs ADD COLUMN updated_by_name TEXT')
  }
  const kendalaSql = db.exec("SELECT sql FROM sqlite_master WHERE type='table' AND name='kendala_rs'")[0]?.values[0]?.[0] ?? ''
  if (!kendalaSql.includes("'backlog'") || !kendalaSql.includes("'proses'") || !kendalaSql.includes("'complete'")) {
    const operanKeColumn = kendalaCols.includes('operan_ke') ? 'operan_ke' : "''"
    db.run('DROP INDEX IF EXISTS idx_kendala_rs_status')
    db.run(`CREATE TABLE kendala_rs_new (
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
      )`)
    db.run(`INSERT INTO kendala_rs_new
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
      FROM kendala_rs`)
    db.run('DROP TABLE kendala_rs')
    db.run('ALTER TABLE kendala_rs_new RENAME TO kendala_rs')
    db.run('CREATE INDEX idx_kendala_rs_status ON kendala_rs(status,pinned,tanggal_tindak_lanjut)')
  }
  const migratedKendalaCols = db.exec("PRAGMA table_info(kendala_rs)")[0]?.values.map((row) => row[1]) ?? []
  if (!migratedKendalaCols.includes('operan_ke')) {
    db.run("ALTER TABLE kendala_rs ADD COLUMN operan_ke TEXT NOT NULL DEFAULT ''")
  }
  const jagaCols = db.exec("PRAGMA table_info(nama_support_jaga)")[0]?.values.map((row) => row[1]) ?? []
  if (!jagaCols.includes('shift_id')) {
    db.run('ALTER TABLE nama_support_jaga ADD COLUMN shift_id INTEGER REFERENCES shift(id) ON DELETE SET NULL')
  }
  const rsCols = db.exec("PRAGMA table_info(rumah_sakit)")[0]?.values.map((row) => row[1]) ?? []
  if (!rsCols.includes('wilayah_id')) {
    db.run('ALTER TABLE rumah_sakit ADD COLUMN wilayah_id INTEGER REFERENCES wilayah(id) ON DELETE SET NULL')
  }
  if (!rsCols.includes('kontak_it')) {
    db.run("ALTER TABLE rumah_sakit ADD COLUMN kontak_it TEXT NOT NULL DEFAULT '[]'")
  }
  const userCols = db.exec("PRAGMA table_info(user)")[0]?.values.map((row) => row[1]) ?? []
  if (!userCols.includes('wilayah_id')) {
    db.run('ALTER TABLE user ADD COLUMN wilayah_id INTEGER REFERENCES wilayah(id) ON DELETE SET NULL')
  }
  if (!userCols.includes('jenis_support')) {
    db.run("ALTER TABLE user ADD COLUMN jenis_support TEXT NOT NULL DEFAULT 'dispatcher' CHECK(jenis_support IN ('dispatcher','resolver'))")
  }
  db.run("UPDATE user SET role='support', jenis_support='dispatcher'")
}

export function seedIfEmpty(db) {
  const shiftCount = db.exec('SELECT COUNT(*) AS count FROM shift')[0]?.values[0][0] ?? 0
  if (!shiftCount) {
    const shifts = [
      ['Office', 'OFFICE'],
      ['Shift 1', 'SHIFT1'],
      ['Shift 2', 'SHIFT2'],
      ['Shift 3', 'SHIFT3'],
    ]
    shifts.forEach(([nama, kode]) => db.run(
      'INSERT INTO shift (nama, kode, jam_mulai, jam_selesai, aktif) VALUES (?, ?, ?, ?, 1)',
      [nama, kode, '', ''],
    ))
  }
  const userCount = db.exec('SELECT COUNT(*) AS count FROM user')[0]?.values[0][0] ?? 0
  if (!userCount) {
    const names = ['Andi', 'Budi', 'Citra', 'Dewi', 'Eko', 'Fajar']
    names.forEach((nama) => db.run(
      "INSERT INTO user (nama, role, aktif) VALUES (?, 'support', 1)",
      [nama],
    ))
  }
  const wilayahCount = db.exec('SELECT COUNT(*) AS count FROM wilayah')[0]?.values[0][0] ?? 0
  if (!wilayahCount) {
    const wilayah = ['Wilayah 1', 'Wilayah 2', 'Wilayah 3', 'Wilayah 4']
    wilayah.forEach((nama) => db.run(
      'INSERT INTO wilayah (nama, aktif) VALUES (?, 1)',
      [nama],
    ))
  }
  const rsCount = db.exec('SELECT COUNT(*) AS count FROM rumah_sakit')[0]?.values[0][0] ?? 0
  if (!rsCount) {
    const rs = [
      ['RS Harapan Bunda', 'IPRS001', 'hijau'],
      ['RS Melati', 'IPRS002', 'kuning'],
      ['RS Sehat Sentosa', 'IPRS003', 'merah'],
      ['RS Permata', 'IPRS004', 'hijau'],
      ['RS Nusantara', 'IPRS005', 'kuning'],
    ]
    rs.forEach((row) => db.run(
      'INSERT INTO rumah_sakit (nama, iprs, tingkat_keramaian_grup, aktif) VALUES (?, ?, ?, 1)',
      row,
    ))
  }
}
