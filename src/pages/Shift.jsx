import { useEffect, useState } from 'react'
import { repo } from '../db/repo'
import { useDb } from '../context/DbContext'
import ConfirmDialog from '../components/ConfirmDialog'
import Pagination from '../components/Pagination'
import { usePagination } from '../hooks/usePagination'

const emptyForm = { id: null, nama: '', kode: '', jam_mulai: '', jam_selesai: '', aktif: 1 }

export default function Shift() {
  const { refresh } = useDb()
  const [rows, setRows] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [deleteId, setDeleteId] = useState(null)
  const pagination = usePagination(rows)

  const notify = (message) => {
    setToast(message)
    setTimeout(() => setToast(''), 2600)
  }
  const load = async () => {
    try {
      setRows(await repo.shiftAll())
    } catch (cause) {
      setError(cause.message)
    }
  }
  useEffect(() => { load().catch((cause) => setError(cause.message)) }, [])

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (!form.nama.trim() || !form.kode.trim()) return setError('Nama dan kode shift wajib diisi')
    try {
      if (form.id) {
        await repo.updateShift(
          form.id,
          form.nama.trim(),
          form.kode.trim().toUpperCase(),
          form.jam_mulai,
          form.jam_selesai,
          Number(form.aktif),
        )
      } else {
        await repo.addShift(
          form.nama.trim(),
          form.kode.trim().toUpperCase(),
          form.jam_mulai,
          form.jam_selesai,
          Number(form.aktif),
        )
      }
      setForm(emptyForm)
      await load()
      refresh()
      notify(form.id ? 'Shift diperbarui' : 'Shift ditambahkan')
    } catch (cause) {
      setError(cause.message.includes('UNIQUE') ? 'Nama atau kode shift sudah digunakan' : cause.message)
    }
  }

  const deleteShift = async () => {
    try {
      await repo.deleteShift(deleteId)
      setDeleteId(null)
      await load()
      refresh()
      notify('Shift dihapus')
    } catch (cause) {
      setError(cause.message)
    }
  }

  return (
    <div>
      <h1 className="page-title">Master Shift</h1>
      <form className="card mt-5 grid gap-3 md:grid-cols-5" onSubmit={submit}>
        <label><span className="label">Nama Shift</span><input className="input" value={form.nama} onChange={(event) => setForm({ ...form, nama: event.target.value })} placeholder="Contoh: Office"/></label>
        <label><span className="label">Kode</span><input className="input uppercase" value={form.kode} onChange={(event) => setForm({ ...form, kode: event.target.value })} placeholder="OFFICE"/></label>
        <label><span className="label">Jam Mulai</span><input className="input" type="time" value={form.jam_mulai} onChange={(event) => setForm({ ...form, jam_mulai: event.target.value })}/></label>
        <label><span className="label">Jam Selesai</span><input className="input" type="time" value={form.jam_selesai} onChange={(event) => setForm({ ...form, jam_selesai: event.target.value })}/></label>
        <label><span className="label">Status</span><select className="input" value={form.aktif} onChange={(event) => setForm({ ...form, aktif: Number(event.target.value) })}><option value="1">Aktif</option><option value="0">Nonaktif</option></select></label>
        <div className="flex items-end gap-2 md:col-span-5">
          <button className="btn-primary flex-1" type="submit">{form.id ? 'Simpan' : 'Tambah'}</button>
          {form.id && <button type="button" className="btn-secondary" onClick={() => setForm(emptyForm)}>Batal</button>}
        </div>
        {error && <p className="text-sm text-red-600 md:col-span-5">{error}</p>}
      </form>

      <div className="mt-5 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="table">
          <thead><tr><th>No</th><th>Nama</th><th>Kode</th><th>Jam</th><th>Status</th><th>Aksi</th></tr></thead>
          <tbody>
            {pagination.rows.map((row, index) => (
              <tr key={row.id}>
                <td className="row-number">{pagination.startIndex + index + 1}</td>
                <td className="font-medium">{row.nama}</td>
                <td>{row.kode}</td>
                <td>{row.jam_mulai || row.jam_selesai ? `${row.jam_mulai || '-'} - ${row.jam_selesai || '-'}` : '-'}</td>
                <td><span className={`badge-neutral rounded-full px-2 py-1 text-xs ${row.aktif ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>{row.aktif ? 'Aktif' : 'Nonaktif'}</span></td>
                <td className="text-right"><button className="btn-link" onClick={() => setForm({ ...row })}>Edit</button><button className="btn-link text-red-600" onClick={() => setDeleteId(row.id)}>Hapus</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pagination pagination={pagination}/>
        {!rows.length && <div className="empty-state">Belum ada shift.</div>}
      </div>
      {toast && <div className="toast">{toast}</div>}
      <ConfirmDialog open={!!deleteId} title="Hapus shift?" message="Penugasan lama yang memakai shift ini akan tetap tersimpan tanpa shift." destructive confirmText="Hapus" onConfirm={deleteShift} onCancel={() => setDeleteId(null)} />
    </div>
  )
}
