import { afterEach, describe, expect, it, vi } from 'vitest'

const { callApi, cacheGetEntry, cacheSet, cacheDel, cacheDelMany } = vi.hoisted(() => ({
  callApi: vi.fn(),
  cacheGetEntry: vi.fn(),
  cacheSet: vi.fn(),
  cacheDel: vi.fn(),
  cacheDelMany: vi.fn(),
}))

vi.mock('../db/database', () => ({ callApi }))
vi.mock('./cache', () => ({ cacheGetEntry, cacheSet, cacheDel, cacheDelMany }))

import { cachedCallApi } from './cachedApi'

describe('cachedCallApi fallback', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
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
  })

  it('preserves the API error when no cached read data exists', async () => {
    const error = new Error('Turso quota exceeded')
    cacheGetEntry.mockResolvedValue(null)
    callApi.mockRejectedValue(error)

    await expect(cachedCallApi('users')).rejects.toBe(error)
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

    expect(cacheDelMany).toHaveBeenCalledWith(['kendalaRS:{}'])
  })
})
