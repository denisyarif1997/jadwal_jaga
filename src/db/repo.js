import { callApi } from './database'

export const repo = {
  users: () => callApi('users'),
  addUser: (nama, noHp, role, wilayahId, aktif) =>
    callApi('addUser', { nama, noHp, role, wilayahId, aktif }),
  updateUser: (id, nama, noHp, role, wilayahId, aktif) =>
    callApi('updateUser', { id, nama, noHp, role, wilayahId, aktif }),
  deleteUser: (id) => callApi('deleteUser', { id }),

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
  activeSupport: () => callApi('activeSupport'),

  historyWindow: (days) => callApi('historyWindow', { days }),
  existingDate: (tanggal) => callApi('existingDate', { tanggal }),
  saveBatch: (batchId, tanggal, hasil) => callApi('saveBatch', { batchId, tanggal, hasil }),
  deleteBatch: (batchId) => callApi('deleteBatch', { batchId }),
  history: (filters) => callApi('history', { filters }),

  exportData: () => callApi('backupExport'),
  importData: (data) => callApi('backupImport', { data }),
  resetData: () => callApi('resetData'),
}
