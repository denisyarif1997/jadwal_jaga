import { createContext, useContext, useEffect, useState } from 'react'
import { initDb } from '../db/database'

const DbContext = createContext(null)

export function DbProvider({ children }) {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const refresh = () => setRevision((value) => value + 1)

  useEffect(() => {
    initDb().then(() => setReady(true)).catch((cause) => setError(cause.message))
  }, [])

  if (error) return <div className="min-h-screen grid place-items-center p-6 text-center"><div><h1 className="text-xl font-bold text-red-700">Database gagal dimuat</h1><p className="mt-2">{error}</p></div></div>
  if (!ready) return <div className="min-h-screen grid place-items-center"><div className="text-center"><div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-green-soft border-t-green-primary"/><p className="mt-3 text-sm text-body">Memuat database...</p></div></div>
  return <DbContext.Provider value={{ refresh, revision }}>{children}</DbContext.Provider>
}

export function useDb() {
  return useContext(DbContext)
}
