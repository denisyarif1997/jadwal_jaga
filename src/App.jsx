import { HashRouter, Route, Routes } from 'react-router-dom'
import { DbProvider } from './context/DbContext'
import Layout from './components/Layout'
import SharedSchedule from './pages/SharedSchedule'
import Dashboard from './pages/Dashboard'
import Kocok from './pages/Kocok'
import KocokV2 from './pages/KocokV2'
import RumahSakit from './pages/RumahSakit'
import Wilayah from './pages/Wilayah'
import UserSupport from './pages/UserSupport'
import ManajemenUser from './pages/ManajemenUser'
import Bookmark from './pages/Bookmark'
import Riwayat from './pages/Riwayat'
import Statistik from './pages/Statistik'
import Backup from './pages/Backup'
import Shift from './pages/Shift'
import LaporanBulanan from './pages/LaporanBulanan'
import LaporanDispatcherResolver from './pages/LaporanDispatcherResolver'
import KendalaRS from './pages/KendalaRS'
import PanduanPenanganan from './pages/PanduanPenanganan'

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/bagikan/:token" element={<SharedSchedule />} />
        <Route element={<AuthenticatedLayout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/kocok" element={<Kocok />} />
          <Route path="/kocok-v2" element={<KocokV2 />} />
          <Route path="/rumah-sakit" element={<RumahSakit />} />
          <Route path="/wilayah" element={<Wilayah />} />
          <Route path="/shift" element={<Shift />} />
          <Route path="/user" element={<UserSupport />} />
          <Route path="/manajemen-user" element={<ManajemenUser />} />
          <Route path="/bookmark" element={<Bookmark />} />
          <Route path="/riwayat" element={<Riwayat />} />
          <Route path="/statistik" element={<Statistik />} />
          <Route path="/laporan-bulanan" element={<LaporanBulanan />} />
          <Route path="/laporan-dispatcher-resolver" element={<LaporanDispatcherResolver />} />
          <Route path="/kendala-rs" element={<KendalaRS />} />
          <Route path="/panduan-penanganan" element={<PanduanPenanganan />} />
          <Route path="/backup" element={<Backup />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}

function AuthenticatedLayout() {
  return (
    <DbProvider>
      <Layout />
    </DbProvider>
  )
}
