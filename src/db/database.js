let pendingRequests = 0
const loadingListeners = new Set()

function notifyLoading() {
  loadingListeners.forEach((listener) => listener(pendingRequests))
}

export function subscribeLoading(listener) {
  loadingListeners.add(listener)
  return () => loadingListeners.delete(listener)
}

export function getPendingRequests() {
  return pendingRequests
}

async function request(action, payload, method = 'POST') {
  const query = new URLSearchParams({ action })
  if (method === 'GET') {
    Object.entries(payload).forEach(([key, value]) => query.set(key, String(value)))
  }
  const url = method === 'GET' ? `/api?${query}` : '/api'
  pendingRequests += 1
  notifyLoading()
  try {
    const response = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
      body: method === 'POST' ? JSON.stringify({ action, ...payload }) : undefined,
    })
    let result
    try {
      result = await response.json()
    } catch {
      throw new Error('Respons server tidak valid. Pastikan Netlify Function /api tersedia.')
    }
    if (!result || typeof result !== 'object') {
      throw new Error('Respons server tidak valid. Pastikan Netlify Function /api tersedia.')
    }

    if (!response.ok) {
      if (response.status === 401 && !['login', 'session'].includes(action)) {
        window.dispatchEvent(new Event('auth-expired'))
      }
      const error = new Error(result.error || `Permintaan gagal (${response.status})`)
      error.status = response.status
      throw error
    }
    if (['session', 'login', 'logout'].includes(action) && typeof result.authenticated !== 'boolean') {
      throw new Error('Respons autentikasi server tidak valid.')
    }
    if (!['session', 'login', 'logout'].includes(action) && !Object.hasOwn(result, 'result')) {
      throw new Error('Respons database server tidak valid.')
    }
    return Object.hasOwn(result, 'result') ? result.result : result
  } finally {
    pendingRequests = Math.max(0, pendingRequests - 1)
    notifyLoading()
  }
}

export const getSession = () => request('session', {}, 'GET')
export const login = (username, password) => request('login', { username, password })
export const logout = () => request('logout')
export const callApi = (action, payload = {}) => request(action, payload)
export const getSharedSchedule = (token) => request('sharedSchedule', { token }, 'GET')
