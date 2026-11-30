export const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS user (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL,
  no_hp TEXT,
  wilayah_id INTEGER REFERENCES wilayah(id) ON DELETE SET NULL,
  role TEXT NOT NULL DEFAULT 'support' CHECK(role IN ('admin','support')),
  aktif INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS wilayah (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL UNIQUE,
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
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS nama_support_jaga (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id TEXT NOT NULL,
  tanggal TEXT NOT NULL,
  rumah_sakit_id INTEGER NOT NULL REFERENCES rumah_sakit(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  bobot INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_jaga_tanggal ON nama_support_jaga(tanggal);
CREATE INDEX IF NOT EXISTS idx_jaga_user ON nama_support_jaga(user_id);
CREATE INDEX IF NOT EXISTS idx_jaga_rs ON nama_support_jaga(rumah_sakit_id);
`

export function migrate(db) {
  const rsCols = db.exec("PRAGMA table_info(rumah_sakit)")[0]?.values.map((row) => row[1]) ?? []
  if (!rsCols.includes('wilayah_id')) {
    db.run('ALTER TABLE rumah_sakit ADD COLUMN wilayah_id INTEGER REFERENCES wilayah(id) ON DELETE SET NULL')
  }
  const userCols = db.exec("PRAGMA table_info(user)")[0]?.values.map((row) => row[1]) ?? []
  if (!userCols.includes('wilayah_id')) {
    db.run('ALTER TABLE user ADD COLUMN wilayah_id INTEGER REFERENCES wilayah(id) ON DELETE SET NULL')
  }
}

export function seedIfEmpty(db) {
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
