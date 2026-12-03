import { useEffect, useState } from 'react'
import { repo } from '../db/repo'
import { useDb } from '../context/DbContext'
import { formatTanggal, toCsv } from '../lib/format'
import BadgeKeramaian from '../components/BadgeKeramaian'
import ConfirmDialog from '../components/ConfirmDialog'
import Pagination from '../components/Pagination'
import SupportSelect from '../components/SupportSelect'
import { usePagination } from '../hooks/usePagination'

export default function Riwayat() {
  const { refresh } = useDb()
  const [rows, setRows] = useState([])
  const [tanggal, setTanggal] = useState('')
  const [rsId, setRsId] = useState('')
  const [userId, setUserId] = useState('')
  const [rsList, setRsList] = useState([])
  const [users, setUsers] = useState([])
  const [batchId, setBatchId] = useState(null)
  const [shiftId, setShiftId] = useState('')
  const [shiftList, setShiftList] = useState([])
  const [swapSourceId, setSwapSourceId] = useState(null)
  const [toast, setToast] = useState('')
  const pagination = usePagination(rows, `${tanggal}|${rsId}|${userId}|${shiftId}`)

  const notify = (message) => { setToast(message); setTimeout(() => setToast(''), 2600) }
  const load = async () => {
    try {
      const filters = {
        tanggal,
        rsId: rsId ? Number(rsId) : '',
        userId: userId ? Number(userId) : '',
        shiftId: shiftId ? Number(shiftId) : '',
      }
      const [hospitals, userRows, historyRows, shifts] = await Promise.all([
        repo.rumahSakit(),
        repo.users(),
        repo.history(filters),
        repo.shiftAll(),
      ])
      setRsList(hospitals)
      setUsers(userRows)
      setRows(historyRows)
      setShiftList(shifts)
    } catch (error) {
      notify(error.message)
    }
  }
  useEffect(() => { load() }, [tanggal, rsId, userId, shiftId])

  const exportCsv = () => {
    const csv = toCsv([
      ['Tanggal','Shift','Rumah Sakit','IPRS','Keramaian','Support','Bobot'],
      ...rows.map((row) => [row.tanggal,row.shift_nama || '',row.rs_nama,row.iprs,row.tingkat_keramaian_grup,row.support_nama,row.bobot]),
    ])
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type:'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url; link.download = `riwayat-deni-workspace-${new Date().toISOString().slice(0,10)}.csv`; link.click()
    URL.revokeObjectURL(url)
  }
  const deleteBatch = async () => {
    try {
      await repo.deleteBatch(batchId)
      setBatchId(null)
      setSwapSourceId(null)
      await load()
      refresh()
      notify('Batch riwayat dihapus')
    } catch (error) {
      notify(error.message)
    }
  }

  const changeRowSupport = async (row, newUserId) => {
    if (newUserId === row.user_id) return
    try {
      await repo.updateJagaUser(row.id, newUserId)
      setSwapSourceId(null)
      await load()
      refresh()
      notify('PIC jaga diperbarui')
    } catch (error) {
      notify(error.message)
    }
  }

  const handleSwapRow = async (row) => {
    if (!swapSourceId) {
      setSwapSourceId(row.id)
      return
    }
    if (swapSourceId === row.id) {
      setSwapSourceId(null)
      return
    }
    try {
      await repo.swapJagaUsers(swapSourceId, row.id)
      setSwapSourceId(null)
      await load()
      refresh()
      notify('PIC jaga berhasil ditukar')
    } catch (error) {
      notify(error.message)
    }
  }

  const swapSourceRow = swapSourceId ? rows.find((row) => row.id === swapSourceId) : null

  return (
    <div className="animate-fade-in">
      <div className="flex items-start justify-between gap-3 mb-6"><div><h1 className="page-title">Riwayat Jaga</h1><p className="mt-1 text-sm text-body">Lihat, ubah, atau tukar PIC penugasan jadwal jaga yang telah dibuat.</p></div><button className="btn-erp-outline" onClick={exportCsv}>⬇ Export CSV</button></div>
      <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <div><span className="form-label">Tanggal</span><input type="date" className="form-input" value={tanggal} onChange={(e) => { setTanggal(e.target.value); setSwapSourceId(null) }}/></div>
        <div><span className="form-label">Rumah sakit</span><select className="form-input" value={rsId} onChange={(e) => { setRsId(e.target.value); setSwapSourceId(null) }}><option value="">Semua RS</option>{rsList.map((rs) => <option key={rs.id} value={rs.id}>{rs.nama}</option>)}</select></div>
        <div><span className="form-label">Support</span><select className="form-input" value={userId} onChange={(e) => { setUserId(e.target.value); setSwapSourceId(null) }}><option value="">Semua support</option>{users.map((user) => <option key={user.id} value={user.id}>{user.nama}</option>)}</select></div>
        <div><span className="form-label">Shift</span><select className="form-input" value={shiftId} onChange={(e) => { setShiftId(e.target.value); setSwapSourceId(null) }}><option value="">Semua shift</option>{shiftList.map((shift) => <option key={shift.id} value={shift.id}>{shift.nama}</option>)}</select></div>
      </div>
      {swapSourceRow && (
        <div className="info-callout mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-2.5 text-sm">
          <span>Pilih baris tujuan untuk menukar PIC dengan <strong>{swapSourceRow.support_nama}</strong> ({swapSourceRow.rs_nama} — {formatTanggal(swapSourceRow.tanggal)}).</span>
          <button type="button" className="btn-link" onClick={() => setSwapSourceId(null)}>Batal</button>
        </div>
      )}
      <div className="mt-6">
        <div className="erp-card">
          <div className="erp-card-body">
            <table className="erp-table">
              <thead><tr><th>No</th><th>Tanggal</th><th>Shift</th><th>Rumah Sakit</th><th>Keramaian</th><th>Support</th><th>Bobot</th><th>Aksi</th></tr></thead>
              <tbody>{pagination.rows.map((row, index) => {
                const isSwapSource = swapSourceId === row.id
                return (
                <tr key={row.id} className={isSwapSource ? 'bg-amber-50' : ''}>
                  <td className="erp-table-row-number">{pagination.startIndex + index + 1}</td>
                  <td>{formatTanggal(row.tanggal)}</td>
                  <td>{row.shift_nama || '-'}</td>
                  <td><span className="font-medium">{row.rs_nama}</span><span className="dashboard-table-subtext block">{row.iprs}</span></td>
                  <td><BadgeKeramaian value={row.tingkat_keramaian_grup}/></td>
                  <td>
                    <SupportSelect
                      users={users}
                      wilayahId={row.wilayah_id}
                      value={row.user_id}
                      ariaLabel={`PIC jaga ${row.rs_nama} ${row.tanggal}`}
                      className="rounded-lg border border-slate-200 px-2 py-1 text-sm"
                      onChange={(newUserId) => changeRowSupport(row, newUserId)}
                    />
                  </td>
                  <td>{row.bobot}</td>
                  <td className="text-right whitespace-nowrap">
                    {rows.length > 1 && (
                      <button type="button" className="btn-link" onClick={() => handleSwapRow(row)}>
                        {isSwapSource ? 'Batal tukar' : swapSourceId ? 'Tukar ke sini' : 'Tukar'}
                      </button>
                    )}
                    <button type="button" className="btn-link text-red-600" onClick={() => setBatchId(row.batch_id)}>Hapus batch</button>
                  </td>
                </tr>
                )
              })}</tbody>
            </table>
            <Pagination pagination={pagination} />
            {!rows.length && <div className="empty-state-enhanced"><span className="empty-icon">📭</span><h3 className="empty-title">Belum ada riwayat yang cocok</h3><p className="empty-subtitle">Coba ubah filter tanggal, rumah sakit, atau support untuk menampilkan data.</p></div>}
          </div>
        </div>
      </div>
      {toast && <div className="toast-enhanced">{toast}</div>}
      <ConfirmDialog open={!!batchId} title="Hapus batch jaga?" message="Seluruh hasil pada batch ini akan dihapus." destructive confirmText="Hapus" onConfirm={deleteBatch} onCancel={() => setBatchId(null)}/>
    </div>
  )
}
