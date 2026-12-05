import { afterEach, describe, expect, it, vi } from 'vitest'
import { callApi, getPendingRequests, getSession, subscribeLoading } from './database'

describe('request loading tracking', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('tracks pending GET and POST requests and clears on completion or failure', async () => {
    let resolveFetch
    const fetchMock = vi.fn(() => new Promise((resolve) => {
      resolveFetch = resolve
    }))
    vi.stubGlobal('fetch', fetchMock)

    const counts = []
    const unsubscribe = subscribeLoading((count) => counts.push(count))

    expect(getPendingRequests()).toBe(0)
    const getPromise = getSession()
    expect(getPendingRequests()).toBe(1)

    resolveFetch({
      ok: true,
      json: async () => ({ authenticated: true }),
    })
    await expect(getPromise).resolves.toEqual({ authenticated: true })
    expect(getPendingRequests()).toBe(0)

    const postPromise = callApi('bookmarks')
    expect(getPendingRequests()).toBe(1)

    resolveFetch({
      ok: false,
      status: 500,
      json: async () => ({ error: 'Server error' }),
    })
    await expect(postPromise).rejects.toMatchObject({
      message: 'Server error',
      status: 500,
    })
    expect(getPendingRequests()).toBe(0)
    expect(counts).toEqual([1, 0, 1, 0])

    unsubscribe()
  })
})
