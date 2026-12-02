import { useEffect, useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import BadgeKeramaian from '../components/BadgeKeramaian'
import Pagination from '../components/Pagination'
import { useDb } from '../context/DbContext'
import { repo } from '../db/repo'
import { usePagination } from '../hooks/usePagination'
import { formatTanggal, toCsv } from '../lib/format'
import {
  computeFairnessStats,
  computeRegionSummaries,
  computeRotationHeatmap,
  filterStatistikData,
  getHeatmapCellClass,
} from '../lib/statistik'

const TREND_ICONS = {
  up: '↗',
  down: '↘',
  neutral: '→',
}

const HEATMAP_LEGEND = [
  { label: '0× Belum', count: 0 },
  { label: '1×', count: 1 },
  { label: '2×', count: 2 },
  { label: '3–4×', count: 3 },
  { label: '5+× Padat', count: 5 },
]

export default function Statistik() {
  const { revision } = useDb()
  const [days, setDays] = useState(30)
  const [wilayahId, setWilayahId] = useState('')
  const [crowdFilter, setCrowdFilter] = useState('')
  const [matrixSearch, setMatrixSearch] = useState('')
  const [selectedCell, setSelectedCell] = useState(null)
  const [users, setUsers] = useState([])
  const [hospitals, setHospitals] = useState([])
  const [wilayahs, setWilayahs] = useState([])
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([repo.users(), repo.rumahSakit(), repo.wilayahAll(), repo.historyWindow(days)])
      .then(([userRows, rsRows, wilayahRows, historyRows]) => {
        setUsers(userRows)
        setHospitals(rsRows)
        setWilayahs(wilayahRows)
        setRows(historyRows)
        setError('')
      })
      .catch((cause) => setError(cause.message))
  }, [days, revision])

  const hasUnassigned = useMemo(() => (
    users.some((u) => u.role === 'support' && Number(u.aktif) !== 0 && !u.wilayah_id)
    || hospitals.some((rs) => Number(rs.aktif) !== 0 && !rs.wilayah_id)
  ), [users, hospitals])

  const scoped = useMemo(
    () => filterStatistikData({ users, hospitals, rows, wilayahId }),
    [users, hospitals, rows, wilayahId],
  )

  const { data, summary } = useMemo(
    () => computeFairnessStats({ users: scoped.users, rows: scoped.rows }),
    [scoped],
  )

  const heatmap = useMemo(
    () => computeRotationHeatmap({
      users: scoped.users,
      hospitals: scoped.hospitals,
      rows: scoped.rows,
      crowdFilter,
    }),
    [scoped, crowdFilter],
  )

  const regionSummaries = useMemo(
    () => (wilayahId ? [] : computeRegionSummaries({ wilayahs, users, hospitals, rows })),
    [wilayahId, wilayahs, users, hospitals, rows],
  )

  const visibleHeatmap = useMemo(() => {
    const q = matrixSearch.trim().toLowerCase()
    if (!q) return heatmap

    const matchedHospitalIndexes = new Set()
    heatmap.hospitals.forEach((rs, index) => {
      if (`${rs.nama} ${rs.iprs} ${rs.wilayah_nama || ''}`.toLowerCase().includes(q)) {
        matchedHospitalIndexes.add(index)
      }
    })

    const matchedRows = heatmap.rows.filter((row) => row.nama.toLowerCase().includes(q))
    if (matchedRows.length && !matchedHospitalIndexes.size) {
      return { ...heatmap, rows: matchedRows }
    }
    if (matchedHospitalIndexes.size && !matchedRows.length) {
      return {
        ...heatmap,
        hospitals: heatmap.hospitals.filter((_, index) => matchedHospitalIndexes.has(index)),
        rows: heatmap.rows.map((row) => ({
          ...row,
          cells: row.cells.filter((_, index) => matchedHospitalIndexes.has(index)),
        })),
      }
    }
    return {
      ...heatmap,
      hospitals: heatmap.hospitals.filter((_, index) => matchedHospitalIndexes.has(index)),
      rows: matchedRows.map((row) => ({
        ...row,
        cells: row.cells.filter((_, index) => matchedHospitalIndexes.has(index)),
      })),
    }
  }, [heatmap, matrixSearch])

  const pagination = usePagination(data, `${days}|${wilayahId}`)

  const selectedRegionLabel = useMemo(() => {
    if (!wilayahId) return 'Semua wilayah'
    if (wilayahId === 'unassigned') return 'Belum di-mapping'
    return wilayahs.find((w) => String(w.id) === String(wilayahId))?.nama || 'Wilayah terpilih'
  }, [wilayahId, wilayahs])

  const exportMatrixCsv = () => {
    const header = ['Support', 'Wilayah', ...visibleHeatmap.hospitals.map((rs) => `${rs.nama} (${rs.tingkat_keramaian_grup})`), 'Total Jaga']
    const body = visibleHeatmap.rows.map((row) => [
      row.nama,
      row.wilayahNama,
      ...row.cells.map((cell) => cell.count),
      row.total,
    ])
    const csv = toCsv([header, ...body])
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `heatmap-rotasi-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="animate-fade-in">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="page-title">Statistik Keadilan &amp; Rotasi</h1>
          <p className="mt-1 text-sm text-body">
            Pantau distribusi beban jaga dan rotasi support per rumah sakit ({selectedRegionLabel}).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Filter wilayah statistik"
            className="form-input w-48"
            value={wilayahId}
            onChange={(e) => {
              setWilayahId(e.target.value)
              setSelectedCell(null)
            }}
          >
            <option value="">Semua wilayah</option>
            {wilayahs.map((w) => (
              <option key={w.id} value={String(w.id)}>
                {w.nama}{Number(w.aktif) === 0 ? ' (Non-aktif)' : ''}
              </option>
            ))}
            {hasUnassigned && <option value="unassigned">Belum di-mapping</option>}
          </select>
          <select
            aria-label="Periode statistik"
            className="form-input w-36"
            value={days}
            onChange={(e) => {
              setDays(Number(e.target.value))
              setSelectedCell(null)
            }}
          >
            <option value="7">7 hari</option>
            <option value="14">14 hari</option>
            <option value="30">30 hari</option>
            <option value="60">60 hari</option>
            <option value="90">90 hari</option>
          </select>
        </div>
      </div>

      {error && <p className="mt-3 text-sm text-red-600" role="alert">{error}</p>}

      <section className="dashboard-stat-grid" aria-label="Ringkasan statistik">
        <article className="stat-card-erp">
          <div className="stat-card-header">
            <div>
              <p className="stat-label">Selisih Skor</p>
              <p className="stat-detail">Bobot max {summary.max} vs min {summary.min}</p>
            </div>
            <div className="stat-icon indigo">📊</div>
          </div>
          <p className="stat-value">{summary.diff}</p>
          <div className="stat-trend neutral">
            <span>{TREND_ICONS.neutral}</span>
            <span>{summary.totalShifts} total penugasan</span>
          </div>
        </article>

        <article className="stat-card-erp">
          <div className="stat-card-header">
            <div>
              <p className="stat-label">Standar Deviasi</p>
              <p className="stat-detail">Rata-rata {summary.average.toFixed(1)} bobot/support</p>
            </div>
            <div className="stat-icon purple">📈</div>
          </div>
          <p className="stat-value">{summary.deviation.toFixed(2)}</p>
          <div className="stat-trend neutral">
            <span>{TREND_ICONS.neutral}</span>
            <span>{data.length} support terhitung</span>
          </div>
        </article>

        <article className="stat-card-erp">
          <div className="stat-card-header">
            <div>
              <p className="stat-label">Status Keadilan</p>
              <p className="stat-detail">
                {summary.isFair ? 'Beban terdistribusi adil' : 'Beberapa support perlu penyesuaian'}
              </p>
            </div>
            <div className={`stat-icon ${summary.isFair ? 'green' : 'amber'}`}>
              {summary.isFair ? '✅' : '⚠️'}
            </div>
          </div>
          <p className="stat-value">{summary.isFair ? 'Adil' : 'Perlu cek'}</p>
          <div className={`stat-trend ${summary.isFair ? 'up' : 'down'}`}>
            <span>{summary.isFair ? TREND_ICONS.up : TREND_ICONS.down}</span>
            <span>{summary.isFair ? 'Selisih ≤ 3' : 'Selisih > 3'}</span>
          </div>
        </article>

        <article className="stat-card-erp">
          <div className="stat-card-header">
            <div>
              <p className="stat-label">Cakupan Rotasi</p>
              <p className="stat-detail">
                {heatmap.summary.coveredPairs} dari {heatmap.summary.totalPairs} pasangan RS
              </p>
            </div>
            <div className="stat-icon teal">🔄</div>
          </div>
          <p className="stat-value">{heatmap.summary.coveragePct}%</p>
          <div className="stat-trend neutral">
            <span>{TREND_ICONS.neutral}</span>
            <span>{heatmap.summary.uncoveredPairs} pasangan belum pernah</span>
          </div>
        </article>
      </section>

      {regionSummaries.length > 0 && (
        <section className="mt-6" aria-label="Perbandingan antar wilayah">
          <div className="erp-card">
            <header className="erp-card-header erp-card-header-blue">
              <div className="erp-card-body" style={{ padding: 0 }}>
                <h2 className="erp-card-title">Ringkasan Keadilan per Wilayah</h2>
                <p className="erp-card-subtitle">Klik kartu wilayah untuk memfilter grafik, tabel, dan heatmap rotasi.</p>
              </div>
            </header>
            <div className="erp-card-body grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {regionSummaries.map((region) => (
                <button
                  key={region.id}
                  type="button"
                  onClick={() => {
                    setWilayahId(String(region.id))
                    setSelectedCell(null)
                  }}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-left transition hover:border-emerald-400 hover:bg-emerald-50/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{region.nama}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        region.isFair ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {region.isFair ? 'Adil' : 'Perlu cek'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {region.supportCount} support · {region.rsCount} RS · {region.totalShifts} jaga
                  </p>
                  <div className="mt-2.5 flex items-center justify-between text-xs font-medium text-slate-700">
                    <span>Selisih skor: <strong>{region.diff}</strong></span>
                    <span>Rotasi: <strong>{region.coveragePct}%</strong></span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="mt-6">
        <div className="erp-card">
          <header className="erp-card-header erp-card-header-indigo">
            <div className="erp-card-body flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between" style={{ padding: 0 }}>
              <div>
                <h2 className="erp-card-title">Total Bobot per Support</h2>
                <p className="erp-card-subtitle">
                  Beban jaga kumulatif ({selectedRegionLabel}, {days} hari terakhir)
                </p>
              </div>
              {wilayahId && (
                <button
                  type="button"
                  className="btn-secondary px-3 py-1.5 text-xs"
                  onClick={() => {
                    setWilayahId('')
                    setSelectedCell(null)
                  }}
                >
                  Reset ke semua wilayah
                </button>
              )}
            </div>
          </header>
          <div className="erp-card-body" style={{ paddingTop: 0 }}>
            {data.length ? (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                    <XAxis dataKey="nama" stroke="var(--text-body)" tick={{ fill: 'var(--text-body)' }} />
                    <YAxis allowDecimals={false} stroke="var(--text-body)" tick={{ fill: 'var(--text-body)' }} />
                    <Tooltip
                      formatter={(value, name) => [
                        value,
                        name === 'bobot' ? 'Total Bobot' : 'Jumlah Jaga',
                      ]}
                    />
                    <Bar dataKey="bobot" fill="var(--secondary-500)" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="py-10 text-center text-sm text-slate-500">
                Belum ada support pada filter wilayah ini.
              </p>
            )}
          </div>
        </div>
      </section>

      <section className="mt-6" aria-label="Heatmap rotasi support dan rumah sakit">
        <div className="erp-card">
          <header className="erp-card-header erp-card-header-green">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="erp-card-title">Heatmap Rotasi Support × Rumah Sakit</h2>
                <p className="erp-card-subtitle">
                  Frekuensi penugasan per RS untuk mendeteksi penumpukan atau pasangan yang belum pernah dirotasi.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  aria-label="Cari support atau rumah sakit di heatmap"
                  className="form-input w-48 bg-white"
                  placeholder="Cari support / RS..."
                  value={matrixSearch}
                  onChange={(e) => setMatrixSearch(e.target.value)}
                />
                <select
                  aria-label="Filter keramaian rumah sakit"
                  className="form-input w-40 bg-white"
                  value={crowdFilter}
                  onChange={(e) => {
                    setCrowdFilter(e.target.value)
                    setSelectedCell(null)
                  }}
                >
                  <option value="">Semua keramaian</option>
                  <option value="merah">Merah (Bobot 3)</option>
                  <option value="kuning">Kuning (Bobot 2)</option>
                  <option value="hijau">Hijau (Bobot 1)</option>
                </select>
                <button
                  type="button"
                  className="btn-secondary bg-white px-3 py-2 text-xs"
                  disabled={!visibleHeatmap.rows.length || !visibleHeatmap.hospitals.length}
                  onClick={exportMatrixCsv}
                >
                  ⬇ Export Matriks
                </button>
              </div>
            </div>
          </header>

          <div className="erp-card-body">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-600">Legenda:</span>
                {HEATMAP_LEGEND.map((item) => (
                  <span
                    key={item.label}
                    className={`inline-flex items-center rounded-md border px-2 py-0.5 ${getHeatmapCellClass(item.count)}`}
                  >
                    {item.label}
                  </span>
                ))}
              </div>
              {heatmap.summary.topPair && (
                <p className="text-xs text-slate-600">
                  Frekuensi tertinggi:{' '}
                  <strong className="text-slate-900">
                    {heatmap.summary.topPair.supportNama} → {heatmap.summary.topPair.rsNama} ({heatmap.summary.topPair.count}×)
                  </strong>
                </p>
              )}
            </div>

            {visibleHeatmap.rows.length && visibleHeatmap.hospitals.length ? (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-left">
                      <th className="sticky left-0 z-10 min-w-[140px] border-b border-r border-slate-200 bg-slate-50 px-3 py-2.5 font-bold text-slate-700">
                        Support
                      </th>
                      {visibleHeatmap.hospitals.map((rs) => (
                        <th
                          key={rs.id}
                          className="min-w-[112px] border-b border-slate-200 px-2.5 py-2 text-center font-semibold text-slate-700"
                          title={`${rs.nama} (${rs.iprs}) — ${rs.wilayah_nama || 'Tanpa wilayah'}`}
                        >
                          <div className="flex flex-col items-center gap-1">
                            <span className="line-clamp-2 leading-tight">{rs.nama}</span>
                            <div className="flex items-center gap-1">
                              <BadgeKeramaian value={rs.tingkat_keramaian_grup} />
                            </div>
                          </div>
                        </th>
                      ))}
                      <th className="border-b border-l border-slate-200 bg-slate-50 px-3 py-2.5 text-center font-bold text-slate-700">
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleHeatmap.rows.map((row) => (
                      <tr key={row.userId} className="border-b border-slate-100 last:border-b-0">
                        <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-2 font-semibold text-slate-800">
                          <div>{row.nama}</div>
                          {!wilayahId && (
                            <div className="text-[11px] font-normal text-slate-400">{row.wilayahNama}</div>
                          )}
                        </td>
                        {row.cells.map((cell) => {
                          const isSelected =
                            selectedCell?.userId === row.userId && selectedCell?.hospitalId === cell.hospitalId
                          const tooltipText = `${row.nama} @ ${cell.hospitalNama}: ${cell.count}× jaga`
                            + (cell.count ? ` (bobot ${cell.bobot}, terakhir ${formatTanggal(cell.lastDate)})` : '')
                          return (
                            <td key={cell.hospitalId} className="p-1 text-center">
                              <button
                                type="button"
                                title={tooltipText}
                                onClick={() => setSelectedCell(isSelected ? null : { ...cell, supportNama: row.nama, userId: row.userId })}
                                className={`w-full rounded-lg border px-2 py-2 tabular-nums transition ${getHeatmapCellClass(cell.count)} ${
                                  isSelected ? 'ring-2 ring-emerald-600 ring-offset-1' : 'hover:opacity-85'
                                }`}
                              >
                                {cell.count}
                              </button>
                            </td>
                          )
                        })}
                        <td className="border-l border-slate-200 bg-slate-50/70 px-3 py-2 text-center font-bold text-slate-800 tabular-nums">
                          {row.total}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500">
                Tidak ada pasangan support dan rumah sakit yang cocok dengan filter saat ini.
              </p>
            )}

            {selectedCell && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-2.5 text-xs text-slate-700">
                <div>
                  <strong>{selectedCell.supportNama}</strong> di{' '}
                  <strong>{selectedCell.hospitalNama}</strong>:{' '}
                  <strong>{selectedCell.count}× jaga</strong>
                  {selectedCell.count > 0
                    ? ` · total bobot ${selectedCell.bobot} · terakhir ${formatTanggal(selectedCell.lastDate)}`
                    : ' · belum pernah ditugaskan pada periode ini'}
                </div>
                <button
                  type="button"
                  className="text-slate-500 hover:text-slate-800"
                  onClick={() => setSelectedCell(null)}
                >
                  Tutup
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="mt-6">
        <div className="erp-card">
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
                    <td className="text-slate-500">{row.wilayah_nama}</td>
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
          </div>
        </div>
      </div>
    </div>
  )
}
