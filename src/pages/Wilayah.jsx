import { useEffect, useState } from 'react'
import { repo } from '../db/repo'
import { useDb } from '../context/DbContext'
import ConfirmDialog from '../components/ConfirmDialog'
import Pagination from '../components/Pagination'
import { usePagination } from '../hooks/usePagination'

export default function Wilayah() {
  const { refresh } = useDb()
  const [rows, setRows] = useState([])
  const [form, setForm] = useState({ id: null, nama: '', aktif: 1 })
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [deleteId, setDeleteId] = useState(null)
  const pagination = usePagination(rows)
  const notify = (message) => { setToast(message); setTimeout(() => setToast(''), 2600) }
  const load = async () => {
    try {
      setRows(await repo.wilayahAll())
    } catch (cause) {
      setError(cause.message)
    }
  }
  useEffect(() => { load().catch((cause) => setError(cause.message)) }, [])
  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (!form.nama.trim()) return setError('Nama wilayah wajib diisi')
    try {
      if (form.id) await repo.updateWilayah(form.id, form.nama.trim(), Number(form.aktif))
      else await repo.addWilayah(form.nama.trim(), Number(form.aktif))
      setForm({ id: null, nama: '', aktif: 1 })
      load(); refresh(); notify(form.id ? 'Wilayah diperbarui' : 'Wilayah ditambahkan')
    } catch (cause) { setError(cause.message.includes('UNIQUE') ? 'Nama wilayah sudah digunakan' : cause.message) }
  }

  const deleteWilayah = async () => {
    try {
      await repo.deleteWilayah(deleteId)
      setDeleteId(null)
      await load()
      refresh()
      notify('Wilayah dihapus')
    } catch (cause) {
      setError(cause.message)
    }
  }

  return (
    <div>
      <h1 className="page-title">Master Wilayah</h1>
      <form className="card mt-5 grid gap-3 md:grid-cols-4" onSubmit={submit}>
        <label><span className="label">Nama Wilayah</span><input className="input" value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })}/></label>
        <label><span className="label">Status</span><select className="input" value={form.aktif} onChange={(e) => setForm({ ...form, aktif: Number(e.target.value)})}><option value="1">Aktif</option><option value="0">Nonaktif</option></select></label>
        <div className="flex items-end gap-2"><button className="btn-primary flex-1" type="submit">{form.id ? 'Simpan' : 'Tambah'}</button>{form.id && <button type="button" className="btn-secondary" onClick={() => setForm({ id:null,nama:'',aktif:1 })}>Batal</button>}</div>
        {error && <p className="text-sm text-red-600 md:col-span-4">{error}</p>}
      </form>
      <div className="mt-5 overflow-x-auto rounded-2xl border border-slate-200 bg-white"><table className="table"><thead><tr><th>No</th><th>Nama</th><th>Status</th><th></th></tr></thead><tbody>{pagination.rows.map((row, index) => <tr key={row.id}><td className="row-number">{pagination.startIndex + index + 1}</td><td className="font-medium">{row.nama}</td><td><span className={`badge-neutral rounded-full px-2 py-1 text-xs ${row.aktif ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>{row.aktif ? 'Aktif' : 'Nonaktif'}</span></td><td className="text-right"><button className="btn-link" onClick={() => setForm({ ...row })}>Edit</button><button className="btn-link text-red-600" onClick={() => setDeleteId(row.id)}>Hapus</button></td></tr>)}</tbody></table><Pagination pagination={pagination} />{!rows.length && <div className="empty-state">Belum ada wilayah.</div>}</div>
      {toast && <div className="toast">{toast}</div>}
      <ConfirmDialog open={!!deleteId} title="Hapus wilayah?" message="Rumah sakit yang terhubung dengan wilayah ini akan dikosongkan wilayahnya." destructive confirmText="Hapus" onConfirm={deleteWilayah} onCancel={() => setDeleteId(null)}/>
    </div>
  )
}
