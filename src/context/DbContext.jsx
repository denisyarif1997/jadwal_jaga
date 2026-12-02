import { createContext, useContext, useEffect, useState } from 'react'
import { getSession, login as loginRequest, logout as logoutRequest } from '../db/database'
import NetworkLoading from '../components/NetworkLoading'

const DbContext = createContext(null)

export function DbProvider({ children }) {
  const [ready, setReady] = useState(false)
  const [authenticated, setAuthenticated] = useState(false)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const refresh = () => setRevision((value) => value + 1)

  useEffect(() => {
    getSession()
      .then(({ authenticated: hasSession }) => setAuthenticated(hasSession))
      .catch((cause) => setError(cause.message))
      .finally(() => setReady(true))
  }, [])

  useEffect(() => {
    const expireSession = () => setAuthenticated(false)
    window.addEventListener('auth-expired', expireSession)
    return () => window.removeEventListener('auth-expired', expireSession)
  }, [])

  const login = async (username, password) => {
    await loginRequest(username, password)
    setError('')
    setAuthenticated(true)
  }
  const logout = async () => {
    await logoutRequest()
    setAuthenticated(false)
  }

  if (!ready) return <LoadingScreen />
  if (error) {
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center">
        <div>
          <h1 className="text-xl font-bold text-red-700">Tidak dapat terhubung</h1>
          <p className="mt-2">{error}</p>
          <button className="btn-primary mt-4" onClick={() => window.location.reload()}>Coba lagi</button>
        </div>
      </div>
    )
  }

  return (
    <DbContext.Provider value={{ refresh, revision, login, logout }}>
      <NetworkLoading />
      {authenticated ? children : <LoginForm onLogin={login} />}
    </DbContext.Provider>
  )
}

function LoadingScreen() {
  return (
    <div className="grid min-h-screen place-items-center">
      <div className="text-center">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-green-soft border-t-green-primary" />
        <p className="mt-3 text-sm text-body">Menghubungkan ke database...</p>
      </div>
    </div>
  )
}

function LoginForm({ onLogin }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await onLogin(username, password)
    } catch (cause) {
      setError(cause.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 p-4">
      <form className="card w-full max-w-sm" onSubmit={submit}>
        <img src="/favicon.svg" alt="" className="brand-logo" />
        <h1 className="mt-4 text-xl font-bold">Login deni-workspace</h1>
        <p className="mt-1 text-sm text-body">Masuk untuk mengakses database Turso.</p>
        <label className="mt-5 block">
          <span className="label">Email</span>
          <input className="input" autoComplete="username" inputMode="email" placeholder="nama@email.com" required value={username} onChange={(event) => setUsername(event.target.value)} />
        </label>
        <label className="mt-3 block">
          <span className="label">Password</span>
          <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
        </label>
        {error && <p className="mt-3 text-sm text-red-600" role="alert">{error}</p>}
        <button className="btn-primary mt-5 w-full" disabled={submitting}>
          {submitting ? 'Memeriksa...' : 'Masuk'}
        </button>
      </form>
    </main>
  )
}

export function useDb() {
  return useContext(DbContext)
}
