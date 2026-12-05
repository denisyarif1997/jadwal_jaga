import { useEffect, useMemo, useState } from 'react'
import Pagination from '../components/Pagination'
import { useDb } from '../context/DbContext'
import { repo } from '../db/repo'
import { usePagination } from '../hooks/usePagination'
import { buildDispatcherResolverInsights } from '../lib/dispatcherResolverReport'
import { formatTanggal, toCsv } from '../lib/format'

function currentMonth() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function previousMonth(month) {
  const [year, monthNumber] = month.split('-').map(Number)
  const date = new Date(year, monthNumber - 2, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function monthLabel(month) {
  if (!/^\d{4}-\d{2}$/.test(month)) return 'bulan belum dipilih'
  const [year, number] = month.split('-').map(Number)
  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' })
    .format(new Date(year, number - 1, 1))
}

function percentage(value) {
  return `${value.toFixed(1)}%`
}

function monthChange(current, previous) {
  if (previous === 0) {
    return current === 0 ? 'Tidak ada penugasan pada kedua bulan' : `+${current} dari 0 pada bulan lalu`
  }
  const difference = current - previous
  if (!difference) return 'Sama dengan bulan lalu'
  return `${difference > 0 ? '+' : ''}${difference} dibanding bulan lalu`
}

function roleInsight(label, role) {
  const highest = role.people[0]
  if (!highest) return `${label}: belum ada penugasan.`
  return `${label} terbanyak: ${highest.nama} (${highest.jumlah} penugasan, ${percentage(highest.kontribusi)} dari jadwal); rata-rata ${role.average.toFixed(1)} penugasan per orang yang bertugas.`
}

export default function LaporanDispatcherResolver() {
  const { revision } = useDb()
  const [month, setMonth] = useState(currentMonth)
  const [wilayahId, setWilayahId] = useState('')
  const [shiftId, setShiftId] = useState('')
  const [rows, setRows] = useState([])
  const [previousRows, setPreviousRows] = useState([])
  const [error, setError] = useState('')
  const [previousError, setPreviousError] = useState('')
  const [loadedKey, setLoadedKey] = useState('')
  const requestKey = `${month}|${revision}`
  const loading = loadedKey !== requestKey

  useEffect(() => {
    let cancelled = false

    Promise.allSettled([
      repo.historyV2({ month }),
      repo.historyV2({ month: previousMonth(month) }),
    ]).then(([currentResult, previousResult]) => {
      if (cancelled) return
      if (currentResult.status === 'fulfilled') {
        setRows(currentResult.value)
      } else {
        setRows([])
        setError(currentResult.reason?.message || 'Laporan bulan ini gagal dimuat')
      }
      if (previousResult.status === 'fulfilled') {
        setPreviousRows(previousResult.value)
      } else {
        setPreviousRows([])
        setPreviousError(previousResult.reason?.message || 'Data bulan sebelumnya tidak tersedia')
      }
      setLoadedKey(requestKey)
    })

    return () => { cancelled = true }
  }, [month, revision, requestKey])

  const regionOptions = useMemo(() => {
    const options = new Map()
    ;[...rows, ...previousRows].forEach((row) => {
      if (row.wilayah_id !== null && row.wilayah_id !== undefined) {
        options.set(String(row.wilayah_id), row.wilayah_nama || 'Tanpa wilayah')
      }
    })
    return [...options.entries()].sort((left, right) => left[1].localeCompare(right[1], 'id'))
  }, [rows, previousRows])

  const shiftOptions = useMemo(() => {
    const options = new Map()
    ;[...rows, ...previousRows].forEach((row) => {
      if (row.shift_id !== null && row.shift_id !== undefined) {
        options.set(String(row.shift_id), row.shift_nama || 'Tanpa shift')
      }
    })
    return [...options.entries()].sort((left, right) => left[1].localeCompare(right[1], 'id'))
  }, [rows, previousRows])

  const filteredRows = useMemo(() => rows.filter((row) => (
    (!wilayahId || String(row.wilayah_id) === wilayahId)
    && (!shiftId || String(row.shift_id) === shiftId)
  )), [rows, wilayahId, shiftId])

  const filteredPreviousRows = useMemo(() => previousRows.filter((row) => (
    (!wilayahId || String(row.wilayah_id) === wilayahId)
    && (!shiftId || String(row.shift_id) === shiftId)
  )), [previousRows, wilayahId, shiftId])

  const visibleRows = useMemo(
    () => loading ? [] : filteredRows,
    [loading, filteredRows],
  )
  const visiblePreviousRows = useMemo(
    () => loading ? [] : filteredPreviousRows,
    [loading, filteredPreviousRows],
  )
  const insights = useMemo(
    () => buildDispatcherResolverInsights(visibleRows),
    [visibleRows],
  )
  const previousInsights = useMemo(
    () => buildDispatcherResolverInsights(visiblePreviousRows),
    [visiblePreviousRows],
  )
  const pagination = usePagination(visibleRows, `${month}|${wilayahId}|${shiftId}`)
  const roleRows = [
    ...insights.dispatcher.people.map((person) => ({ ...person, peran: 'Dispatcher' })),
    ...insights.resolver.people.map((person) => ({ ...person, peran: 'Resolver' })),
  ]
  const recurringPairs = insights.repeatedPairs.slice(0, 10)

  const exportCsv = () => {
    const csv = toCsv([
      ['Laporan Kocok V2 — Dispatcher & Resolver', monthLabel(month)],
      ['Tanggal', 'Shift', 'Wilayah', 'Rumah Sakit', 'IPRS', 'Dispatcher', 'Resolver'],
      ...visibleRows.map((row) => [
        row.tanggal,
        row.shift_nama || '',
        row.wilayah_nama || 'Tanpa wilayah',
        row.rs_nama,
        row.iprs,
        row.dispatcher_nama,
        row.resolver_nama,
      ]),
    ])
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `laporan-kocok-v2-${month}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="animate-fade-in">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="page-title">Laporan Dispatcher–Resolver</h1>
          <p className="mt-1 text-sm text-body">
            Pemerataan beban, pasangan kerja, dan cakupan jadwal Kocok V2 untuk {monthLabel(month)}.
          </p>
        </div>
        <button type="button" className="btn-erp-outline" onClick={exportCsv} disabled={loading || !visibleRows.length}>
          ⬇ Export CSV
        </button>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <label>
          <span className="form-label">Bulan</span>
          <input
            type="month"
            className="form-input"
            value={month}
            onChange={(event) => {
              if (!event.target.value) return
              setMonth(event.target.value)
              setRows([])
              setPreviousRows([])
              setError('')
              setPreviousError('')
            }}
          />
        </label>
        <label>
          <span className="form-label">Wilayah</span>
          <select className="form-input" value={wilayahId} onChange={(event) => setWilayahId(event.target.value)}>
            <option value="">Semua wilayah</option>
            {regionOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label>
          <span className="form-label">Shift</span>
          <select className="form-input" value={shiftId} onChange={(event) => setShiftId(event.target.value)}>
            <option value="">Semua shift</option>
            {shiftOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      </div>

      {!loading && error && <p className="mt-4 text-sm text-red-600" role="alert">{error}</p>}

      <section className="dashboard-stat-grid mt-6" aria-label="Ringkasan laporan Dispatcher dan Resolver">
        <article className="stat-card-erp">
          <p className="stat-label">Total Penugasan RS</p>
          <p className="stat-value">{loading ? '—' : insights.assignments}</p>
          <p className="stat-detail">
            {error || previousError
              ? 'Perbandingan bulan lalu tidak tersedia'
              : monthChange(insights.assignments, previousInsights.assignments)}
          </p>
        </article>
        <article className="stat-card-erp">
          <p className="stat-label">Tanggal Terjadwal</p>
          <p className="stat-value">{loading ? '—' : insights.dates}</p>
        </article>
        <article className="stat-card-erp">
          <p className="stat-label">Dispatcher Terlibat</p>
          <p className="stat-value">{loading ? '—' : insights.dispatcher.people.length}</p>
          <p className="stat-detail">{insights.dispatcher.total} penugasan</p>
        </article>
        <article className="stat-card-erp">
          <p className="stat-label">Resolver Terlibat</p>
          <p className="stat-value">{loading ? '—' : insights.resolver.people.length}</p>
          <p className="stat-detail">{insights.resolver.total} penugasan</p>
        </article>
        <article className="stat-card-erp">
          <p className="stat-label">Pasangan Berulang</p>
          <p className="stat-value">{loading ? '—' : insights.repeatedPairs.length}</p>
        </article>
      </section>

      {!loading && previousError && (
        <p className="mt-3 text-sm text-amber-700" role="status">
          Perbandingan dengan bulan lalu tidak tersedia: {previousError}
        </p>
      )}

      <section className="mt-6 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-slate-800" aria-label="Insight laporan">
        <h2 className="font-bold">Insight</h2>
        <p className="mt-2">{roleInsight('Dispatcher', insights.dispatcher)}</p>
        <p className="mt-1">{roleInsight('Resolver', insights.resolver)}</p>
        {insights.repeatedPairs[0] ? (
          <p className="mt-1">
            Pasangan paling sering: {insights.repeatedPairs[0].dispatcher_nama} + {insights.repeatedPairs[0].resolver_nama}
            {' '}({insights.repeatedPairs[0].jumlah} penugasan).
          </p>
        ) : (
          <p className="mt-1">Belum ada pasangan Dispatcher–Resolver yang berulang pada periode dan filter ini.</p>
        )}
      </section>

      <section className="mt-6 erp-card">
        <header className="erp-card-header-blue">
          <div>
            <h2 className="erp-card-title">Pemerataan beban per peran</h2>
            <p className="erp-card-subtitle">Jumlah penugasan dan kontribusi dihitung terpisah untuk tiap peran.</p>
          </div>
        </header>
        <div className="erp-card-body overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr><th>Peran</th><th>Nama</th><th>Penugasan</th><th>Kontribusi</th><th>Wilayah tercakup</th></tr>
            </thead>
            <tbody>
              {roleRows.map((row) => (
                <tr key={`${row.peran}-${row.id}`}>
                  <td>{row.peran}</td>
                  <td className="font-medium">{row.nama}</td>
                  <td>{row.jumlah}</td>
                  <td>{percentage(row.kontribusi)}</td>
                  <td>{row.wilayahs.join(', ') || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && !roleRows.length && <div className="empty-state">Belum ada penugasan pada periode dan filter ini.</div>}
        </div>
      </section>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <section className="erp-card">
          <header className="erp-card-header-blue">
            <div>
              <h2 className="erp-card-title">Pasangan kerja berulang</h2>
              <p className="erp-card-subtitle">Pasangan dengan lebih dari satu penugasan pada jadwal yang tersimpan.</p>
            </div>
          </header>
          <div className="erp-card-body overflow-x-auto">
            {recurringPairs.length ? (
              <table className="erp-table">
                <thead><tr><th>Dispatcher</th><th>Resolver</th><th>Penugasan</th><th>RS berbeda</th><th>Tanggal</th></tr></thead>
                <tbody>
                  {recurringPairs.map((pair) => (
                    <tr key={pair.key}>
                      <td>{pair.dispatcher_nama}</td>
                      <td>{pair.resolver_nama}</td>
                      <td>{pair.jumlah}</td>
                      <td>{pair.rumahSakit}</td>
                      <td>{pair.tanggal}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-sm text-body">Belum ada pasangan berulang pada periode ini.</p>
            )}
          </div>
        </section>

        <section className="erp-card">
          <header className="erp-card-header-blue">
            <div>
              <h2 className="erp-card-title">Cakupan wilayah dan shift</h2>
              <p className="erp-card-subtitle">Jumlah penugasan RS, lokasi unik, dan tanggal terjadwal.</p>
            </div>
          </header>
          <div className="erp-card-body overflow-x-auto">
            {insights.coverage.length ? (
              <table className="erp-table">
                <thead><tr><th>Wilayah</th><th>Shift</th><th>Penugasan</th><th>RS berbeda</th><th>Tanggal</th></tr></thead>
                <tbody>
                  {insights.coverage.map((row) => (
                    <tr key={row.key}>
                      <td>{row.wilayah_nama}</td>
                      <td>{row.shift_nama}</td>
                      <td>{row.jumlah}</td>
                      <td>{row.rumahSakit}</td>
                      <td>{row.tanggal}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-sm text-body">Belum ada cakupan jadwal pada periode ini.</p>
            )}
          </div>
        </section>
      </div>

      <section className="mt-6 erp-card">
        <header className="erp-card-header-blue">
          <div>
            <h2 className="erp-card-title">Detail penugasan</h2>
            <p className="erp-card-subtitle">{visibleRows.length} baris pada filter yang dipilih.</p>
          </div>
        </header>
        <div className="erp-card-body overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr><th>Tanggal</th><th>Shift</th><th>Wilayah</th><th>Rumah Sakit</th><th>Dispatcher</th><th>Resolver</th></tr>
            </thead>
            <tbody>
              {pagination.rows.map((row) => (
                <tr key={row.id}>
                  <td>{formatTanggal(row.tanggal)}</td>
                  <td>{row.shift_nama || '-'}</td>
                  <td>{row.wilayah_nama || 'Tanpa wilayah'}</td>
                  <td>{row.rs_nama}</td>
                  <td>{row.dispatcher_nama}</td>
                  <td>{row.resolver_nama}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination pagination={pagination} />
          {!loading && !visibleRows.length && (
            <div className="empty-state-enhanced">
              <h3 className="empty-title">Belum ada laporan untuk periode ini</h3>
              <p className="empty-subtitle">Coba pilih bulan atau ubah filter wilayah dan shift.</p>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
