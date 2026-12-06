import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import BadgeKeramaian from '../components/BadgeKeramaian'
import Pagination from '../components/Pagination'
import { useDb } from '../context/DbContext'
import { repo } from '../db/repo'
import { formatTanggal, formatWaktu } from '../lib/format'
import { usePagination } from '../hooks/usePagination'

const COLOR = { green: '#16a34a', amber: '#f59e0b', red: '#e5484d', teal: '#0f8f94' }
const RANGES = [7, 14, 30]

const ICONS = {
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>,
  hospital: <><path d="M3 21h18" /><path d="M5 21V7l7-4 7 4v14" /><path d="M12 9v6" /><path d="M9 12h6" /></>,
  map: <><path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z" /><path d="M9 3v15" /><path d="M15 6v15" /></>,
  calendar: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
  bars: <><path d="M4 20V10M10 20V4M16 20v-8M22 20H2" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  alert: <><path d="M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9v4M12 17h.01" /></>,
  link: <><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1" /><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" /></>,
  dice: <><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="8" cy="8" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="16" cy="16" r="1" /></>,
  list: <><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></>,
  copy: <><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></>,
  check: <><path d="M5 12l5 5 9-10" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
}

function Icon({ name, size = 18 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  )
}

function toKey(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function createDays(length) {
  return Array.from({ length }, (_, index) => {
    const date = new Date()
    date.setDate(date.getDate() - (length - 1 - index))
    return toKey(date)
  })
}

function greeting() {
  const hour = new Date().getHours()
  if (hour < 11) return 'Selamat pagi'
  if (hour < 15) return 'Selamat siang'
  if (hour < 18) return 'Selamat sore'
  return 'Selamat malam'
}

function initials(name) {
  return (name || '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}

function Sparkline({ data, color, id }) {
  return (
    <div className="dx-spark" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={`spark-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.35} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey="v"
            stroke={color}
            strokeWidth={2}
            fill={`url(#spark-${id})`}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

function ChartTip({ active, payload }) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload
  const items = [
    ['Rendah', row.hijau, COLOR.green],
    ['Sedang', row.kuning, COLOR.amber],
    ['Tinggi', row.merah, COLOR.red],
  ]
  return (
    <div className="dx-tip">
      <strong>{formatTanggal(row.tanggal)}</strong>
      {items.map(([label, value, color]) => (
        <span key={label}><i style={{ background: color }} />{label}<b>{value}</b></span>
      ))}
      <em>Total {row.total} penugasan</em>
    </div>
  )
}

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
  const [range, setRange] = useState(7)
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
        (latest, row) => (row.tanggal > latest ? row.tanggal : latest),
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

  // Data harian per bobot untuk grafik area bertumpuk
  const dailyMap = useMemo(() => {
    const map = new Map()
    activity.forEach((row) => {
      const entry = map.get(row.tanggal) || { hijau: 0, kuning: 0, merah: 0, load: 0, total: 0 }
      const weight = Number(row.bobot)
      if (weight === 1) entry.hijau += 1
      else if (weight === 2) entry.kuning += 1
      else if (weight === 3) entry.merah += 1
      entry.load += weight >= 1 && weight <= 3 ? weight : 0
      entry.total += 1
      map.set(row.tanggal, entry)
    })
    return map
  }, [activity])

  const chartData = useMemo(() => {
    const dayFormat = new Intl.DateTimeFormat('id-ID', range === 7
      ? { weekday: 'short' }
      : { day: 'numeric', month: 'short' })
    return createDays(range).map((date) => {
      const entry = dailyMap.get(date) || { hijau: 0, kuning: 0, merah: 0, total: 0 }
      return {
        label: dayFormat.format(new Date(`${date}T12:00:00`)),
        tanggal: date,
        hijau: entry.hijau,
        kuning: entry.kuning,
        merah: entry.merah,
        total: entry.total,
      }
    })
  }, [dailyMap, range])

  const rangeTotal = chartData.reduce((sum, day) => sum + day.total, 0)
  const rangeAverage = rangeTotal / range

  const sparkCount = useMemo(
    () => createDays(30).map((date) => ({ v: dailyMap.get(date)?.total || 0 })),
    [dailyMap],
  )
  const sparkLoad = useMemo(
    () => createDays(30).map((date) => ({ v: dailyMap.get(date)?.load || 0 })),
    [dailyMap],
  )

  const weights = useMemo(() => activity.reduce((counts, row) => {
    const weight = Number(row.bobot)
    if (weight >= 1 && weight <= 3) counts[weight - 1] += 1
    return counts
  }, [0, 0, 0]), [activity])
  const totalWeight = weights.reduce((sum, count) => sum + count, 0)
  const loadScore = weights[0] + weights[1] * 2 + weights[2] * 3
  const donutData = [
    { name: 'Rendah', value: weights[0], color: COLOR.green },
    { name: 'Sedang', value: weights[1], color: COLOR.amber },
    { name: 'Tinggi', value: weights[2], color: COLOR.red },
  ]

  // Fallback ke daftar support agar cache riwayat lama tetap bisa ditampilkan.
  const workload = useMemo(() => {
    const map = new Map()
    const supportById = new Map(supports.map((support) => [Number(support.id), support.nama]))
    activity.forEach((row) => {
      const name = row.support_nama || row.nama_support || supportById.get(Number(row.user_id))
      if (!name) return
      const entry = map.get(name) || { name, count: 0, load: 0 }
      entry.count += 1
      entry.load += Number(row.bobot) || 0
      map.set(name, entry)
    })
    const all = [...map.values()].sort((a, b) => b.load - a.load)
    const spread = all.length > 1 ? all[0].load - all[all.length - 1].load : 0
    return { top: all.slice(0, 6), maxLoad: all[0]?.load || 0, spread, size: all.length }
  }, [activity, supports])

  const latestDate = latestRows[0]?.tanggal
  const openKendalaCount = kendalaRows.filter((row) => row.status !== 'selesai').length
  const activeShareCount = new Set(shareLinks.map((share) => share.id)).size

  const stats = [
    { label: 'Support aktif', value: supports.length, detail: 'Siap dijadwalkan', source: 'supports', icon: 'users', tone: 'blue' },
    { label: 'Rumah sakit', value: hospitals.length, detail: 'Terdaftar dan aktif', source: 'hospitals', icon: 'hospital', tone: 'green' },
    { label: 'Wilayah', value: regions.length, detail: 'Cakupan penjadwalan', source: 'regions', icon: 'map', tone: 'indigo' },
    { label: 'Jaga terbaru', value: latestRows.length, detail: latestDate ? formatTanggal(latestDate) : 'Belum ada riwayat', source: 'recent', icon: 'clock', tone: 'teal' },
    { label: 'Jaga 30 hari', value: activity.length, detail: 'Penugasan tercatat', source: 'activity', icon: 'calendar', tone: 'purple', spark: sparkCount, color: '#7c3aed' },
    { label: 'Skor beban', value: loadScore, detail: 'Jumlah bobot 30 hari', source: 'activity', icon: 'bars', tone: 'amber', spark: sparkLoad, color: COLOR.amber },
    { label: 'Kendala terbuka', value: openKendalaCount, detail: 'Belum berstatus selesai', source: 'kendala', icon: 'alert', tone: openKendalaCount ? 'red' : 'green' },
    { label: 'Tautan aktif', value: activeShareCount, detail: 'Tautan jadwal berlaku', source: 'shares', icon: 'link', tone: 'blue' },
  ]

  const quickActions = [
    { label: 'Kocok Jaga V1', icon: 'dice', to: '/kocok' },
    { label: 'Kocok Jaga V2', icon: 'users', to: '/kocok-v2' },
    { label: 'Kendala RS', icon: 'alert', to: '/kendala-rs' },
    { label: 'Master RS', icon: 'hospital', to: '/rumah-sakit' },
    { label: 'Riwayat', icon: 'list', to: '/riwayat' },
    { label: 'Statistik', icon: 'bars', to: '/statistik' },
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

  const activityFeed = latestRows.slice(0, 5).map((row) => ({
    id: row.id,
    rs: row.rs_nama,
    support: row.support_nama,
    meta: `${formatTanggal(row.tanggal)}, bobot ${row.bobot}`,
    avatar: initials(row.support_nama),
  }))

  const today = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(new Date())

  const val = (stat) => {
    if (loading) return <span className="dx-skel" />
    return loadErrors[stat.source] ? '—' : stat.value
  }

  return (
    <div className="dx">
      <style>{css}</style>

      <header className="dx-hero">
        <svg className="dx-pulse" viewBox="0 0 600 120" preserveAspectRatio="none" aria-hidden="true">
          <polyline points="0,70 120,70 150,70 168,26 190,108 210,48 226,70 360,70 392,70 410,34 430,100 448,70 600,70" />
        </svg>
        <div className="dx-hero-main">
          <p className="dx-hero-date">{today}</p>
          <h1>{greeting()}, ini kondisi jaga support hari ini</h1>
          <p className="dx-hero-sum">
            {loading
              ? 'Memuat ringkasan...'
              : `${activity.length} penugasan tercatat dalam 30 hari terakhir dan ${openKendalaCount} kendala RS masih terbuka.`}
          </p>
          {/* <div className="dx-hero-cta">
            <Link className="dx-btn dx-btn-light" to="/kocok"><Icon name="plus" size={16} /> Kocok jadwal</Link>
            <Link className="dx-btn dx-btn-ghost" to="/riwayat">Lihat semua riwayat</Link>
            <Link className="dx-btn dx-btn-ghost" to="/panduan-penanganan">Panduan penanganan</Link>
          </div> */}
        </div>
        <nav className="dx-actions" aria-label="Tindakan cepat">
          {quickActions.map((action) => (
            <Link key={action.label} to={action.to} className="dx-action">
              <Icon name={action.icon} size={18} />
              <span>{action.label}</span>
            </Link>
          ))}
        </nav>
      </header>

      {error && (
        <div className="dx-error" role="alert">
          <span>Data dashboard gagal dimuat: {error}</span>
          <button
            type="button"
            onClick={() => {
              setLoading(true)
              setLoadAttempt((attempt) => attempt + 1)
            }}
          >
            Coba lagi
          </button>
        </div>
      )}

      <section className="dx-kpis" aria-label="Ringkasan data">
        {stats.map((stat) => (
          <article key={stat.label} className={`dx-kpi tone-${stat.tone}`}>
            <div className="dx-kpi-top">
              <span className="dx-kpi-icon"><Icon name={stat.icon} /></span>
              <span className="dx-kpi-label">{stat.label}</span>
            </div>
            <p className="dx-kpi-value">{val(stat)}</p>
            <p className="dx-kpi-detail">{stat.detail}</p>
            {stat.spark && !loading && !loadErrors[stat.source] && (
              <Sparkline data={stat.spark} color={stat.color} id={stat.icon} />
            )}
          </article>
        ))}
      </section>

      <section className="dx-split">
        <article className="dx-panel">
          <div className="dx-panel-head">
            <div>
              <h2>Aktivitas jaga</h2>
              <p>
                {loading || loadErrors.activity
                  ? 'Penugasan per hari menurut tingkat beban'
                  : `${rangeTotal} penugasan, rata-rata ${rangeAverage.toFixed(1).replace('.', ',')} per hari`}
              </p>
            </div>
            <div className="dx-seg" role="group" aria-label="Rentang waktu">
              {RANGES.map((days) => (
                <button
                  key={days}
                  type="button"
                  className={range === days ? 'on' : ''}
                  aria-pressed={range === days}
                  onClick={() => setRange(days)}
                >
                  {days} hari
                </button>
              ))}
            </div>
          </div>
          <div className="dx-chart">
            {loading ? (
              <div className="dx-empty">Memuat aktivitas...</div>
            ) : loadErrors.activity ? (
              <div className="dx-empty">Aktivitas tidak dapat dimuat.</div>
            ) : rangeTotal ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                  <defs>
                    {[['g', COLOR.green], ['y', COLOR.amber], ['r', COLOR.red]].map(([key, color]) => (
                      <linearGradient key={key} id={`area-${key}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={color} stopOpacity={0.55} />
                        <stop offset="100%" stopColor={color} stopOpacity={0.08} />
                      </linearGradient>
                    ))}
                  </defs>
                  <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="var(--line)" />
                  <XAxis dataKey="label" axisLine={false} tickLine={false} minTickGap={18} tick={{ fill: 'var(--mute)', fontSize: 12 }} />
                  <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: 'var(--mute)', fontSize: 12 }} />
                  <Tooltip content={<ChartTip />} cursor={{ stroke: '#0f8f94', strokeDasharray: '4 4' }} />
                  <Area type="monotone" dataKey="hijau" stackId="a" stroke={COLOR.green} strokeWidth={2} fill="url(#area-g)" />
                  <Area type="monotone" dataKey="kuning" stackId="a" stroke={COLOR.amber} strokeWidth={2} fill="url(#area-y)" />
                  <Area type="monotone" dataKey="merah" stackId="a" stroke={COLOR.red} strokeWidth={2} fill="url(#area-r)" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="dx-empty">Belum ada aktivitas jaga dalam {range} hari terakhir.</div>
            )}
          </div>
        </article>

        <article className="dx-panel">
          <div className="dx-panel-head">
            <div>
              <h2>Distribusi beban</h2>
              <p>Bobot penugasan 30 hari terakhir</p>
            </div>
          </div>
          {loading ? (
            <div className="dx-empty">Memuat distribusi...</div>
          ) : loadErrors.activity ? (
            <div className="dx-empty">Distribusi beban tidak dapat dimuat.</div>
          ) : totalWeight ? (
            <>
              <div className="dx-donut">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      innerRadius="68%"
                      outerRadius="92%"
                      paddingAngle={3}
                      cornerRadius={6}
                      stroke="none"
                    >
                      {donutData.map((item) => <Cell key={item.name} fill={item.color} />)}
                    </Pie>
                    <Tooltip formatter={(value, name) => [`${value} penugasan`, name]} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="dx-donut-center">
                  <strong>{totalWeight}</strong>
                  <span>penugasan</span>
                </div>
              </div>
              <ul className="dx-legend">
                {donutData.map((item) => (
                  <li key={item.name}>
                    <i style={{ background: item.color }} />
                    <span>{item.name}</span>
                    <b>{item.value}</b>
                    <em>{Math.round((item.value / totalWeight) * 100)}%</em>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="dx-empty">Belum ada penugasan berbobot.</div>
          )}
        </article>
      </section>

      <section className="dx-split dx-split-even">
        <article className="dx-panel">
          <div className="dx-panel-head">
            <div>
              <h2>Beban per support</h2>
              <p>
                {workload.size > 1
                  ? `Selisih beban tertinggi dan terendah: ${workload.spread}`
                  : 'Total bobot penugasan 30 hari terakhir'}
              </p>
            </div>
          </div>
          {loading ? (
            <div className="dx-empty">Memuat beban support...</div>
          ) : loadErrors.activity ? (
            <div className="dx-empty">Beban support tidak dapat dimuat.</div>
          ) : workload.top.length ? (
            <ul className="dx-board">
              {workload.top.map((item) => (
                <li key={item.name}>
                  <span className="dx-avatar">{initials(item.name)}</span>
                  <div className="dx-board-body">
                    <div className="dx-board-line">
                      <strong>{item.name}</strong>
                      <span>{item.count} jaga, beban {item.load}</span>
                    </div>
                    <div className="dx-track">
                      <span style={{ width: `${workload.maxLoad ? (item.load / workload.maxLoad) * 100 : 0}%` }} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="dx-empty">Nama support belum tersedia pada data aktivitas.</div>
          )}
        </article>

        <article className="dx-panel">
          <div className="dx-panel-head">
            <div>
              <h2>Aktivitas terkini</h2>
              <p>{latestDate ? `Penugasan tanggal ${formatTanggal(latestDate)}` : 'Penugasan terbaru'}</p>
            </div>
            <Link className="dx-link" to="/riwayat">Semua riwayat</Link>
          </div>
          {loading ? (
            <div className="dx-empty">Memuat aktivitas...</div>
          ) : loadErrors.recent ? (
            <div className="dx-empty">Aktivitas terkini tidak dapat dimuat.</div>
          ) : activityFeed.length ? (
            <ol className="dx-feed">
              {activityFeed.map((item, index) => (
                <li key={item.id ?? index}>
                  <span className="dx-avatar">{item.avatar}</span>
                  <div>
                    <p><strong>{item.rs}</strong> dijaga oleh {item.support}</p>
                    <small>{item.meta}</small>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <div className="dx-empty">Belum ada aktivitas jaga terbaru. Mulai pengocokan untuk membuat penugasan pertama.</div>
          )}
        </article>
      </section>

      <section className="dx-panel">
        <div className="dx-panel-head">
          <div>
            <h2>Jaga terbaru</h2>
            <p>Daftar rumah sakit dan support pada tanggal jaga terakhir</p>
          </div>
          <Link className="dx-link" to="/riwayat">Semua riwayat</Link>
        </div>
        {loading ? (
          <div className="dx-empty">Memuat riwayat...</div>
        ) : loadErrors.recent ? (
          <div className="dx-empty">Riwayat terbaru tidak dapat dimuat.</div>
        ) : latestRows.length ? (
          <div className="dx-table-wrap">
            <table className="dx-table">
              <thead>
                <tr><th>Rumah sakit</th><th>Support</th><th>Keramaian</th><th>Bobot</th></tr>
              </thead>
              <tbody>
                {latestPagination.rows.map((row) => (
                  <tr key={row.id}>
                    <td><strong>{row.rs_nama}</strong><small>{row.iprs}</small></td>
                    <td>
                      <span className="dx-person">
                        <span className="dx-avatar sm">{initials(row.support_nama)}</span>
                        {row.support_nama}
                      </span>
                    </td>
                    <td><BadgeKeramaian value={row.tingkat_keramaian_grup} /></td>
                    <td><span className={`dx-weight w${row.bobot}`}>{row.bobot}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination pagination={latestPagination} />
          </div>
        ) : (
          <div className="dx-empty">Belum ada riwayat jaga. Mulai pengocokan untuk membuat penugasan pertama.</div>
        )}
      </section>

      <section className="dx-panel">
        <div className="dx-panel-head">
          <div>
            <h2>Link bagikan jadwal aktif</h2>
            <p>Dikelompokkan berdasarkan wilayah rumah sakit yang tercakup</p>
          </div>
          <Link className="dx-link" to="/kocok">Buat tautan jadwal</Link>
        </div>
        {loading ? (
          <div className="dx-empty">Memuat tautan jadwal...</div>
        ) : loadErrors.shares ? (
          <div className="dx-empty" role="alert">Tautan jadwal tidak dapat dimuat: {loadErrors.shares}</div>
        ) : shareGroups.length ? (
          <div className="dx-share-groups">
            {shareGroups.map((group) => (
              <section key={group.name} aria-label={`Tautan jadwal wilayah ${group.name}`}>
                <h3>{group.name}</h3>
                <div className="dx-share-grid">
                  {group.shares.map((share) => {
                    const url = shareUrl(share.token)
                    const copied = copiedShareId === share.id
                    return (
                      <article key={`${group.name}-${share.id}`} className="dx-share">
                        <div className="dx-share-top">
                          <div>
                            <strong>
                              {share.version === 'v2' ? 'Kocok Jaga V2' : 'Kocok Jaga V1'}, {formatTanggal(share.tanggal)}
                            </strong>
                            <small>Shift {share.shift_nama || 'belum ditentukan'}, {share.jumlah_rs} RS</small>
                          </div>
                          <span className="dx-chip">s.d. {formatWaktu(share.expires_at)}</span>
                        </div>
                        <a href={url} target="_blank" rel="noopener noreferrer">{url}</a>
                        <button type="button" className={copied ? 'done' : ''} onClick={() => copyShareUrl(share)}>
                          <Icon name={copied ? 'check' : 'copy'} size={15} />
                          {copied ? 'Tersalin' : 'Salin link'}
                        </button>
                      </article>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="dx-empty">Belum ada tautan jadwal aktif. Bagikan jadwal tersimpan melalui menu Kocok Jaga.</div>
        )}
        {copyError && <p className="dx-copy-error" role="alert">{copyError}</p>}
      </section>
    </div>
  )
}

const css = `
@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');
.dx{--ink:#0c2b30;--ink2:#14434a;--teal:#0f8f94;--mint:#7be0d0;--line:#e3eaec;--mute:#5d7378;--soft:#f3f7f7;--surface:#fff;--table-line:#eef3f3;--table-hover:#f8fbfb;--share-surface:#fcfefe;
  font-family:'Plus Jakarta Sans',system-ui,-apple-system,'Segoe UI',sans-serif;color:var(--ink);display:grid;gap:20px;font-variant-numeric:tabular-nums}
.dx *{box-sizing:border-box}
.dx h1,.dx h2,.dx h3,.dx p{margin:0}
.dx a{text-decoration:none;color:inherit}
.dx a:focus-visible,.dx button:focus-visible{outline:3px solid #7be0d0;outline-offset:2px}

/* Hero */
.dx-hero{position:relative;overflow:hidden;border-radius:24px;padding:32px;color:#fff;display:grid;grid-template-columns:1.2fr 1fr;gap:28px;align-items:center;
  background:radial-gradient(900px 340px at 85% -10%,rgba(123,224,208,.28),transparent 60%),linear-gradient(135deg,#0c2b30 0%,#14434a 100%)}
.dx-pulse{position:absolute;left:0;right:0;bottom:6px;width:100%;height:96px;opacity:.28;pointer-events:none}
.dx-pulse polyline{fill:none;stroke:#7be0d0;stroke-width:2.5;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke;stroke-dasharray:1400;stroke-dashoffset:1400;animation:dx-draw 2.4s ease-out .2s forwards}
@keyframes dx-draw{to{stroke-dashoffset:0}}
.dx-hero-main,.dx-actions{position:relative}
.dx-hero-date{font-size:13px;color:#a8d9d4;margin-bottom:10px}
.dx-hero h1{color:#fff;font-size:clamp(24px,3.2vw,34px);line-height:1.15;font-weight:800;letter-spacing:-.02em;max-width:18ch}
.dx-hero-sum{margin-top:12px!important;color:#cfe8e5;font-size:15px;line-height:1.55;max-width:46ch}
.dx-hero-cta{display:flex;flex-wrap:wrap;gap:10px;margin-top:22px}
.dx-btn{display:inline-flex;align-items:center;gap:8px;padding:11px 18px;border-radius:12px;font-size:14px;font-weight:700;transition:transform .15s,background .15s}
.dx-btn-light{background:#fff;color:var(--ink)}
.dx-btn-light:hover{background:#e6fbf7}
.dx-btn-ghost{border:1px solid rgba(255,255,255,.28);color:#fff}
.dx-btn-ghost:hover{background:rgba(255,255,255,.1)}
.dx-actions{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.dx-action{display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:14px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);font-size:13px;font-weight:600;transition:background .15s,transform .15s}
.dx-action:hover{background:rgba(255,255,255,.18);transform:translateY(-2px)}
.dx-action svg{color:var(--mint)}

/* Error */
.dx-error{display:flex;gap:12px;justify-content:space-between;align-items:center;padding:12px 16px;border-radius:12px;background:#fff1f1;border:1px solid #f6c7c9;color:#9b1c22;font-size:14px}
.dx-error button{border:0;background:#9b1c22;color:#fff;border-radius:8px;padding:6px 12px;font-weight:700;cursor:pointer;font-family:inherit}

/* KPI */
.dx-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
.dx-kpi{position:relative;overflow:hidden;background:var(--surface);border:1px solid var(--line);border-radius:18px;padding:18px;display:flex;flex-direction:column;min-height:148px}
.dx-kpi-top{display:flex;align-items:center;gap:10px}
.dx-kpi-icon{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:var(--tb);color:var(--t)}
.dx-kpi-label{font-size:13px;font-weight:600;color:var(--mute)}
.dx-kpi-value{font-size:34px;font-weight:800;letter-spacing:-.03em;margin-top:14px!important;line-height:1}
.dx-kpi-detail{font-size:12.5px;color:var(--mute);margin-top:6px!important}
.dx-spark{position:absolute;left:0;right:0;bottom:0;height:46px;opacity:.9}
.dx-skel{display:inline-block;width:56px;height:30px;border-radius:8px;background:linear-gradient(90deg,#eef3f3,#f8fbfb,#eef3f3);background-size:200% 100%;animation:dx-shim 1.2s linear infinite}
@keyframes dx-shim{to{background-position:-200% 0}}
.tone-blue{--t:#2563eb;--tb:#e8f0fe}.tone-green{--t:#16a34a;--tb:#e3f6ea}.tone-indigo{--t:#4f46e5;--tb:#ebeafd}
.tone-purple{--t:#7c3aed;--tb:#f0e8fe}.tone-amber{--t:#d97706;--tb:#fdf1dc}.tone-teal{--t:#0f8f94;--tb:#dff4f4}.tone-red{--t:#e5484d;--tb:#fde8e8}

/* Panels */
.dx-split{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:20px}
.dx-split-even{grid-template-columns:repeat(2,minmax(0,1fr))}
.dx-panel{background:var(--surface);border:1px solid var(--line);border-radius:20px;padding:22px;min-width:0}
.dx-panel-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:16px}
.dx-panel h2{font-size:17px;font-weight:800;letter-spacing:-.01em}
.dx-panel-head p{font-size:13px;color:var(--mute);margin-top:4px!important}
.dx-link{font-size:13px;font-weight:700;color:var(--teal);padding:6px 2px}
.dx-link:hover{text-decoration:underline}
.dx-seg{display:inline-flex;background:var(--soft);border-radius:12px;padding:3px}
.dx-seg button{border:0;background:transparent;font-family:inherit;font-size:12.5px;font-weight:700;color:var(--mute);padding:7px 12px;border-radius:9px;cursor:pointer}
.dx-seg button.on{background:var(--surface);color:var(--ink);box-shadow:0 1px 3px rgba(12,43,48,.14)}
.dx-chart{height:290px}
.dx-empty{display:grid;place-items:center;text-align:center;min-height:140px;height:100%;padding:16px;border:1px dashed var(--line);border-radius:14px;color:var(--mute);font-size:14px;background:var(--soft)}
.dx-tip{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:10px 12px;box-shadow:0 8px 24px rgba(12,43,48,.14);display:grid;gap:4px;font-size:12.5px;min-width:150px}
.dx-tip span{display:flex;align-items:center;gap:6px;color:var(--mute)}
.dx-tip span b{margin-left:auto;color:var(--ink)}
.dx-tip i{width:8px;height:8px;border-radius:50%}
.dx-tip em{font-style:normal;font-weight:700;border-top:1px solid var(--line);padding-top:6px;margin-top:2px}

/* Donut */
.dx-donut{position:relative;height:200px}
.dx-donut-center{position:absolute;inset:0;display:grid;place-content:center;text-align:center;pointer-events:none}
.dx-donut-center strong{font-size:30px;font-weight:800;line-height:1;letter-spacing:-.03em}
.dx-donut-center span{font-size:12px;color:var(--mute);margin-top:4px}
.dx-legend{list-style:none;margin:14px 0 0;padding:0;display:grid;gap:10px}
.dx-legend li{display:flex;align-items:center;gap:10px;font-size:13.5px}
.dx-legend i{width:10px;height:10px;border-radius:50%}
.dx-legend b{margin-left:auto}
.dx-legend em{font-style:normal;color:var(--mute);width:38px;text-align:right}

/* Leaderboard & feed */
.dx-avatar{flex:none;width:38px;height:38px;border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:800;color:#fff;background:linear-gradient(135deg,#0f8f94,#14434a)}
.dx-avatar.sm{width:28px;height:28px;font-size:10.5px}
.dx-board,.dx-feed{list-style:none;margin:0;padding:0;display:grid;gap:14px}
.dx-board li,.dx-feed li{display:flex;gap:12px;align-items:center}
.dx-board-body{flex:1;min-width:0}
.dx-board-line{display:flex;justify-content:space-between;gap:10px;font-size:13.5px;margin-bottom:6px}
.dx-board-line span{color:var(--mute);font-size:12.5px;white-space:nowrap}
.dx-track{height:8px;border-radius:99px;background:var(--soft);overflow:hidden}
.dx-track span{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#0f8f94,#7be0d0)}
.dx-feed li{align-items:flex-start}
.dx-feed p{font-size:14px;line-height:1.45}
.dx-feed small{color:var(--mute);font-size:12.5px}

/* Table */
.dx-table-wrap{overflow-x:auto}
.dx-table{width:100%;border-collapse:collapse;font-size:14px}
.dx-table th{text-align:left;font-size:12.5px;font-weight:700;color:var(--mute);padding:10px 12px;border-bottom:1px solid var(--line);white-space:nowrap}
.dx-table td{padding:12px;border-bottom:1px solid var(--table-line);vertical-align:middle}
.dx-table tbody tr:hover{background:var(--table-hover)}
.dx-table small{display:block;color:var(--mute);font-size:12px;margin-top:2px}
.dx-person{display:inline-flex;align-items:center;gap:10px}
.dx-weight{display:inline-grid;place-items:center;min-width:28px;height:28px;border-radius:8px;font-weight:800;font-size:13px;background:var(--soft)}
.dx-weight.w1{background:#e3f6ea;color:#15803d}.dx-weight.w2{background:#fdf1dc;color:#b45309}.dx-weight.w3{background:#fde8e8;color:#c0262c}

/* Share */
.dx-share-groups{display:grid;gap:22px}
.dx-share-groups h3{font-size:14px;font-weight:800;margin-bottom:10px}
.dx-share-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.dx-share{border:1px solid var(--line);border-radius:16px;padding:16px;display:grid;gap:10px;background:var(--share-surface)}
.dx-share-top{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}
.dx-share-top strong{display:block;font-size:14px}
.dx-share-top small{color:var(--mute);font-size:12.5px}
.dx-chip{font-size:11.5px;font-weight:700;color:#0b6b70;background:#dff4f4;border-radius:99px;padding:4px 10px;white-space:nowrap}
.dx-share a{font-size:12px;color:var(--teal);word-break:break-all;text-decoration:underline;text-underline-offset:2px}
.dx-share button{justify-self:start;display:inline-flex;align-items:center;gap:7px;border:1px solid var(--line);background:var(--surface);border-radius:10px;padding:8px 14px;font-family:inherit;font-size:13px;font-weight:700;cursor:pointer;color:var(--ink);transition:background .15s}
.dx-share button:hover{background:var(--soft)}
.dx-share button.done{background:#e3f6ea;border-color:#b6e3c5;color:#15803d}
.dx-copy-error{margin-top:12px!important;color:#b42318;font-size:13px}

/* Responsif */
.dw-app[data-theme="dark"] .dx{--ink:#dce8e5;--ink2:#cfe3e0;--line:#324441;--mute:#9aafaa;--soft:#202f2d;--surface:#1a2725;--table-line:#324441;--table-hover:#253633;--share-surface:#202f2d}
@media (max-width:1100px){.dx-kpis{grid-template-columns:repeat(2,1fr)}.dx-hero{grid-template-columns:1fr}}
@media (max-width:980px){.dx-split,.dx-split-even,.dx-share-grid{grid-template-columns:1fr}}
@media (max-width:520px){.dx-hero{padding:22px}.dx-actions{grid-template-columns:repeat(2,1fr)}.dx-kpis{gap:10px}.dx-kpi{padding:14px}.dx-kpi-value{font-size:28px}}
@media (prefers-reduced-motion:reduce){.dx-pulse polyline{animation:none;stroke-dashoffset:0}.dx-skel{animation:none}.dx-action,.dx-btn{transition:none}}
`