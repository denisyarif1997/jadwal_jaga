import { get, set, del, clear } from 'idb-keyval'

const PREFIX = 'jaga-cache:'

function namespacedKey(key) {
  return `${PREFIX}${key}`
}

/**
 * Ambil nilai dari cache. Mengembalikan null jika tidak ada atau sudah lewat TTL.
 */
export async function cacheGet(key) {
  const entry = await get(namespacedKey(key))
  if (!entry) return null
  const { value, expiry } = entry || {}
  if (expiry && Date.now() > expiry) {
    await del(namespacedKey(key))
    return null
  }
  return value
}

/**
 * Simpan nilai ke cache. ttlMs dalam milidetik; null = tanpa kadaluarsa.
 */
export async function cacheSet(key, value, ttlMs = null) {
  const entry = { value, expiry: ttlMs ? Date.now() + ttlMs : null }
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
