import { callApi } from '../db/database'
import { cacheGetEntry, cacheSet, cacheDel, cacheDelMany } from './cache'

// TTL (milidetik)
const TTL_REF = 5 * 60 * 1000 // data referensi: 5 menit
const TTL_DYNAMIC = 2 * 60 * 1000 // data berubah sering: 2 menit

// Aksi hanya-baca yang aman untuk di-cache
const READ_ACTIONS = new Set([
  'users',
  'loginAccounts',
  'jabatan',
  'rumahSakit',
  'activeRS',
  'wilayah',
  'wilayahAll',
  'shift',
  'shiftAll',
  'bookmarks',
  'kendalaRS',
  'activeSupport',
  'historyWindow',
  'existingDate',
  'history',
  'activityLogs',
])

// Aksi yang tidak boleh di-cache sama sekali (auth / besar / on-demand)
const SKIP_CACHE_ACTIONS = new Set([
  'session',
  'login',
  'logout',
  'backupExport',
  'backupImport',
  'resetData',
])

// Kunci cache yang di-invalidasi untuk setiap aksi tulis.
// Kunci dihasilkan dengan format yang sama seperti buildCacheKey(action, {}).
const WRITE_INVALIDATE = {
  addUser: ['users:{}', 'activeSupport:{}'],
  updateUser: ['users:{}', 'activeSupport:{}'],
  deleteUser: ['users:{}', 'activeSupport:{}'],
  addLoginAccount: ['loginAccounts:{}'],
  updateLoginAccount: ['loginAccounts:{}', 'users:{}'],
  deleteLoginAccount: ['loginAccounts:{}', 'users:{}'],
  addJabatan: ['jabatan:{}'],
  updateJabatan: ['jabatan:{}'],
  deleteJabatan: ['jabatan:{}'],
  addRS: ['rumahSakit:{}', 'activeRS:{}', 'kendalaRS:{}'],
  updateRS: ['rumahSakit:{}', 'activeRS:{}', 'kendalaRS:{}'],
  deleteRS: ['rumahSakit:{}', 'activeRS:{}', 'kendalaRS:{}'],
  importRS: ['rumahSakit:{}', 'activeRS:{}', 'kendalaRS:{}'],
  addWilayah: ['wilayah:{}', 'wilayahAll:{}'],
  updateWilayah: ['wilayah:{}', 'wilayahAll:{}'],
  deleteWilayah: ['wilayah:{}', 'wilayahAll:{}'],
  addShift: ['shift:{}', 'shiftAll:{}'],
  updateShift: ['shift:{}', 'shiftAll:{}'],
  deleteShift: ['shift:{}', 'shiftAll:{}'],
  addBookmark: ['bookmarks:{}'],
  updateBookmark: ['bookmarks:{}'],
  deleteBookmark: ['bookmarks:{}'],
  addKendalaRS: ['kendalaRS:{}', 'activityLogs:{}'],
  updateKendalaRS: ['kendalaRS:{}', 'activityLogs:{}'],
  deleteKendalaRS: ['kendalaRS:{}', 'activityLogs:{}'],
  backupImport: ['kendalaRS:{}'],
  resetData: ['kendalaRS:{}'],
  saveBatch: [
    'history:{}',
    'activityLogs:{}',
    'historyWindow:{"days":7}',
    'historyWindow:{"days":30}',
  ],
  saveBatchV2: ['activityLogs:{}'],
  updateJagaUser: [
    'history:{}',
    'activityLogs:{}',
    'historyWindow:{"days":7}',
    'historyWindow:{"days":30}',
  ],
  swapJagaUsers: [
    'history:{}',
    'activityLogs:{}',
    'historyWindow:{"days":7}',
    'historyWindow:{"days":30}',
  ],
  deleteBatch: [
    'history:{}',
    'activityLogs:{}',
    'historyWindow:{"days":7}',
    'historyWindow:{"days":30}',
  ],
}

function buildCacheKey(action, payload) {
  return `${action}:${JSON.stringify(payload || {})}`
}

function ttlFor(action) {
  if (
    action === 'historyWindow' ||
    action === 'history' ||
    action === 'existingDate' ||
    action === 'activityLogs' ||
    action === 'kendalaRS'
  ) {
    return TTL_DYNAMIC
  }
  return TTL_REF
}

function notifyCacheState(type, detail = {}) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(type, { detail }))
  }
}

/**
 * Pemanggil API dengan cache sisi klien (IndexedDB).
 *
 * - Aksi baca: kembalikan cache jika masih segar; jika tidak, ambil dari API,
 *   simpan ke cache, lalu kembalikan. Jika API gagal, gunakan cache lama.
 * - Aksi tulis: jalankan API, lalu invalidasi cache terkait sehingga data
 *   berikutnya akan diambil segar dari server.
 *
 * Opsi:
 *   skipCache  - lewati cache dan paksa panggil API (untuk data penting)
 *   forceRefresh - sama dengan skipCache untuk aksi baca
 */
export async function cachedCallApi(action, payload = {}, options = {}) {
  const { skipCache = false, forceRefresh = false } = options

  // Auth dan aksi on-demand tidak di-cache
  if (SKIP_CACHE_ACTIONS.has(action) || skipCache || forceRefresh) {
    const result = await callApi(action, payload)
    const keys = WRITE_INVALIDATE[action]
    if (keys && keys.length) await cacheDelMany(keys)
    return result
  }

  const isRead = READ_ACTIONS.has(action)
  const key = buildCacheKey(action, payload)
  const cachedEntry = isRead ? await cacheGetEntry(key) : null

  if (cachedEntry && !cachedEntry.expired) {
    return cachedEntry.value
  }

  let result
  try {
    result = await callApi(action, payload)
  } catch (error) {
    if (isRead && cachedEntry) {
      notifyCacheState('jaga-cache-fallback', { updatedAt: cachedEntry.updatedAt })
      return cachedEntry.value
    }
    throw error
  }

  // Simpan hasil baca ke cache
  if (isRead) {
    await cacheSet(key, result, ttlFor(action))
    notifyCacheState('jaga-cache-refresh')
  }

  // Tulis: invalidasi cache terkait
  if (!isRead) {
    const keys = WRITE_INVALIDATE[action]
    if (keys && keys.length) {
      await cacheDelMany(keys)
    }
    // existingDate bergantung pada tanggal dan, bila ada, shift yang dipilih.
    if (action === 'saveBatch' && payload?.tanggal) {
      const keys = [buildCacheKey('existingDate', { tanggal: payload.tanggal })]
      if (payload.shiftId !== undefined) {
        keys.push(buildCacheKey('existingDate', {
          tanggal: payload.tanggal,
          shiftId: payload.shiftId,
        }))
      }
      await cacheDelMany(keys)
    }
  }

  return result
}

/**
 * Invalidasi sekelompok aksi baca (kunci dengan payload kosong {}).
 * Dipakai saat ingin memaksa segarnya data referensi di luar alur tulis biasa.
 */
export async function invalidateReadActions(actions) {
  await cacheDelMany(actions.map((action) => buildCacheKey(action, {})))
}

export { TTL_REF, TTL_DYNAMIC }
