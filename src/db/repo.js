import { cachedCallApi } from '../lib/cachedApi'

// TTL (milidetik)
const TTL_REF = 5 * 60 * 1000 // data referensi: 5 menit
const TTL_DYNAMIC = 2 * 60 * 1000 // data berubah sering: 2 menit

export const repo = {
  // ---------- Baca (di-cache) ----------
  users: () => cachedCallApi('users', {}, { ttlMs: TTL_REF }),
  loginAccounts: () => cachedCallApi('loginAccounts', {}, { ttlMs: TTL_REF }),
  jabatan: () => cachedCallApi('jabatan', {}, { ttlMs: TTL_REF }),

  rumahSakit: () => cachedCallApi('rumahSakit', {}, { ttlMs: TTL_REF }),
  wilayah: () => cachedCallApi('wilayah', {}, { ttlMs: TTL_REF }),
  wilayahAll: () => cachedCallApi('wilayahAll', {}, { ttlMs: TTL_REF }),
  shift: () => cachedCallApi('shift', {}, { ttlMs: TTL_REF }),
  shiftAll: () => cachedCallApi('shiftAll', {}, { ttlMs: TTL_REF }),

  bookmarks: () => cachedCallApi('bookmarks', {}, { ttlMs: TTL_REF }),
  panduanPenanganan: () =>
    cachedCallApi('panduanPenanganan', {}, { ttlMs: TTL_DYNAMIC }),
  kendalaRS: () => cachedCallApi('kendalaRS', {}, { ttlMs: TTL_DYNAMIC }),
  activeSupport: () => cachedCallApi('activeSupport', {}, { ttlMs: TTL_REF }),

  historyWindow: (days) =>
    cachedCallApi('historyWindow', { days }, { ttlMs: TTL_DYNAMIC }),
  existingDate: (tanggal, shiftId) =>
    cachedCallApi('existingDate', {
      tanggal,
      ...(shiftId === undefined ? {} : { shiftId: Number(shiftId) }),
    }, { ttlMs: TTL_DYNAMIC }),
  history: (filters) =>
    cachedCallApi('history', { filters: filters || {} }, { ttlMs: TTL_DYNAMIC }),
  historyV2: (filters) =>
    cachedCallApi('historyV2', { filters: filters || {} }, { ttlMs: TTL_DYNAMIC }),
  activeScheduleShares: () =>
    cachedCallApi('activeScheduleShares', {}, { skipCache: true }),

  // ---------- Tulis (invalidasi cache terkait) ----------
  addUser: (nama, noHp, wilayahId, aktif, loginAccountId) =>
    cachedCallApi('addUser', { nama, noHp, wilayahId, aktif, loginAccountId }),
  updateUser: (id, nama, noHp, wilayahId, aktif, loginAccountId) =>
    cachedCallApi('updateUser', { id, nama, noHp, wilayahId, aktif, loginAccountId }),
  deleteUser: (id) => cachedCallApi('deleteUser', { id }),

  addLoginAccount: (nama, username, password, jabatanId, aktif) =>
    cachedCallApi('addLoginAccount', {
      nama,
      username,
      password,
      jabatanId,
      aktif,
    }),
  updateLoginAccount: (id, nama, username, password, jabatanId, aktif) =>
    cachedCallApi('updateLoginAccount', {
      id,
      nama,
      username,
      password,
      jabatanId,
      aktif,
    }),
  deleteLoginAccount: (id) => cachedCallApi('deleteLoginAccount', { id }),

  addJabatan: (nama) => cachedCallApi('addJabatan', { nama }),
  updateJabatan: (id, nama) => cachedCallApi('updateJabatan', { id, nama }),
  deleteJabatan: (id) => cachedCallApi('deleteJabatan', { id }),

  addRS: (nama, iprs, grup, wilayahId, aktif, kontakIt = []) =>
    cachedCallApi('addRS', { nama, iprs, grup, wilayahId, aktif, kontakIt }),
  updateRS: (id, nama, iprs, grup, wilayahId, aktif, kontakIt = []) =>
    cachedCallApi('updateRS', { id, nama, iprs, grup, wilayahId, aktif, kontakIt }),
  deleteRS: (id) => cachedCallApi('deleteRS', { id }),
  importRS: (rows) => cachedCallApi('importRS', { rows }),
  activeRS: () => cachedCallApi('activeRS', {}, { ttlMs: TTL_REF }),

  addWilayah: (nama, aktif) => cachedCallApi('addWilayah', { nama, aktif }),
  updateWilayah: (id, nama, aktif) =>
    cachedCallApi('updateWilayah', { id, nama, aktif }),
  deleteWilayah: (id) => cachedCallApi('deleteWilayah', { id }),

  addShift: (nama, kode, jamMulai, jamSelesai, aktif) =>
    cachedCallApi('addShift', { nama, kode, jamMulai, jamSelesai, aktif }),
  updateShift: (id, nama, kode, jamMulai, jamSelesai, aktif) =>
    cachedCallApi('updateShift', { id, nama, kode, jamMulai, jamSelesai, aktif }),
  deleteShift: (id) => cachedCallApi('deleteShift', { id }),

  addBookmark: (nama, url, deskripsi) =>
    cachedCallApi('addBookmark', { nama, url, deskripsi }),
  updateBookmark: (id, nama, url, deskripsi) =>
    cachedCallApi('updateBookmark', { id, nama, url, deskripsi }),
  deleteBookmark: (id) => cachedCallApi('deleteBookmark', { id }),

  addPanduanPenanganan: (guide) => cachedCallApi('addPanduanPenanganan', guide),
  updatePanduanPenanganan: (guide) => cachedCallApi('updatePanduanPenanganan', guide),
  deletePanduanPenanganan: (id) => cachedCallApi('deletePanduanPenanganan', { id }),

  addKendalaRS: (kendala) => cachedCallApi('addKendalaRS', kendala),
  updateKendalaRS: (kendala) => cachedCallApi('updateKendalaRS', kendala),
  deleteKendalaRS: (id) => cachedCallApi('deleteKendalaRS', { id }),

  saveBatch: (batchId, tanggal, hasil, shiftId) =>
    cachedCallApi('saveBatch', {
      batchId,
      tanggal,
      hasil,
      ...(shiftId === undefined ? {} : { shiftId: Number(shiftId) }),
    }),
  existingDateV2: (tanggal, shiftId) =>
    cachedCallApi('existingDateV2', {
      tanggal,
      ...(shiftId === undefined ? {} : { shiftId: Number(shiftId) }),
    }, { skipCache: true }),
  saveBatchV2: (batchId, tanggal, hasil) =>
    cachedCallApi('saveBatchV2', { batchId, tanggal, hasil }),
  createScheduleShare: (version, tanggal, shiftId) =>
    cachedCallApi('createScheduleShare', { version, tanggal, shiftId: Number(shiftId) }),
  updateJagaUser: (id, userId) =>
    cachedCallApi('updateJagaUser', { id, userId }),
  swapJagaUsers: (firstId, secondId) =>
    cachedCallApi('swapJagaUsers', { firstId, secondId }),
  deleteBatch: (batchId) => cachedCallApi('deleteBatch', { batchId }),

  // ---------- On-demand / besar (tidak di-cache) ----------
  exportData: () => cachedCallApi('backupExport', {}, { skipCache: true }),
  importData: (data) => cachedCallApi('backupImport', { data }, { skipCache: true }),
  resetData: () => cachedCallApi('resetData', {}, { skipCache: true }),
}
