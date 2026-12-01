import { exec, importRumahSakit, query, saveJagaBatch } from './database'

export const repo = {
  users: () => query(
    `SELECT u.*, w.nama AS wilayah_nama
     FROM user u
     LEFT JOIN wilayah w ON w.id = u.wilayah_id
     ORDER BY u.nama`,
  ),
  addUser: (nama, noHp, role, wilayahId, aktif) =>
    exec('INSERT INTO user(nama,no_hp,wilayah_id,role,aktif) VALUES(?,?,?,?,?)', [nama, noHp, wilayahId, role, aktif]),
  updateUser: (id, nama, noHp, role, wilayahId, aktif) =>
    exec('UPDATE user SET nama=?,no_hp=?,wilayah_id=?,role=?,aktif=? WHERE id=?', [nama, noHp, wilayahId, role, aktif, id]),
  deleteUser: (id) => exec('DELETE FROM user WHERE id=?', [id]),

  rumahSakit: () => query(
    `SELECT r.*, w.nama AS wilayah_nama
     FROM rumah_sakit r
     LEFT JOIN wilayah w ON w.id = r.wilayah_id
     ORDER BY r.nama`,
  ),
  addRS: (nama, iprs, grup, wilayahId, aktif) =>
    exec('INSERT INTO rumah_sakit(nama,iprs,tingkat_keramaian_grup,wilayah_id,aktif) VALUES(?,?,?,?,?)', [nama, iprs, grup, wilayahId, aktif]),
  updateRS: (id, nama, iprs, grup, wilayahId, aktif) =>
    exec('UPDATE rumah_sakit SET nama=?,iprs=?,tingkat_keramaian_grup=?,wilayah_id=?,aktif=? WHERE id=?', [nama, iprs, grup, wilayahId, aktif, id]),
  deleteRS: (id) => exec('DELETE FROM rumah_sakit WHERE id=?', [id]),
  importRS: importRumahSakit,

  activeRS: () => query(
    `SELECT r.*, w.nama AS wilayah_nama
     FROM rumah_sakit r
     LEFT JOIN wilayah w ON w.id = r.wilayah_id
     WHERE r.aktif=1
     ORDER BY r.nama`,
  ),

  wilayah: () => query('SELECT * FROM wilayah WHERE aktif=1 ORDER BY nama'),
  wilayahAll: () => query('SELECT * FROM wilayah ORDER BY nama'),
  addWilayah: (nama, aktif) =>
    exec('INSERT INTO wilayah(nama,aktif) VALUES(?,?)', [nama, aktif]),
  updateWilayah: (id, nama, aktif) =>
    exec('UPDATE wilayah SET nama=?,aktif=? WHERE id=?', [nama, aktif, id]),
  deleteWilayah: (id) => exec('DELETE FROM wilayah WHERE id=?', [id]),
  activeSupport: () => query(
    `SELECT u.*, w.nama AS wilayah_nama
     FROM user u
     LEFT JOIN wilayah w ON w.id = u.wilayah_id
     WHERE u.role='support' AND u.aktif=1
     ORDER BY u.nama`,
  ),
  historyWindow: (days) => query(
    `SELECT user_id, rumah_sakit_id, bobot, tanggal
     FROM nama_support_jaga
     WHERE tanggal >= date('now','localtime',?)
     ORDER BY tanggal ASC, id ASC`,
    [`-${days} days`],
  ),
  existingDate: (tanggal) => query('SELECT * FROM nama_support_jaga WHERE tanggal=? LIMIT 1', [tanggal]),
  saveBatch: saveJagaBatch,
  history: (where = '', params = []) => query(
    `SELECT j.*, u.nama AS support_nama, r.nama AS rs_nama, r.iprs, r.tingkat_keramaian_grup, w.nama AS wilayah_nama
     FROM nama_support_jaga j
     JOIN user u ON u.id=j.user_id
     JOIN rumah_sakit r ON r.id=j.rumah_sakit_id
     LEFT JOIN wilayah w ON w.id = r.wilayah_id
     ${where}
     ORDER BY j.tanggal DESC, j.id DESC`,
    params,
  ),
}
