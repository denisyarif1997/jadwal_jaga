import { useEffect, useMemo, useState } from 'react'
import Pagination from '../components/Pagination'
import { useDb } from '../context/DbContext'
import { repo } from '../db/repo'
import { usePagination } from '../hooks/usePagination'
import { formatTanggal, toCsv } from '../lib/format'

function currentMonth() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function monthLabel(month) {
  if (!/^\d{4}-\d{2}$/.test(month)) return 'bulan belum dipilih'
  const [year, number] = month.split('-').map(Number)
  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' })
    .format(new Date(year, number - 1, 1))
}

export default function LaporanBulanan() {
  const { revision } = useDb()
  const [month, setMonth] = useState(currentMonth)
  const [wilayahId, setWilayahId] = useState('')
  const [shiftId, setShiftId] = useState('')
  const [users, setUsers] = useState([])
  const [wilayahs, setWilayahs] = useState([])
  const [shifts, setShifts] = useState([])
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      repo.users(),
      repo.wilayahAll(),
      repo.shiftAll(),
      repo.history({
        month,
        wilayahId: wilayahId ? Number(wilayahId) : '',
        shiftId: shiftId ? Number(shiftId) : '',
      }),
    ]).then(([userRows, wilayahRows, shiftRows, historyRows]) => {
      if (cancelled) return
      setUsers(userRows)
      setWilayahs(wilayahRows)
      setShifts(shiftRows)
      setRows(historyRows)
      setError('')
      setLoading(false)
    }).catch((cause) => {
      if (cancelled) return
      setError(cause.message)
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [month, wilayahId, shiftId, revision])

  const rekap = useMemo(() => {
    const counts = new Map()
    rows.forEach((row) => {
      const current = counts.get(row.user_id) || {
        id: row.user_id,
        nama: row.support_nama,
        wilayah_nama: row.wilayah_nama || '-',
        jumlah: 0,
        bobot: 0,
        hijau: 0,
        kuning: 0,
        merah: 0,
      }
      current.jumlah += 1
      current.bobot += Number(row.bobot) || 0
      if (row.bobot === 1) current.hijau += 1
      if (row.bobot === 2) current.kuning += 1
      if (row.bobot === 3) current.merah += 1
      counts.set(row.user_id, current)
    })

    const activeSupportIds = new Set(
      users.filter((user) => user.role === 'support' && Number(user.aktif) === 1)
        .map((user) => user.id),
    )
    return [...counts.values()]
      .filter((row) => activeSupportIds.has(row.id) || wilayahId || shiftId)
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' }))
  }, [rows, users, wilayahId, shiftId])

  const pagination = usePagination(rekap, `${month}|${wilayahId}|${shiftId}`)
  const totalBobot = rekap.reduce((sum, row) => sum + row.bobot, 0)
  const highest = rekap.reduce((picked, row) => (!picked || row.bobot > picked.bobot ? row : picked), null)

  const exportCsv = () => {
    const csv = toCsv([
      ['Laporan Bulanan', monthLabel(month)],
      ['No', 'Support', 'Wilayah', 'Jumlah Jaga', 'Total Bobot', 'Hijau', 'Kuning', 'Merah'],
      ...rekap.map((row, index) => [
        index + 1, row.nama, row.wilayah_nama, row.jumlah, row.bobot,
        row.hijau, row.kuning, row.merah,
      ]),
    ])
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `laporan-bulanan-${month}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="animate-fade-in">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="page-title">Laporan Bulanan</h1>
          <p className="mt-1 text-sm text-body">
            Rekap penugasan support untuk {monthLabel(month)}.
          </p>
        </div>
        <button type="button" className="btn-erp-outline" onClick={exportCsv} disabled={!rekap.length}>
          ⬇ Export CSV
        </button>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div>
          <span className="form-label">Bulan</span>
          <input
            type="month"
            className="form-input"
            value={month}
            onChange={(e) => {
              if (!e.target.value) return
              setLoading(true)
              setMonth(e.target.value)
            }}
          />
        </div>
        <div>
          <span className="form-label">Wilayah</span>
          <select className="form-input" value={wilayahId} onChange={(e) => setWilayahId(e.target.value)}>
            <option value="">Semua wilayah</option>
            {wilayahs.map((wilayah) => (
              <option key={wilayah.id} value={String(wilayah.id)}>{wilayah.nama}</option>
            ))}
          </select>
        </div>
        <div>
          <span className="form-label">Shift</span>
          <select className="form-input" value={shiftId} onChange={(e) => setShiftId(e.target.value)}>
            <option value="">Semua shift</option>
            {shifts.map((shift) => (
              <option key={shift.id} value={String(shift.id)}>{shift.nama}</option>
            ))}
          </select>
        </div>
      </div>

      {error && <p className="mt-4 text-sm text-red-600" role="alert">{error}</p>}

      <section className="dashboard-stat-grid mt-6" aria-label="Ringkasan laporan bulanan">
        <article className="stat-card-erp">
          <p className="stat-label">Total Penugasan</p>
          <p className="stat-value">{loading ? '—' : rows.length}</p>
        </article>
        <article className="stat-card-erp">
          <p className="stat-label">Total Bobot</p>
          <p className="stat-value">{loading ? '—' : totalBobot}</p>
        </article>
        <article className="stat-card-erp">
          <p className="stat-label">Support Terlibat</p>
          <p className="stat-value">{loading ? '—' : rekap.length}</p>
        </article>
        <article className="stat-card-erp">
          <p className="stat-label">Bobot Tertinggi</p>
          <p className="stat-value">{loading ? '—' : (highest?.bobot ?? 0)}</p>
          <p className="stat-detail">{highest?.nama || 'Belum ada data'}</p>
        </article>
      </section>

      <div className="mt-6 erp-card">
        <header className="erp-card-header-blue">
          <div>
            <h2 className="erp-card-title">Rekap per Support</h2>
            <p className="erp-card-subtitle">Jumlah jaga dan pembagian bobot keramaian.</p>
          </div>
        </header>
        <div className="erp-card-body">
          <table className="erp-table">
            <thead>
              <tr>
                <th>No</th>
                <th>Support</th>
                <th>Wilayah</th>
                <th>Jumlah Jaga</th>
                <th>Total Bobot</th>
                <th>Hijau</th>
                <th>Kuning</th>
                <th>Merah</th>
              </tr>
            </thead>
            <tbody>
              {pagination.rows.map((row, index) => (
                <tr key={row.id}>
                  <td className="erp-table-row-number">{pagination.startIndex + index + 1}</td>
                  <td className="font-medium">{row.nama}</td>
                  <td>{row.wilayah_nama}</td>
                  <td>{row.jumlah}</td>
                  <td>{row.bobot}</td>
                  <td>{row.hijau}</td>
                  <td>{row.kuning}</td>
                  <td>{row.merah}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination pagination={pagination} />
          {!loading && rekap.length === 0 && (
            <div className="empty-state-enhanced">
              <span className="empty-icon">📭</span>
              <h3 className="empty-title">Belum ada laporan untuk periode ini</h3>
              <p className="empty-subtitle">Coba pilih bulan atau ubah filter wilayah dan shift.</p>
            </div>
          )}
        </div>
      </div>

      {rows.length > 0 && (
        <details className="mt-6 erp-card">
          <summary className="cursor-pointer px-5 py-4 font-semibold text-slate-800">
            Lihat detail penugasan ({rows.length} baris)
          </summary>
          <div className="erp-card-body overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Shift</th>
                  <th>Rumah Sakit</th>
                  <th>Support</th>
                  <th>Bobot</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>{formatTanggal(row.tanggal)}</td>
                    <td>{row.shift_nama || '-'}</td>
                    <td>{row.rs_nama}</td>
                    <td>{row.support_nama}</td>
                    <td>{row.bobot}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  )
}
