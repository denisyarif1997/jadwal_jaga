import { useRef, useState } from 'react'
import { repo } from '../db/repo'
import { readLegacyLocalData, readLegacySqliteFile } from '../db/legacyMigration'
import { useDb } from '../context/DbContext'
import ConfirmDialog from '../components/ConfirmDialog'

export default function Backup() {
  const { refresh } = useDb()
  const inputRef = useRef(null)
  const [confirmImport, setConfirmImport] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [pendingData, setPendingData] = useState(null)
  const [pendingSource, setPendingSource] = useState('')
  const [toast, setToast] = useState('')

  const notify = (message) => { setToast(message); setTimeout(() => setToast(''), 2600) }
  const exportDb = async () => {
    try {
      const data = await repo.exportData()
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      const date = new Date().toISOString().slice(0, 10).replaceAll('-', '')
      const link = document.createElement('a')
      link.href = url
      link.download = `deni-workspace-${date}.json`
      link.click()
      URL.revokeObjectURL(url)
      notify('Backup Turso berhasil diunduh')
    } catch (error) {
      notify(error.message)
    }
  }

  const prepareImport = (data, source) => {
    setPendingData(data)
    setPendingSource(source)
    setConfirmImport(true)
  }

  const chooseFile = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const data = file.name.toLowerCase().endsWith('.sqlite')
        ? await readLegacySqliteFile(new Uint8Array(await file.arrayBuffer()))
        : JSON.parse(await file.text())
      prepareImport(data, file.name)
    } catch (error) {
      notify(error.message || 'File backup tidak dapat dibaca')
    } finally {
      event.target.value = ''
    }
  }

  const prepareLocalImport = async () => {
    try {
      prepareImport(await readLegacyLocalData(), 'database lama di browser ini')
    } catch (error) {
      notify(error.message)
    }
  }

  const executeImport = async () => {
    try {
      await repo.importData(pendingData)
      setConfirmImport(false)
      setPendingData(null)
      setPendingSource('')
      refresh()
      notify('Database Turso berhasil dipulihkan')
    } catch (error) {
      setConfirmImport(false)
      notify(error.message)
    }
  }

  const executeReset = async () => {
    try {
      await repo.resetData()
      setConfirmReset(false)
      refresh()
      notify('Data Turso dikembalikan ke seed')
    } catch (error) {
      notify(error.message)
    }
  }

  return (
    <div>
      <h1 className="page-title">Backup & Pemulihan</h1>
      <div className="info-callout mt-5 rounded-2xl p-4 text-sm">
        Data aplikasi tersimpan bersama di database Turso. Simpan backup JSON secara berkala.
        Database lokal dari versi lama dapat dipindahkan ke Turso dari browser atau file SQLite.
      </div>
      <div className="mt-5 grid gap-4 md:grid-cols-3">
        <section className="card">
          <div className="text-3xl">⬇️</div>
          <h2 className="mt-3 font-bold">Export Database</h2>
          <p className="mt-1 text-sm text-slate-500">Unduh seluruh data Turso sebagai file JSON.</p>
          <button className="btn-primary mt-4 w-full" onClick={exportDb}>Export JSON</button>
        </section>
        <section className="card">
          <div className="text-3xl">⬆️</div>
          <h2 className="mt-3 font-bold">Import / Migrasi</h2>
          <p className="mt-1 text-sm text-slate-500">Pemulihan backup atau pemindahan dari database lokal lama.</p>
          <input ref={inputRef} type="file" accept=".json,.sqlite,application/json,application/vnd.sqlite3" className="hidden" onChange={chooseFile} />
          <button className="btn-secondary mt-4 w-full" onClick={() => inputRef.current?.click()}>Pilih File Backup</button>
          <button className="btn-secondary mt-2 w-full" onClick={prepareLocalImport}>Pindahkan data lokal browser</button>
        </section>
        <section className="card">
          <div className="text-3xl">⚠️</div>
          <h2 className="mt-3 font-bold text-red-700">Reset Data Turso</h2>
          <p className="mt-1 text-sm text-body">Reset data operasional dan kembalikan data contoh. Akun login dan master jabatan tetap dipertahankan.</p>
          <button className="btn-danger mt-4 w-full" onClick={() => setConfirmReset(true)}>Reset ke Seed</button>
        </section>
      </div>
      {toast && <div className="toast">{toast}</div>}
      <ConfirmDialog
        open={confirmImport}
        title="Timpa database Turso?"
        message={`Seluruh data yang ada di Turso akan diganti dengan ${pendingSource}. Pastikan Anda sudah mengunduh backup jika diperlukan.`}
        destructive
        confirmText="Import"
        onConfirm={executeImport}
        onCancel={() => { setConfirmImport(false); setPendingData(null); setPendingSource('') }}
      />
      <ConfirmDialog
        open={confirmReset}
        title="Reset seluruh data?"
        message="User Support, rumah sakit, wilayah, dan riwayat Turso akan diganti dengan data contoh. Akun login dan master jabatan tetap dipertahankan."
        destructive
        requireText="RESET"
        confirmText="Reset"
        onConfirm={executeReset}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  )
}
