import { get, set, del, clear } from 'idb-keyval'

const PREFIX = 'jaga-cache:'

function namespacedKey(key) {
  return `${PREFIX}${key}`
}

export async function cacheGetEntry(key) {
  const entry = await get(namespacedKey(key))
  if (!entry) return null
  const { value, expiry } = entry || {}
  return {
    value,
    updatedAt: entry.updatedAt || null,
    expired: Boolean(expiry && Date.now() > expiry),
  }
}

/**
 * Ambil nilai dari cache. Mengembalikan null jika tidak ada atau sudah lewat TTL.
 */
export async function cacheGet(key) {
  const entry = await cacheGetEntry(key)
  if (!entry) return null
  if (entry.expired) {
    await del(namespacedKey(key))
    return null
  }
  return entry.value
}

/**
 * Simpan nilai ke cache. ttlMs dalam milidetik; null = tanpa kadaluarsa.
 */
export async function cacheSet(key, value, ttlMs = null) {
  const entry = {
    value,
    expiry: ttlMs ? Date.now() + ttlMs : null,
    updatedAt: Date.now(),
  }
  await set(namespacedKey(key), entry)
}

/**
 * Hapus satu kunci cache.
 */
export async function cacheDel(key) {
  await del(namespacedKey(key))
}

/**
 * Hapus banyak kunci cache sekaligus.
 */
export async function cacheDelMany(keys) {
  await Promise.all(keys.map((key) => del(namespacedKey(key))))
}

/**
 * Hapus semua cache aplikasi (gunakan saat logout/reset data).
 */
export async function cacheClear() {
  await clear()
}
