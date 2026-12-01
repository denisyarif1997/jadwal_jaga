import { NavLink, Outlet } from 'react-router-dom'
import { useDb } from '../context/DbContext'

const links = [
  ['/', '01', 'Kocok Jaga'],
  ['/rumah-sakit', '02', 'Rumah Sakit'],
  ['/wilayah', '03', 'Wilayah'],
  ['/user', '04', 'User Support'],
  ['/riwayat', '05', 'Riwayat'],
  ['/statistik', '06', 'Statistik'],
  ['/backup', '07', 'Backup'],
]

export default function Layout() {
  const { logout } = useDb()
  const signOut = async () => {
    try {
      await logout()
    } catch (error) {
      window.alert(error.message)
    }
  }

  return (
    <div className="app-shell min-h-screen md:flex">
      <aside className="sidebar hidden w-[238px] shrink-0 md:flex md:flex-col">
        <div className="brand">
          <div className="brand-mark">PJ</div>
          <div>
            <h1>PIC Jaga</h1>
            <p>Support Rumah Sakit</p>
          </div>
        </div>
        <nav className="sidebar-nav">
          {links.map(([to, icon, label]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <span className="nav-number">{icon}</span>
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-status">
          <span className="status-dot" />
          <div><small>Database</small><strong>Turso aktif</strong></div>
          <button className="btn-link ml-auto" onClick={signOut}>Keluar</button>
        </div>
      </aside>
      <main className="main-area min-w-0 flex-1 pb-24 md:pb-0">
        <div className="mobile-brand md:hidden">
          <div className="brand-mark">PJ</div>
          <strong>PIC Jaga Support</strong>
          <button className="btn-link ml-auto" onClick={signOut}>Keluar</button>
        </div>
        <div className="content-wrap mx-auto max-w-6xl p-4 md:p-8 lg:px-10">
          <Outlet />
        </div>
      </main>
      <nav className="mobile-nav fixed inset-x-0 bottom-0 z-40 grid grid-cols-7 md:hidden">
        {links.map(([to, icon, label]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}>
            <span>{icon}</span>
            <small>{label.replace('Rumah Sakit', 'RS').replace('User Support', 'User').replace('Statistik', 'Stats')}</small>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
