import { useState } from 'react'

export default function ConfirmDialog({ open, title, message, confirmText = 'Ya, lanjutkan', destructive = false, requireText, busy = false, onConfirm, onCancel }) {
  const [text, setText] = useState('')
  if (!open) return null
  const blocked = requireText && text !== requireText
  return (
    <div className="dialog-backdrop fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true">
      <div className="dialog-card w-full max-w-md p-5">
        <h2 className="text-lg font-bold">{title}</h2>
        <p className="mt-2 text-sm">{message}</p>
        {requireText && <input className="input mt-4" value={text} onChange={(event) => setText(event.target.value)} placeholder={`Ketik ${requireText}`} />}
        <div className="mt-5 flex justify-end gap-2">
          <button disabled={busy} className="btn-secondary" onClick={onCancel}>Batal</button>
          <button disabled={blocked || busy} className={destructive ? 'btn-danger' : 'btn-primary'} onClick={onConfirm}>{confirmText}</button>
        </div>
      </div>
    </div>
  )
}
