import { afterEach, describe, expect, it, vi } from 'vitest'

const { callApi, cacheGetEntry, cacheSet, cacheDel, cacheDelMany, cacheDelPrefix } = vi.hoisted(() => ({
  callApi: vi.fn(),
  cacheGetEntry: vi.fn(),
  cacheSet: vi.fn(),
  cacheDel: vi.fn(),
  cacheDelMany: vi.fn(),
  cacheDelPrefix: vi.fn(),
}))

vi.mock('../db/database', () => ({ callApi }))
vi.mock('./cache', () => ({ cacheGetEntry, cacheSet, cacheDel, cacheDelMany, cacheDelPrefix }))

import { cachedCallApi, setOfflineMode } from './cachedApi'

describe('cachedCallApi fallback', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    setOfflineMode(false)
  })

  it('returns expired cached read data when the API fails', async () => {
    const cachedData = [{ id: 1, nama: 'Cached user' }]
    cacheGetEntry.mockResolvedValue({
      value: cachedData,
      updatedAt: 123,
      expired: true,
    })
    callApi.mockRejectedValue(new Error('Turso quota exceeded'))
    vi.stubGlobal('window', { dispatchEvent: vi.fn() })
    vi.stubGlobal('CustomEvent', class {
      constructor(type, options) {
        this.type = type
        this.detail = options.detail
      }
    })

    await expect(cachedCallApi('users')).resolves.toEqual(cachedData)
    expect(cacheGetEntry).toHaveBeenCalledWith('users:{}')
    expect(cacheSet).not.toHaveBeenCalled()
    expect(window.dispatchEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'jaga-cache-fallback',
        detail: { updatedAt: 123 },
      }),
    )
    await expect(cachedCallApi('addUser', { nama: 'Offline write' }))
      .rejects.toThrow('Mode baca saja')
    expect(callApi).toHaveBeenCalledTimes(1)
  })

  it('falls back to cached monthly V2 report data when offline', async () => {
    const cachedData = [{ dispatcher_nama: 'Dina', resolver_nama: 'Raka' }]
    cacheGetEntry.mockResolvedValue({
      value: cachedData,
      updatedAt: 456,
      expired: true,
    })
    callApi.mockRejectedValue(new Error('Turso unavailable'))
    vi.stubGlobal('window', { dispatchEvent: vi.fn() })
    vi.stubGlobal('CustomEvent', class {
      constructor(type, options) {
        this.type = type
        this.detail = options.detail
      }
    })

    await expect(cachedCallApi('historyV2', { filters: { month: '2026-12' } }))
      .resolves.toEqual(cachedData)

    expect(cacheGetEntry).toHaveBeenCalledWith('historyV2:{"filters":{"month":"2026-12"}}')
  })

  it('preserves the API error when no cached read data exists', async () => {
    const error = new Error('Turso quota exceeded')
    cacheGetEntry.mockResolvedValue(null)
    callApi.mockRejectedValue(error)

    await expect(cachedCallApi('users')).rejects.toBe(error)
  })

  it('switches to read-only mode after a write encounters a connection failure', async () => {
    cacheGetEntry.mockResolvedValue(null)
    callApi.mockRejectedValue(new TypeError('Failed to fetch'))

    await expect(cachedCallApi('addUser', { nama: 'Offline write' }))
      .rejects.toThrow('Failed to fetch')
    await expect(cachedCallApi('addUser', { nama: 'Another write' }))
      .rejects.toThrow('Mode baca saja')
    expect(callApi).toHaveBeenCalledTimes(1)
  })

  it('does not switch to read-only mode for a client-side write error', async () => {
    const error = Object.assign(new Error('Invalid input'), { status: 400 })
    callApi.mockRejectedValueOnce(error).mockResolvedValueOnce({ saved: true })

    await expect(cachedCallApi('addUser', { nama: '' })).rejects.toBe(error)
    await expect(cachedCallApi('addUser', { nama: 'Valid user' })).resolves.toEqual({ saved: true })
    expect(callApi).toHaveBeenCalledTimes(2)
  })

  it('does not use cached data when a write fails', async () => {
    const error = new Error('Turso quota exceeded')
    cacheGetEntry.mockResolvedValue(null)
    callApi.mockRejectedValue(error)

    await expect(cachedCallApi('addUser', { nama: 'User' })).rejects.toBe(error)
    expect(cacheGetEntry).not.toHaveBeenCalled()
  })

  it('does not cache active share links containing bearer tokens', async () => {
    const links = [{ token: 'private-share-token' }]
    callApi.mockResolvedValue(links)

    await expect(cachedCallApi('activeScheduleShares', {}, { skipCache: true })).resolves.toBe(links)
    expect(cacheGetEntry).not.toHaveBeenCalled()
    expect(cacheSet).not.toHaveBeenCalled()
  })

  it('invalidates kendala notes after importing a backup', async () => {
    callApi.mockResolvedValue({ imported: true })

    await expect(cachedCallApi('backupImport', { data: {} }, { skipCache: true }))
      .resolves.toEqual({ imported: true })

    expect(cacheDelMany).toHaveBeenCalledWith(['kendalaRS:{}', 'panduanPenanganan:{}'])
    expect(cacheDelPrefix).toHaveBeenCalledWith('historyV2:')
  })

  it('invalidates the affected V2 report month after saving a schedule', async () => {
    callApi.mockResolvedValue({ saved: 1 })

    await expect(cachedCallApi('saveBatchV2', {
      batchId: 'batch-v2',
      tanggal: '2026-12-05',
      hasil: [],
    })).resolves.toEqual({ saved: 1 })

    expect(cacheDel).toHaveBeenCalledWith('historyV2:{"filters":{"month":"2026-12"}}')
  })
})
