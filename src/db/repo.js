import { callApi } from './database'

export const repo = {
  users: () => callApi('users'),
  addUser: (nama, noHp, role, wilayahId, aktif) =>
    callApi('addUser', { nama, noHp, role, wilayahId, aktif }),
  updateUser: (id, nama, noHp, role, wilayahId, aktif) =>
    callApi('updateUser', { id, nama, noHp, role, wilayahId, aktif }),
  deleteUser: (id) => callApi('deleteUser', { id }),

  loginAccounts: () => callApi('loginAccounts'),
  addLoginAccount: (nama, username, password, jabatanId, aktif) =>
    callApi('addLoginAccount', { nama, username, password, jabatanId, aktif }),
  updateLoginAccount: (id, nama, username, password, jabatanId, aktif) =>
    callApi('updateLoginAccount', { id, nama, username, password, jabatanId, aktif }),
  deleteLoginAccount: (id) => callApi('deleteLoginAccount', { id }),

  jabatan: () => callApi('jabatan'),
  addJabatan: (nama) => callApi('addJabatan', { nama }),
  updateJabatan: (id, nama) => callApi('updateJabatan', { id, nama }),
  deleteJabatan: (id) => callApi('deleteJabatan', { id }),

  rumahSakit: () => callApi('rumahSakit'),
  addRS: (nama, iprs, grup, wilayahId, aktif) =>
    callApi('addRS', { nama, iprs, grup, wilayahId, aktif }),
  updateRS: (id, nama, iprs, grup, wilayahId, aktif) =>
    callApi('updateRS', { id, nama, iprs, grup, wilayahId, aktif }),
  deleteRS: (id) => callApi('deleteRS', { id }),
  importRS: (rows) => callApi('importRS', { rows }),
  activeRS: () => callApi('activeRS'),

  wilayah: () => callApi('wilayah'),
  wilayahAll: () => callApi('wilayahAll'),
  addWilayah: (nama, aktif) => callApi('addWilayah', { nama, aktif }),
  updateWilayah: (id, nama, aktif) => callApi('updateWilayah', { id, nama, aktif }),
  deleteWilayah: (id) => callApi('deleteWilayah', { id }),

  bookmarks: () => callApi('bookmarks'),
  addBookmark: (nama, url, deskripsi) =>
    callApi('addBookmark', { nama, url, deskripsi }),
  updateBookmark: (id, nama, url, deskripsi) =>
    callApi('updateBookmark', { id, nama, url, deskripsi }),
  deleteBookmark: (id) => callApi('deleteBookmark', { id }),

  activeSupport: () => callApi('activeSupport'),

  historyWindow: (days) => callApi('historyWindow', { days }),
  existingDate: (tanggal) => callApi('existingDate', { tanggal }),
  saveBatch: (batchId, tanggal, hasil) => callApi('saveBatch', { batchId, tanggal, hasil }),
  updateJagaUser: (id, userId) => callApi('updateJagaUser', { id, userId }),
  swapJagaUsers: (firstId, secondId) => callApi('swapJagaUsers', { firstId, secondId }),
  deleteBatch: (batchId) => callApi('deleteBatch', { batchId }),
  history: (filters) => callApi('history', { filters }),
  activityLogs: (filters = {}) => callApi('activityLogs', { filters }),

  exportData: () => callApi('backupExport'),
  importData: (data) => callApi('backupImport', { data }),
  resetData: () => callApi('resetData'),
}
