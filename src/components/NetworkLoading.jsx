import { useSyncExternalStore } from 'react'
import { getPendingRequests, subscribeLoading } from '../db/database'

export default function NetworkLoading() {
  const pending = useSyncExternalStore(subscribeLoading, getPendingRequests, () => 0)
  if (!pending) return null

  return (
    <>
      <div className="network-bar-track" aria-hidden="true">
        <div className="network-bar-fill" />
      </div>
      <div className="network-pill" role="status" aria-live="polite">
        <span
          className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-green-soft border-t-green-primary"
          aria-hidden="true"
        />
        <span>Memuat...</span>
      </div>
    </>
  )
}
