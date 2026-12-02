import { useEffect, useState } from 'react'
import { repo } from '../db/repo'
import Pagination from '../components/Pagination'
import { usePagination } from '../hooks/usePagination'
import { formatWaktu, toCsv } from '../lib/format'

const KATEGORI_LIST = [
  'Autentikasi',
  'Jadwal',
  'Rumah Sakit',
  'Wilayah',
  'User Support',
  'Manajemen User',
  'Jabatan',
  'Bookmark',
  'Sistem',
]

export default function Aktivitas() {
  const [rows, setRows] = useState([])
  const [kategori, setKategori] = useState('')
  const [search, setSearch] = useState('')
  const [toast, setToast] = useState('')

  const notify = (message) => {
    setToast(message)
    setTimeout(() => setToast(''), 2600)
  }

  const load = async () => {
    try {
      setRows(await repo.activityLogs({ kategori }))
    } catch (error) {
      notify(error.message)
    }
  }

  useEffect(() => {
    load().catch((error) => notify(error.message))
  }, [kategori])

  const visible = rows.filter((row) => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return `${row.actor_nama} ${row.actor_username} ${row.kategori} ${row.aksi} ${row.detail}`.toLowerCase().includes(q)
  })
  const pagination = usePagination(visible, `${kategori}|${search}`)

  const exportCsv = () => {
    const csv = toCsv([
      ['Waktu', 'Admin', 'Username', 'Kategori', 'Aksi', 'Detail'],
      ...visible.map((row) => [
        row.created_at,
        row.actor_nama,
        row.actor_username,
        row.kategori,
        row.aksi,
        row.detail,
      ]),
    ])
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `log-aktivitas-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
    notify('Log aktivitas berhasil diekspor')
  }

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="page-title">Log Aktivitas Admin</h1>
          <p className="mt-1 text-sm text-body">Riwayat login, pengocokan/perubahan jadwal, dan perubahan data master.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary px-4" onClick={load}>↻ Segarkan</button>
          <button type="button" className="btn-secondary px-4" onClick={exportCsv}>⬇ Export CSV</button>
        </div>
      </div>

      <div className="mt-5 grid gap-2 sm:grid-cols-2 md:flex">
        <input
          className="input w-full sm:max-w-none md:max-w-xs"
          placeholder="Cari admin, aksi, atau detail..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label="Filter kategori aktivitas"
          className="input w-full sm:max-w-none md:max-w-xs"
          value={kategori}
          onChange={(e) => setKategori(e.target.value)}
        >
          <option value="">Semua kategori</option>
          {KATEGORI_LIST.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </div>

      <div className="rs-table-wrap mt-4 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="table rs-table">
          <thead>
            <tr>
              <th>No</th>
              <th>Waktu</th>
              <th>Admin</th>
              <th>Kategori</th>
              <th>Aksi</th>
              <th>Detail</th>
            </tr>
          </thead>
          <tbody>
            {pagination.rows.map((row, index) => (
              <tr key={row.id}>
                <td className="row-number" data-label="No">{pagination.startIndex + index + 1}</td>
                <td className="whitespace-nowrap text-xs" data-label="Waktu">{formatWaktu(row.created_at)}</td>
                <td data-label="Admin">
                  <span className="font-medium text-green-dark">{row.actor_nama}</span>
                  <span className="block text-xs text-slate-400">{row.actor_username}</span>
                </td>
                <td data-label="Kategori">
                  <span className="badge-neutral rounded-full px-2.5 py-0.5 text-xs font-medium">{row.kategori}</span>
                </td>
                <td className="font-medium" data-label="Aksi">{row.aksi}</td>
                <td data-label="Detail">{row.detail || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pagination pagination={pagination} />
        {!visible.length && <div className="empty-state">Belum ada log aktivitas yang cocok.</div>}
      </div>

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
