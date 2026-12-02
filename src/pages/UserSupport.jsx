import { useEffect, useState } from 'react'
import { repo } from '../db/repo'
import { useDb } from '../context/DbContext'
import ConfirmDialog from '../components/ConfirmDialog'
import Pagination from '../components/Pagination'
import { usePagination } from '../hooks/usePagination'

export default function UserSupport() {
  const { refresh } = useDb()
  const [rows, setRows] = useState([])
  const [form, setForm] = useState({ id:null, nama:'', no_hp:'', role:'support', wilayah_id:'', aktif:1 })
  const [deleteId, setDeleteId] = useState(null)
  const [toast, setToast] = useState('')
  const [wilayah, setWilayah] = useState([])
  const pagination = usePagination(rows)
  const notify = (message) => { setToast(message); setTimeout(() => setToast(''), 2600) }
  const load = async () => {
    try {
      const [users, wilayahRows] = await Promise.all([repo.users(), repo.wilayahAll()])
      setRows(users)
      setWilayah(wilayahRows)
    } catch (error) {
      notify(error.message)
    }
  }
  useEffect(() => { load().catch((error) => notify(error.message)) }, [])
  const submit = async (event) => {
    event.preventDefault()
    if (!form.nama.trim()) return
    try {
      if (form.id) await repo.updateUser(form.id, form.nama.trim(), form.no_hp.trim(), form.role, form.wilayah_id || null, Number(form.aktif))
      else await repo.addUser(form.nama.trim(), form.no_hp.trim(), form.role, form.wilayah_id || null, Number(form.aktif))
      setForm({ id:null, nama:'', no_hp:'', role:'support', wilayah_id:'', aktif:1 })
      await load()
      refresh()
      notify(form.id ? 'User diperbarui' : 'User ditambahkan')
    } catch (error) {
      notify(error.message)
    }
  }
  const updateUser = async (row, changes, message) => {
    try {
      const value = (key) => Object.prototype.hasOwnProperty.call(changes, key) ? changes[key] : row[key]
      await repo.updateUser(row.id, value('nama'), value('no_hp'), value('role'), value('wilayah_id'), value('aktif'))
      await load()
      refresh()
      if (message) notify(message)
    } catch (error) {
      notify(error.message)
    }
  }
  const deleteUser = async () => {
    try {
      await repo.deleteUser(deleteId)
      setDeleteId(null)
      await load()
      refresh()
      notify('User dihapus')
    } catch (error) {
      notify(error.message)
    }
  }
  return (
    <div>
      <h1 className="page-title">User Support</h1>
      <form className="card mt-5 grid gap-3 md:grid-cols-5" onSubmit={submit}>
        <label><span className="label">Nama</span><input className="input" value={form.nama} onChange={(e) => setForm({...form,nama:e.target.value})}/></label>
        <label><span className="label">No. HP</span><input className="input" value={form.no_hp} onChange={(e) => setForm({...form,no_hp:e.target.value})}/></label>
        <label><span className="label">Role</span><select className="input" value={form.role} onChange={(e) => setForm({...form,role:e.target.value})}><option value="support">Support</option><option value="admin">Admin</option></select></label>
        <label><span className="label">Wilayah</span><select className="input" value={form.wilayah_id} onChange={(e) => setForm({...form,wilayah_id:e.target.value})}><option value="">-</option>{wilayah.map((w) => <option key={w.id} value={w.id}>{w.nama}</option>)}</select></label>
        <label><span className="label">Status</span><select className="input" value={form.aktif} onChange={(e) => setForm({...form,aktif:Number(e.target.value)})}><option value="1">Aktif</option><option value="0">Nonaktif</option></select></label>
        <div className="flex items-end gap-2"><button className="btn-primary flex-1">{form.id ? 'Simpan' : 'Tambah'}</button>{form.id && <button type="button" className="btn-secondary" onClick={() => setForm({ id:null,nama:'',no_hp:'',role:'support',wilayah_id:'',aktif:1 })}>Batal</button>}</div>
      </form>
      <div className="mt-5 overflow-x-auto rounded-2xl border border-slate-200 bg-white"><table className="table"><thead><tr><th>No</th><th>Nama</th><th>No. HP</th><th>Role</th><th>Wilayah</th><th>Aktif</th><th></th></tr></thead><tbody>{pagination.rows.map((row, index) => <tr key={row.id}><td className="row-number">{pagination.startIndex + index + 1}</td><td className="font-medium">{row.nama}</td><td>{row.no_hp || '-'}</td><td><span className="badge-neutral rounded-full px-2 py-1 text-xs">{row.role}</span></td><td><select className="rounded-lg border border-slate-200 px-2 py-1 text-sm" value={row.wilayah_id || ''} onChange={(e) => updateUser(row, { wilayah_id: e.target.value || null }, 'Wilayah diperbarui')}><option value="">-</option>{wilayah.map((w) => <option key={w.id} value={w.id}>{w.nama}</option>)}</select> <span className="text-xs text-slate-400">{row.wilayah_nama || '-'}</span></td><td><label className="toggle"><input type="checkbox" checked={!!row.aktif} onChange={(e) => updateUser(row, { aktif: e.target.checked ? 1 : 0 })}/><span/></label></td><td className="text-right"><button className="btn-link" onClick={() => setForm({...row})}>Edit</button><button className="btn-link text-red-600" onClick={() => setDeleteId(row.id)}>Hapus</button></td></tr>)}</tbody></table><Pagination pagination={pagination} />{!rows.length && <div className="empty-state">Belum ada user support.</div>}</div>
      {toast && <div className="toast">{toast}</div>}
      <ConfirmDialog open={!!deleteId} title="Hapus user support?" message="Hasil jaga lama user ini akan ikut terhapus. Lebih aman memilih nonaktif jika user hanya cuti." destructive confirmText="Hapus" onConfirm={deleteUser} onCancel={() => setDeleteId(null)}/>
    </div>
  )
}
