import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import BadgeKeramaian from '../components/BadgeKeramaian'
import Pagination from '../components/Pagination'
import { useDb } from '../context/DbContext'
import { repo } from '../db/repo'
import { formatTanggal, formatWaktu } from '../lib/format'
import { usePagination } from '../hooks/usePagination'

const recentDays = createRecentDays()

export default function Dashboard() {
  const { revision } = useDb()
  const [supports, setSupports] = useState([])
  const [hospitals, setHospitals] = useState([])
  const [regions, setRegions] = useState([])
  const [activity, setActivity] = useState([])
  const [kendalaRows, setKendalaRows] = useState([])
  const [shareLinks, setShareLinks] = useState([])
  const [latestRows, setLatestRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [copyError, setCopyError] = useState('')
  const [copiedShareId, setCopiedShareId] = useState(null)
  const [loadErrors, setLoadErrors] = useState({})
  const [loadAttempt, setLoadAttempt] = useState(0)
  const latestPagination = usePagination(latestRows)

  useEffect(() => {
    let cancelled = false

    const load = async () => {
      const failures = {}
      const results = await Promise.allSettled([
        repo.users(),
        repo.rumahSakit(),
        repo.wilayahAll(),
        repo.historyWindow(30),
        repo.kendalaRS(),
        repo.activeScheduleShares(),
      ])
      const readRows = (result, key, label) => {
        if (result.status === 'rejected') {
          failures[key] = result.reason?.message || `${label} gagal dimuat`
          return []
        }
        if (!Array.isArray(result.value)) {
          failures[key] = `Format data ${label.toLowerCase()} tidak valid`
          return []
        }
        return result.value
      }

      const supportRows = readRows(results[0], 'supports', 'Support').filter(
        (row) => row.role === 'support' && Number(row.aktif) === 1,
      )
      const hospitalRows = readRows(results[1], 'hospitals', 'Rumah sakit').filter(
        (row) => Number(row.aktif) === 1,
      )
      const regionRows = readRows(results[2], 'regions', 'Wilayah').filter(
        (row) => Number(row.aktif) === 1,
      )
      const activityRows = readRows(results[3], 'activity', 'Aktivitas')
      const issueRows = readRows(results[4], 'kendala', 'Kendala RS')
      const shareRows = readRows(results[5], 'shares', 'Tautan jadwal')
      if (failures.activity) failures.recent = 'Riwayat terbaru tidak dapat ditentukan'
      const latestDate = activityRows.reduce(
        (latest, row) => row.tanggal > latest ? row.tanggal : latest,
        '',
      )
      let recentRows = []
      if (latestDate) {
        try {
          recentRows = await repo.history({ tanggal: latestDate })
          if (!Array.isArray(recentRows)) {
            failures.recent = 'Format data riwayat terbaru tidak valid'
            recentRows = []
          }
        } catch (cause) {
          failures.recent = cause?.message || 'Riwayat terbaru gagal dimuat'
        }
      }

      if (cancelled) return
      setSupports(supportRows)
      setHospitals(hospitalRows)
      setRegions(regionRows)
      setActivity(activityRows)
      setKendalaRows(issueRows)
      setShareLinks(shareRows)
      setLatestRows(recentRows)
      setLoadErrors(failures)
      setError(Object.values(failures).join('. '))
      setLoading(false)
    }

    load().catch((cause) => {
      if (cancelled) return
      const message = cause?.message || 'Data dashboard gagal dimuat'
      setLoadErrors({
        supports: message,
        hospitals: message,
        regions: message,
        activity: message,
        recent: message,
        kendala: message,
        shares: message,
      })
      setError(message)
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [revision, loadAttempt])

  const chartData = useMemo(() => {
    const countsByDate = new Map()
    activity.forEach((row) => countsByDate.set(row.tanggal, (countsByDate.get(row.tanggal) || 0) + 1))
    return recentDays.map((date) => ({
      label: new Intl.DateTimeFormat('id-ID', { weekday: 'short' }).format(new Date(`${date}T12:00:00`)),
      tanggal: date,
      jumlah: countsByDate.get(date) || 0,
    }))
  }, [activity])

  const weights = useMemo(() => activity.reduce((counts, row) => {
    const weight = Number(row.bobot)
    if (weight >= 1 && weight <= 3) counts[weight - 1] += 1
    return counts
  }, [0, 0, 0]), [activity])
  const totalWeight = weights.reduce((sum, count) => sum + count, 0)
  const latestDate = latestRows[0]?.tanggal
  const openKendalaCount = kendalaRows.filter((row) => row.status !== 'selesai').length
  const activeShareCount = new Set(shareLinks.map((share) => share.id)).size
  const stats = [
    { label: 'Support aktif', value: supports.length, detail: 'Siap dijadwalkan', source: 'supports', icon: '👥', color: 'blue' },
    { label: 'Rumah sakit', value: hospitals.length, detail: 'Terdaftar & aktif', source: 'hospitals', icon: '🏥', color: 'green' },
    { label: 'Wilayah', value: regions.length, detail: 'Cakupan penjadwalan', source: 'regions', icon: '🗺️', color: 'indigo' },
    { label: 'Jaga 30 hari', value: activity.length, detail: 'Penugasan tercatat', source: 'activity', icon: '📅', color: 'purple' },
    { label: 'Bobot total', value: totalWeight, detail: 'Penugasan 30 hari terakhir', source: 'activity', icon: '⚖️', color: 'amber' },
    { label: 'Jaga terbaru', value: latestRows.length, detail: latestDate ? `Tanggal ${formatTanggal(latestDate)}` : 'Belum ada riwayat', source: 'recent', icon: '🗓️', color: 'teal' },
    { label: 'Kendala terbuka', value: openKendalaCount, detail: 'Belum berstatus selesai', source: 'kendala', icon: '🛠️', color: 'amber' },
    { label: 'Tautan aktif', value: activeShareCount, detail: 'Tautan jadwal yang masih berlaku', source: 'shares', icon: '🔗', color: 'blue' },
  ]

  const quickActions = [
    { label: 'Kocok Jaga V1', icon: '🎲', to: '/kocok', color: 'green' },
    { label: 'Kocok Jaga V2', icon: '👥', to: '/kocok-v2', color: 'indigo' },
    { label: 'Kendala RS', icon: '🛠️', to: '/kendala-rs', color: 'amber' },
    { label: 'Master Rumah Sakit', icon: '🏥', to: '/rumah-sakit', color: 'blue' },
    { label: 'Lihat Riwayat', icon: '📋', to: '/riwayat', color: 'purple' },
    { label: 'Statistik', icon: '📊', to: '/statistik', color: 'amber' },
  ]

  const shareGroups = useMemo(() => {
    const groups = new Map()
    for (const share of shareLinks) {
      const name = share.wilayah_nama || 'Tanpa wilayah'
      if (!groups.has(name)) groups.set(name, [])
      groups.get(name).push(share)
    }
    return [...groups.entries()]
      .sort(([first], [second]) => first.localeCompare(second, 'id'))
      .map(([name, shares]) => ({ name, shares }))
  }, [shareLinks])

  const shareUrl = (token) => `${window.location.origin}${window.location.pathname}#/bagikan/${token}`
  const copyShareUrl = async (share) => {
    try {
      await navigator.clipboard.writeText(shareUrl(share.token))
      setCopiedShareId(share.id)
      setCopyError('')
    } catch (cause) {
      setCopyError(cause?.message || 'Link tidak dapat disalin. Salin alamat link secara manual.')
    }
  }

  const activityFeed = latestRows.slice(0, 4).map((row) => ({
    title: `${row.rs_nama} dijaga oleh ${row.support_nama}`,
    meta: `${formatTanggal(row.tanggal)} · Bobot ${row.bobot}`,
    avatar: (row.support_nama || '?')
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase(),
  }))

  return (
    <div className="dashboard-page animate-fade-in">
      <header className="dashboard-header">
        <div>
          <p className="dashboard-eyebrow">Ringkasan Operasional</p>
          <h1 className="page-title">Dashboard</h1>
          <p className="mt-2 text-sm text-body">Pantau kesiapan tim, aktivitas jaga, kendala RS, dan tautan jadwal aktif.</p>
        </div>
        <div className="dashboard-actions">
          <Link className="btn-erp-outline" to="/riwayat">Lihat Semua Riwayat</Link>
          <Link className="btn-erp-primary" to="/kocok"><span aria-hidden="true">＋</span> Kocok Jadwal</Link>
        </div>
      </header>

      {error && (
        <div className="dashboard-error" role="alert">
          <span>Data dashboard gagal dimuat: {error}</span>
          <button
            type="button"
            className="btn-link"
            onClick={() => {
              setLoading(true)
              setLoadAttempt((attempt) => attempt + 1)
            }}
          >
            Coba lagi
          </button>
        </div>
      )}

      <section className="dashboard-stat-grid" aria-label="Ringkasan data">
        {stats.map((stat) => (
          <article key={stat.label} className="stat-card-erp animate-slide-up">
            <div className="stat-card-header">
              <div>
                <p className="stat-label">{stat.label}</p>
                <p className="stat-detail">{stat.detail}</p>
              </div>
              <div className={`stat-icon ${stat.color}`} aria-hidden="true">{stat.icon}</div>
            </div>
            <p className="stat-value">{loading || loadErrors[stat.source] ? '—' : stat.value}</p>
          </article>
        ))}
      </section>

      <section className="mt-6 mb-6">
        <div className="erp-card">
          <div className="erp-card-body">
            <div className="flex items-center justify-between mb-4">
              <h2 className="erp-card-title">Tindakan Cepat</h2>
              <Link className="btn-link" to="/kocok">Semua fitur →</Link>
            </div>
            <div className="quick-actions quick-actions-6">
              {quickActions.map((action) => (
                <Link key={action.label} to={action.to} className="action-card">
                  <div className="action-icon">{action.icon}</div>
                  <span className="action-label">{action.label}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section>
        <div className="erp-card">
          <div className="erp-card-body">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="erp-card-title">Link Bagikan Jadwal Aktif</h2>
                <p className="mt-1 text-sm text-body">Tautan aktif ditampilkan berdasarkan wilayah rumah sakit yang tercakup.</p>
              </div>
              <Link className="btn-link" to="/kocok">Buat tautan jadwal →</Link>
            </div>
            {loading ? (
              <div className="empty-state enhanced">Memuat tautan jadwal...</div>
            ) : loadErrors.shares ? (
              <div className="empty-state enhanced" role="alert">Tautan jadwal tidak dapat dimuat: {loadErrors.shares}</div>
            ) : shareGroups.length ? (
              <div className="grid gap-5">
                {shareGroups.map((group) => (
                  <section key={group.name} aria-label={`Tautan jadwal wilayah ${group.name}`}>
                    <h3 className="mb-3 text-sm font-semibold text-text-heading">{group.name}</h3>
                    <div className="grid gap-3 lg:grid-cols-2">
                      {group.shares.map((share) => {
                        const url = shareUrl(share.token)
                        return (
                          <article key={`${group.name}-${share.id}`} className="rounded-xl border border-slate-200 p-4">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <p className="font-semibold text-text-heading">
                                  {share.version === 'v2' ? 'Kocok Jaga V2' : 'Kocok Jaga V1'}
                                  {' · '}{formatTanggal(share.tanggal)}
                                </p>
                                <p className="mt-1 text-sm text-body">
                                  Shift: {share.shift_nama || 'Belum ditentukan'} · {share.jumlah_rs} RS
                                </p>
                              </div>
                              <span className="text-xs text-body">Berlaku s.d. {formatWaktu(share.expires_at)}</span>
                            </div>
                            <a
                              className="mt-3 block break-all text-xs text-primary-700 underline underline-offset-2"
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {url}
                            </a>
                            <button
                              type="button"
                              className="btn-secondary mt-3"
                              onClick={() => copyShareUrl(share)}
                            >
                              {copiedShareId === share.id ? 'Tersalin' : 'Salin link'}
                            </button>
                          </article>
                        )
                      })}
                    </div>
                  </section>
                ))}
              </div>
            ) : (
              <div className="empty-state enhanced">Belum ada tautan jadwal aktif. Bagikan jadwal tersimpan melalui menu Kocok Jaga.</div>
            )}
            {copyError && <p className="mt-3 text-sm text-red-700" role="alert">{copyError}</p>}
          </div>
        </div>
      </section>

      <section className="dashboard-panel-grid">
        <article className="erp-card">
          <header className="erp-card-header erp-card-header-blue">
            <div className="erp-card-body" style={{ padding: 0 }}>
              <h2 className="erp-card-title">Aktivitas Jaga</h2>
              <p className="erp-card-subtitle">Jumlah penugasan per hari selama 7 hari terakhir</p>
            </div>
          </header>
          <div className="erp-card-body" style={{ paddingTop: 0 }}>
            <div className="dashboard-chart">
              {loading ? (
                <div className="empty-state enhanced">Memuat aktivitas...</div>
              ) : loadErrors.activity ? (
                <div className="empty-state enhanced">Aktivitas tidak dapat dimuat.</div>
              ) : chartData.some((day) => day.jumlah) ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                    <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: 'var(--text-body)', fontSize: 12 }} />
                    <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: 'var(--text-body)', fontSize: 12 }} />
                    <Tooltip
                      labelFormatter={(_, payload) => payload?.[0]?.payload?.tanggal ? formatTanggal(payload[0].payload.tanggal) : ''}
                      formatter={(value) => [`${value} penugasan`, 'Jumlah']}
                    />
                    <Bar dataKey="jumlah" fill="var(--secondary-500)" radius={[6, 6, 0, 0]} maxBarSize={38} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="empty-state enhanced">Belum ada aktivitas jaga dalam 7 hari terakhir.</div>
              )}
            </div>
          </div>
        </article>

        <article className="erp-card">
          <header className="erp-card-header erp-card-header-green">
            <div className="erp-card-body" style={{ padding: 0 }}>
              <h2 className="erp-card-title">Distribusi Beban</h2>
              <p className="erp-card-subtitle">Berdasarkan bobot penugasan 30 hari terakhir</p>
            </div>
          </header>
          <div className="erp-card-body" style={{ paddingTop: 0 }}>
            <div className="dashboard-distribution">
              {loading ? (
                <div className="empty-state enhanced">Memuat distribusi...</div>
              ) : loadErrors.activity ? (
                <div className="empty-state enhanced">Distribusi beban tidak dapat dimuat.</div>
              ) : [
                { label: 'Hijau (Rendah)', count: weights[0], tone: 'green' },
                { label: 'Kuning (Sedang)', count: weights[1], tone: 'amber' },
                { label: 'Merah (Tinggi)', count: weights[2], tone: 'red' },
              ].map((item) => (
                <div className="dashboard-distribution-item" key={item.label}>
                  <div className="dashboard-distribution-label">
                    <span className={`dashboard-dot ${item.tone}`} />
                    <span>{item.label}</span>
                    <strong>{loading ? '—' : item.count}</strong>
                  </div>
                  <div className="dashboard-progress-track">
                    <span className={`dashboard-progress-fill ${item.tone}`} style={{ width: `${totalWeight ? (item.count / totalWeight) * 100 : 0}%` }} />
                  </div>
                </div>
              ))}
            </div>
            <div className="dashboard-total">
              <span>Total penugasan</span>
              <strong>{loading || loadErrors.activity ? '—' : totalWeight}</strong>
            </div>
          </div>
        </article>
      </section>

      <section className="mt-6">
        <div className="erp-card">
          <div className="erp-card-body">
            <div className="flex items-center justify-between mb-4">
              <h2 className="erp-card-title">Jaga Terbaru</h2>
              <Link className="btn-link" to="/riwayat">Semua riwayat →</Link>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div>
                <h3 className="text-sm font-semibold text-text-heading mb-3">Penugasan Terkini</h3>
                {loading ? (
                  <div className="empty-state enhanced">Memuat riwayat...</div>
                ) : loadErrors.recent ? (
                  <div className="empty-state enhanced">Riwayat terbaru tidak dapat dimuat.</div>
                ) : latestRows.length ? (
                  <div className="overflow-x-auto">
                    <table className="erp-table">
                      <thead><tr><th>Rumah sakit</th><th>Support</th><th>Keramaian</th><th>Bobot</th></tr></thead>
                      <tbody>
                        {latestPagination.rows.map((row) => (
                          <tr key={row.id}>
                            <td><span className="font-medium">{row.rs_nama}</span><span className="dashboard-table-subtext block">{row.iprs}</span></td>
                            <td>{row.support_nama}</td>
                            <td><BadgeKeramaian value={row.tingkat_keramaian_grup} /></td>
                            <td>{row.bobot}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <Pagination pagination={latestPagination} />
                  </div>
                ) : (
                  <div className="empty-state enhanced">Belum ada riwayat jaga. Mulai pengocokan untuk membuat penugasan pertama.</div>
                )}
              </div>
              <div className="erp-card">
                <div className="erp-card-body">
                  <h3 className="text-sm font-semibold text-text-heading mb-3">Aktivitas Terkini</h3>
                  <div className="activity-feed">
                    {loading ? (
                      <div className="empty-state enhanced">Memuat aktivitas...</div>
                    ) : loadErrors.recent ? (
                      <div className="empty-state enhanced">Aktivitas terkini tidak dapat dimuat.</div>
                    ) : activityFeed.length ? activityFeed.map((item, idx) => (
                      <div key={idx} className="activity-item">
                        <div className="activity-avatar">{item.avatar}</div>
                        <div className="activity-content">
                          <p className="activity-title">{item.title}</p>
                          <p className="activity-meta">{item.meta}</p>
                        </div>
                      </div>
                    )) : (
                      <div className="empty-state enhanced">Belum ada aktivitas jaga terbaru.</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}

function createRecentDays() {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date()
    date.setDate(date.getDate() - (6 - index))
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  })
}
