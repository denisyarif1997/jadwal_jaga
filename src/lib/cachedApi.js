import { callApi } from '../db/database'
import { cacheGetEntry, cacheSet, cacheDel, cacheDelMany, cacheDelPrefix } from './cache'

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
  'historyV2',
  'activityLogs',
  'activeScheduleShares',
  'existingDateV2',
  'backupExport',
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

let offlineMode = false

function buildCacheKey(action, payload) {
  return `${action}:${JSON.stringify(payload || {})}`
}

function ttlFor(action) {
  if (
    action === 'historyWindow' ||
    action === 'history' ||
    action === 'existingDate' ||
    action === 'activityLogs' ||
    action === 'kendalaRS' ||
    action === 'historyV2'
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

function isConnectionFailure(error) {
  return !Number.isInteger(error?.status) || error.status >= 500
}

export function setOfflineMode(value) {
  offlineMode = Boolean(value)
}

/**
 * Pemanggil API dengan cache sisi klien (IndexedDB).
 *
 * - Aksi baca: kembalikan cache jika masih segar; jika tidak, ambil dari API,
 *   simpan ke cache, lalu kembalikan. Jika API gagal, gunakan cache lama.
 * - Saat offline: gunakan cache baca yang tersedia dan tolak semua aksi tulis.
 * - Aksi tulis online: jalankan API, lalu invalidasi cache terkait.
 *
 * Opsi:
 *   skipCache  - lewati cache dan paksa panggil API (untuk data penting)
 *   forceRefresh - sama dengan skipCache untuk aksi baca
 */
export async function cachedCallApi(action, payload = {}, options = {}) {
  const { skipCache = false, forceRefresh = false } = options
  const isRead = READ_ACTIONS.has(action)

  if (!isRead && offlineMode) {
    throw new Error('Mode baca saja aktif karena database Turso tidak dapat diakses.')
  }

  // Auth dan aksi on-demand tidak di-cache
  if (SKIP_CACHE_ACTIONS.has(action) || skipCache || forceRefresh) {
    let result
    try {
      result = await callApi(action, payload)
    } catch (error) {
      if (isRead || isConnectionFailure(error)) {
        setOfflineMode(true)
        notifyCacheState('jaga-cache-fallback')
      }
      throw error
    }

    if (isRead) {
      setOfflineMode(false)
      notifyCacheState('jaga-cache-refresh')
    }
    const keys = WRITE_INVALIDATE[action]
    if (keys && keys.length) await cacheDelMany(keys)
    if (action === 'backupImport' || action === 'resetData') {
      await cacheDelPrefix('historyV2:')
    }
    return result
  }

  const key = buildCacheKey(action, payload)
  const cachedEntry = isRead ? await cacheGetEntry(key) : null

  if (cachedEntry && !cachedEntry.expired) {
    return cachedEntry.value
  }

  let result
  try {
    result = await callApi(action, payload)
  } catch (error) {
    if (isRead) {
      setOfflineMode(true)
      notifyCacheState('jaga-cache-fallback', { updatedAt: cachedEntry?.updatedAt })
      if (cachedEntry) return cachedEntry.value
    } else if (isConnectionFailure(error)) {
      setOfflineMode(true)
      notifyCacheState('jaga-cache-fallback')
    }
    throw error
  }

  // Simpan hasil baca ke cache
  if (isRead) {
    setOfflineMode(false)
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
    if (action === 'saveBatchV2' && payload?.tanggal) {
      const month = String(payload.tanggal).slice(0, 7)
      await cacheDel(buildCacheKey('historyV2', { filters: { month } }))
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
