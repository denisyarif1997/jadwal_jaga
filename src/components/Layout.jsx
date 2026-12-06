import { useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useDb } from '../context/DbContext'
import { repo } from '../db/repo'
import './Layout.css'

/* Ikon SVG inline (gantikan emoji). Titik kecil digambar sebagai path "h.01". */
const ICONS = {
  home: ['M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],
  dice: ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M8 8h.01', 'M16 8h.01', 'M8 16h.01', 'M16 16h.01', 'M12 12h.01'],
  hospital: ['M4 21V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16', 'M2 21h20', 'M12 8v6', 'M9 11h6'],
  map: ['M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z', 'M9 4v14', 'M15 6v14'],
  users: ['M16 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1', 'M9.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M21 20v-1a4 4 0 0 0-3-3.9', 'M16 4.1a3.5 3.5 0 0 1 0 6.8'],
  shield: ['M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6z', 'M9 12l2 2 4-4'],
  bookmark: ['M6 4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18l-6-4-6 4z'],
  note: ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M7 8h10', 'M7 12h10', 'M7 16h6'],
  help: ['M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3', 'M12 17h.01', 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z'],
  history: ['M3 12a9 9 0 1 0 3-6.7L3 8', 'M3 3v5h5', 'M12 7v5l3 2'],
  chart: ['M4 20V10', 'M10 20V4', 'M16 20v-7', 'M22 20H2'],
  activity: ['M3 12h4l3-9 4 18 3-9h4'],
  database: ['M12 8c4.4 0 8-1.3 8-3s-3.6-3-8-3-8 1.3-8 3 3.6 3 8 3z', 'M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5', 'M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3'],
  search: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'm21 21-4.3-4.3'],
  logout: ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'M16 17l5-5-5-5', 'M21 12H9'],
  panel: ['M3 5h18v14H3z', 'M9 5v14'],
  more: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
  report: ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z', 'M14 2v6h6', 'M8 13h8', 'M8 17h8', 'M8 9h2'],
  moon: ['M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13z'],
  sun: ['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M12 2v2', 'M12 20v2', 'm4.93 4.93 1.42 1.42', 'm17.65 17.65 1.42 1.42', 'M2 12h2', 'M20 12h2', 'm6.35 17.65-1.42 1.42', 'm19.07 4.93-1.42 1.42'],
}

function Icon({ name }) {
  return (
    <svg className="dw-icon" viewBox="0 0 24 24" aria-hidden="true">
      {ICONS[name].map((d) => <path key={d} d={d} />)}
    </svg>
  )
}

/* Satu sumber data untuk sidebar, tab mobile, judul halaman, dan pencarian cepat. */
const PAGES = [
  { to: '/', label: 'Dashboard', short: 'Beranda', icon: 'home', group: 'Menu utama', tab: true },
  { to: '/kocok', label: 'Kocok jaga', short: 'Kocok', icon: 'dice', group: 'Menu utama', tab: true },
  { to: '/kocok-v2', label: 'Kocok jaga V2', icon: 'dice', group: 'Menu utama' },
  { to: '/rumah-sakit', label: 'Rumah sakit', icon: 'hospital', group: 'Data master' },
  { to: '/wilayah', label: 'Wilayah', icon: 'map', group: 'Data master' },
  { to: '/shift', label: 'Shift', icon: 'activity', group: 'Data master' },
  { to: '/user', label: 'User support', icon: 'users', group: 'Data master' },
  { to: '/manajemen-user', label: 'Manajemen user', icon: 'shield', group: 'Data master' },
  { to: '/bookmark', label: 'Bookmark', icon: 'bookmark', group: 'Data master' },
  { to: '/kendala-rs', label: 'Kendala / Operan Shift', icon: 'note', group: 'Operasional' },
  { to: '/panduan-penanganan', label: 'Panduan Penanganan', icon: 'help', group: 'Operasional' },
  { to: '/riwayat', label: 'Riwayat jaga', short: 'Riwayat', icon: 'history', group: 'Laporan', tab: true },
  { to: '/statistik', label: 'Statistik', icon: 'chart', group: 'Laporan', tab: true },
  { to: '/laporan-bulanan', label: 'Laporan bulanan', icon: 'report', group: 'Laporan' },
  { to: '/laporan-dispatcher-resolver', label: 'Laporan D/R', icon: 'report', group: 'Laporan' },
  // { to: '/backup', label: 'Backup data', short: 'Backup', icon: 'database', group: 'Sistem' },
]
const GROUPS = [...new Set(PAGES.map((p) => p.group))]

const clockFmt = {
  time: new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' }),
  date: new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' }),
}

function DutyClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15000)
    return () => clearInterval(id)
  }, [])
  return (
    <div className="dw-clock" title="Waktu server jaga (WIB)">
      <i aria-hidden="true" />
      <span>{clockFmt.time.format(now).replace(':', '.')} WIB</span>
      <em>{clockFmt.date.format(now)}</em>
    </div>
  )
}

function QuickJump({ items, onClose, onPick }) {
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const [hospitals, setHospitals] = useState([])
  const [hospitalLoading, setHospitalLoading] = useState(true)
  const [hospitalError, setHospitalError] = useState('')
  const inputRef = useRef(null)

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    const pageResults = q
      ? items.filter((i) => i.label.toLowerCase().includes(q) || i.group.toLowerCase().includes(q))
      : items
    const hospitalResults = q
      ? hospitals
        .filter((hospital) => String(hospital.nama || '').toLowerCase().includes(q))
        .slice(0, 20)
        .map((hospital) => ({
          type: 'hospital',
          id: hospital.id,
          label: hospital.nama,
          group: 'Rumah sakit',
          icon: 'hospital',
        }))
      : []
    return [...pageResults, ...hospitalResults]
  }, [hospitals, items, query])

  useEffect(() => {
    let alive = true
    repo.rumahSakit()
      .then((rows) => {
        if (alive) setHospitals(rows)
      })
      .catch((error) => {
        if (alive) setHospitalError(error.message)
      })
      .finally(() => {
        if (alive) setHospitalLoading(false)
      })
    return () => { alive = false }
  }, [])
  useEffect(() => inputRef.current?.focus(), [])
  useEffect(() => setCursor(0), [query])

  const onKeyDown = (e) => {
    if (e.key === 'Escape') onClose()
    else if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(c + 1, results.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)) }
    else if (e.key === 'Enter' && results[cursor]) onPick(results[cursor])
  }

  return (
    <div className="dw-scrim" onMouseDown={onClose}>
      <div className="dw-palette" role="dialog" aria-modal="true" aria-label="Cari halaman atau rumah sakit" onMouseDown={(e) => e.stopPropagation()} onKeyDown={onKeyDown}>
        <div className="dw-palette-input">
          <Icon name="search" />
          <input ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ketik nama halaman atau rumah sakit" aria-label="Cari halaman atau rumah sakit" />
        </div>
        <div className="dw-results">
          {query.trim() && hospitalError && <p className="dw-empty" role="alert">Daftar rumah sakit gagal dimuat: {hospitalError}</p>}
          {query.trim() && hospitalLoading && <p className="dw-empty">Memuat daftar rumah sakit...</p>}
          {results.length === 0 && !hospitalLoading && !hospitalError && <p className="dw-empty">Tidak ada halaman atau rumah sakit yang cocok dengan “{query}”.</p>}
          {results.map((item, i) => (
            <button key={item.type === 'hospital' ? `hospital-${item.id}` : `page-${item.to}`} className={`dw-result ${i === cursor ? 'is-on' : ''}`} onMouseEnter={() => setCursor(i)} onClick={() => onPick(item)}>
              <Icon name={item.icon} />
              {item.label}
              <small>{item.group}</small>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

export default function Layout() {
  const { logout, offlineMode } = useDb()
  const location = useLocation()
  const navigate = useNavigate()
  const [cacheWarning, setCacheWarning] = useState(null)
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('dw-theme') === 'dark' ? 'dark' : 'light' } catch { return 'light' }
  })

  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('dw-sidebar') === '1' } catch { return false }
  })
  const [sidebarHovered, setSidebarHovered] = useState(false)
  const [jumpOpen, setJumpOpen] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.style.colorScheme = theme
    try { localStorage.setItem('dw-theme', theme) } catch { /* abaikan */ }
  }, [theme])

  useEffect(() => {
    const showCacheWarning = (event) => setCacheWarning(event.detail || {})
    const clearCacheWarning = () => setCacheWarning(null)
    window.addEventListener('jaga-cache-fallback', showCacheWarning)
    window.addEventListener('jaga-cache-refresh', clearCacheWarning)
    return () => {
      window.removeEventListener('jaga-cache-fallback', showCacheWarning)
      window.removeEventListener('jaga-cache-refresh', clearCacheWarning)
    }
  }, [])

  const toggleSidebar = () => {
    setCollapsed((c) => {
      try { localStorage.setItem('dw-sidebar', c ? '0' : '1') } catch { /* abaikan */ }
      return !c
    })
  }

  // Ctrl/Cmd + K membuka pencarian cepat
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setJumpOpen((o) => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Tutup panel mobile setiap pindah halaman
  useEffect(() => setSheetOpen(false), [location.pathname])

  const signOut = async () => {
    if (!window.confirm('Keluar dari Deni-Workspace?')) return
    try {
      await logout()
    } catch (error) {
      window.alert(error.message)
    }
  }

  const root = location.pathname === '/' ? '/' : `/${location.pathname.split('/')[1]}`
  const current = PAGES.find((p) => p.to === root) || PAGES[0]
  const tabs = PAGES.filter((p) => p.tab)
  const onMoreTab = !tabs.some((t) => t.to === root)

  const linkClass = ({ isActive }) => `dw-link ${isActive ? 'is-active' : ''}`
  const isCollapsed = collapsed && !sidebarHovered

  return (
    <div className={`dw-app ${isCollapsed ? 'is-collapsed' : ''}`} data-theme={theme}>
      <aside
        className="dw-side"
        aria-label="Navigasi utama"
        onMouseEnter={() => { if (collapsed) setSidebarHovered(true) }}
        onMouseLeave={() => setSidebarHovered(false)}
      >
        <div className="dw-brand">
          <div className="dw-logo">DW</div>
          <div className="dw-brand-text">
            <div className="dw-brand-name">Deni-Workspace</div>
            {/* <div className="dw-brand-sub">Jadwal jaga support</div> */}
          </div>
        </div>

        <nav className="dw-nav">
          {GROUPS.map((group) => (
            <div className="dw-group" key={group}>
              <span className="dw-group-title">{group}</span>
              {PAGES.filter((p) => p.group === group).map((p) => (
                <NavLink key={p.to} to={p.to} end={p.to === '/'} title={p.label} className={linkClass}>
                  <Icon name={p.icon} />
                  <span>{p.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className={`dw-db ${offlineMode ? 'is-offline' : ''}`}>
          <i aria-hidden="true" />
          <span>{offlineMode ? 'Mode baca saja' : 'Database Turso Aktif'}</span>
        </div>
      </aside>

      <div className="dw-main">
        <header className="dw-top">
          <button className="dw-btn dw-collapse" type="button" onClick={toggleSidebar} aria-label={collapsed ? 'Lebarkan sidebar' : 'Ciutkan sidebar'} title={collapsed ? 'Lebarkan sidebar' : 'Ciutkan sidebar'}>
            <Icon name="panel" />
          </button>
          <div className="dw-where">
            <strong>{current.label}</strong>
            <small>{current.group}</small>
          </div>

          <div className="dw-spacer" />

          <button className="dw-find" type="button" onClick={() => setJumpOpen(true)} aria-label="Cari halaman atau rumah sakit">
            <Icon name="search" />
            <span>Cari halaman Menu</span>
            <kbd>Ctrl K</kbd>
          </button>
          <button
            className="dw-btn dw-theme-toggle"
            type="button"
            onClick={() => setTheme((currentTheme) => currentTheme === 'dark' ? 'light' : 'dark')}
            aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            aria-pressed={theme === 'dark'}
            title={theme === 'dark' ? 'Mode terang' : 'Mode gelap'}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
          <DutyClock />
          <button className="dw-btn" type="button" onClick={signOut} aria-label="Keluar" title="Keluar">
            <Icon name="logout" />
          </button>
        </header>

        <main className="dw-content">
          {(offlineMode || cacheWarning) && (
            <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950" role="status">
              Mode baca saja aktif karena Turso tidak dapat diakses. Data yang ditampilkan dari cache perangkat mungkin sudah kedaluwarsa
              {cacheWarning.updatedAt
                ? ` (terakhir diperbarui ${new Intl.DateTimeFormat('id-ID', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    timeZone: 'Asia/Jakarta',
                  }).format(new Date(cacheWarning.updatedAt))} WIB).`
                : '.'}
              {' '}Perubahan data tidak dapat disimpan saat ini.
            </div>
          )}
          <div className="dw-page" key={location.pathname}>
            <Outlet />
          </div>
        </main>
      </div>

      <nav className="dw-tabs" aria-label="Navigasi bawah">
        {tabs.map((p) => (
          <NavLink key={p.to} to={p.to} end={p.to === '/'} className={({ isActive }) => `dw-tab ${isActive ? 'is-active' : ''}`}>
            <Icon name={p.icon} />
            {p.short || p.label}
          </NavLink>
        ))}
        <button type="button" className={`dw-tab ${onMoreTab || sheetOpen ? 'is-active' : ''}`} onClick={() => setSheetOpen(true)}>
          <Icon name="more" />
          Lainnya
        </button>
      </nav>

      {sheetOpen && (
        <div className="dw-sheet" onClick={() => setSheetOpen(false)}>
          <div className="dw-sheet-body" role="dialog" aria-label="Menu lainnya" onClick={(e) => e.stopPropagation()}>
            <div className="dw-grab" />
            {PAGES.filter((p) => !p.tab).map((p) => (
              <NavLink key={p.to} to={p.to} className={linkClass}>
                <Icon name={p.icon} />
                <span>{p.label}</span>
              </NavLink>
            ))}
            <button type="button" className="dw-link" style={{ width: '100%', background: 'none', border: 0, font: 'inherit', cursor: 'pointer' }} onClick={signOut}>
              <Icon name="logout" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      )}

      {jumpOpen && (
        <QuickJump
          items={PAGES}
          onClose={() => setJumpOpen(false)}
          onPick={(item) => {
            setJumpOpen(false)
            if (item.type === 'hospital') {
              navigate(`/rumah-sakit?search=${encodeURIComponent(item.label)}`)
            } else {
              navigate(item.to)
            }
          }}
        />
      )}
    </div>
  )
}
