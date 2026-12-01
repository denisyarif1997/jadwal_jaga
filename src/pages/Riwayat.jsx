import { useEffect, useState } from 'react'
import { repo } from '../db/repo'
import { useDb } from '../context/DbContext'
import { formatTanggal, toCsv } from '../lib/format'
import BadgeKeramaian from '../components/BadgeKeramaian'
import ConfirmDialog from '../components/ConfirmDialog'

export default function Riwayat() {
  const { refresh } = useDb()
  const [rows, setRows] = useState([])
  const [tanggal, setTanggal] = useState('')
  const [rsId, setRsId] = useState('')
  const [userId, setUserId] = useState('')
  const [rsList, setRsList] = useState([])
  const [users, setUsers] = useState([])
  const [batchId, setBatchId] = useState(null)
  const [toast, setToast] = useState('')

  const notify = (message) => { setToast(message); setTimeout(() => setToast(''), 2600) }
  const load = async () => {
    try {
      const filters = {
        tanggal,
        rsId: rsId ? Number(rsId) : '',
        userId: userId ? Number(userId) : '',
      }
      const [hospitals, userRows, historyRows] = await Promise.all([
        repo.rumahSakit(),
        repo.users(),
        repo.history(filters),
      ])
      setRsList(hospitals)
      setUsers(userRows)
      setRows(historyRows)
    } catch (error) {
      notify(error.message)
    }
  }
  useEffect(() => { load() }, [tanggal, rsId, userId])

  const exportCsv = () => {
    const csv = toCsv([
      ['Tanggal','Rumah Sakit','IPRS','Keramaian','Support','Bobot'],
      ...rows.map((row) => [row.tanggal,row.rs_nama,row.iprs,row.tingkat_keramaian_grup,row.support_nama,row.bobot]),
    ])
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type:'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url; link.download = `riwayat-pic-jaga-${new Date().toISOString().slice(0,10)}.csv`; link.click()
    URL.revokeObjectURL(url)
  }
  const deleteBatch = async () => {
    try {
      await repo.deleteBatch(batchId)
      setBatchId(null)
      await load()
      refresh()
      notify('Batch riwayat dihapus')
    } catch (error) {
      notify(error.message)
    }
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-3"><div><h1 className="page-title">Riwayat Jaga</h1></div><button className="btn-secondary" onClick={exportCsv}>⬇ Export CSV</button></div>
      <div className="mt-5 grid gap-3 md:grid-cols-3"><label><span className="label">Tanggal</span><input type="date" className="input" value={tanggal} onChange={(e) => setTanggal(e.target.value)}/></label><label><span className="label">Rumah sakit</span><select className="input" value={rsId} onChange={(e) => setRsId(e.target.value)}><option value="">Semua RS</option>{rsList.map((rs) => <option key={rs.id} value={rs.id}>{rs.nama}</option>)}</select></label><label><span className="label">Support</span><select className="input" value={userId} onChange={(e) => setUserId(e.target.value)}><option value="">Semua support</option>{users.map((user) => <option key={user.id} value={user.id}>{user.nama}</option>)}</select></label></div>
      <div className="mt-5 overflow-x-auto rounded-2xl border border-slate-200 bg-white"><table className="table"><thead><tr><th>Tanggal</th><th>Rumah Sakit</th><th>Keramaian</th><th>Support</th><th>Bobot</th><th></th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td>{formatTanggal(row.tanggal)}</td><td><span className="font-medium">{row.rs_nama}</span><span className="block text-xs text-slate-400">{row.iprs}</span></td><td><BadgeKeramaian value={row.tingkat_keramaian_grup}/></td><td>{row.support_nama}</td><td>{row.bobot}</td><td className="text-right"><button className="btn-link text-red-600" onClick={() => setBatchId(row.batch_id)}>Hapus batch</button></td></tr>)}</tbody></table>{!rows.length && <div className="empty-state">Belum ada riwayat yang cocok.</div>}</div>
      {toast && <div className="toast">{toast}</div>}
      <ConfirmDialog open={!!batchId} title="Hapus batch jaga?" message="Seluruh hasil pada batch ini akan dihapus." destructive confirmText="Hapus" onConfirm={deleteBatch} onCancel={() => setBatchId(null)}/>
    </div>
  )
}
