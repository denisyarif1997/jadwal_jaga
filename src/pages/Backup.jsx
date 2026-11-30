import { useRef, useState } from 'react'
import { exportBytes, importBytes, resetDb } from '../db/database'
import { useDb } from '../context/DbContext'
import ConfirmDialog from '../components/ConfirmDialog'

export default function Backup() {
  const { refresh } = useDb()
  const inputRef = useRef(null)
  const [confirmImport,setConfirmImport] = useState(false)
  const [confirmReset,setConfirmReset] = useState(false)
  const [pendingBytes,setPendingBytes] = useState(null)
  const [toast,setToast] = useState('')

  const notify = (message) => { setToast(message); setTimeout(() => setToast(''), 2600) }
  const exportDb = () => {
    const bytes = exportBytes()
    const url = URL.createObjectURL(new Blob([bytes], { type:'application/vnd.sqlite3' }))
    const date = new Date().toISOString().slice(0,10).replaceAll('-','')
    const link = document.createElement('a')
    link.href = url; link.download = `pic-jaga-${date}.sqlite`; link.click()
    URL.revokeObjectURL(url)
    notify('Database berhasil diekspor')
  }
  const chooseFile = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      setPendingBytes(new Uint8Array(await file.arrayBuffer()))
      setConfirmImport(true)
    } catch { notify('File tidak dapat dibaca') }
    event.target.value = ''
  }
  const executeImport = async () => {
    try {
      await importBytes(pendingBytes)
      setConfirmImport(false); setPendingBytes(null); refresh(); notify('Database berhasil diimpor')
    } catch (error) { setConfirmImport(false); notify(error.message) }
  }
  const executeReset = async () => {
    await resetDb()
    setConfirmReset(false); refresh(); notify('Data telah dikembalikan ke seed')
  }
  return (
    <div>
      <h1 className="page-title">Backup & Pemulihan</h1>
      <div className="info-callout mt-5 rounded-2xl p-4 text-sm"><strong>Batasan penyimpanan:</strong> Data tersimpan hanya di browser/perangkat ini. Untuk berbagi data antar anggota tim, gunakan fitur Export / Import file <code>.sqlite</code>.</div>
      <div className="mt-5 grid gap-4 md:grid-cols-3">
        <section className="card"><div className="text-3xl">⬇️</div><h2 className="mt-3 font-bold">Export Database</h2><p className="mt-1 text-sm text-slate-500">Unduh seluruh data sebagai file SQLite.</p><button className="btn-primary mt-4 w-full" onClick={exportDb}>Export .sqlite</button></section>
        <section className="card"><div className="text-3xl">⬆️</div><h2 className="mt-3 font-bold">Import Database</h2><p className="mt-1 text-sm text-slate-500">Pulihkan data dari file PIC Jaga.</p><input ref={inputRef} type="file" accept=".sqlite,application/vnd.sqlite3" className="hidden" onChange={chooseFile}/><button className="btn-secondary mt-4 w-full" onClick={() => inputRef.current?.click()}>Pilih File</button></section>
        <section className="card"><div className="text-3xl">⚠️</div><h2 className="mt-3 font-bold text-red-700">Reset Data</h2><p className="mt-1 text-sm text-body">Hapus seluruh data dan kembalikan data contoh.</p><button className="btn-danger mt-4 w-full" onClick={() => setConfirmReset(true)}>Reset ke Seed</button></section>
      </div>
      {toast && <div className="toast">{toast}</div>}
      <ConfirmDialog open={confirmImport} title="Timpa database saat ini?" message="Database browser saat ini akan diganti sepenuhnya oleh file yang dipilih." destructive confirmText="Import" onConfirm={executeImport} onCancel={() => { setConfirmImport(false); setPendingBytes(null) }}/>
      <ConfirmDialog open={confirmReset} title="Reset seluruh data?" message="Semua user, rumah sakit, dan riwayat akan dihapus, lalu diganti data seed." destructive requireText="RESET" confirmText="Reset" onConfirm={executeReset} onCancel={() => setConfirmReset(false)}/>
    </div>
  )
}
