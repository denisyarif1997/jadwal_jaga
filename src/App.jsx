import { HashRouter, Route, Routes } from 'react-router-dom'
import { DbProvider } from './context/DbContext'
import Layout from './components/Layout'
import Kocok from './pages/Kocok'
import RumahSakit from './pages/RumahSakit'
import Wilayah from './pages/Wilayah'
import UserSupport from './pages/UserSupport'
import Riwayat from './pages/Riwayat'
import Statistik from './pages/Statistik'
import Backup from './pages/Backup'

export default function App() {
  return (
    <DbProvider>
      <HashRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Kocok />} />
            <Route path="/rumah-sakit" element={<RumahSakit />} />
            <Route path="/wilayah" element={<Wilayah />} />
            <Route path="/user" element={<UserSupport />} />
            <Route path="/riwayat" element={<Riwayat />} />
            <Route path="/statistik" element={<Statistik />} />
            <Route path="/backup" element={<Backup />} />
          </Route>
        </Routes>
      </HashRouter>
    </DbProvider>
  )
}
