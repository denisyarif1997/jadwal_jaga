import { useEffect, useMemo, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { repo } from '../db/repo'
import { useDb } from '../context/DbContext'
import Pagination from '../components/Pagination'
import { usePagination } from '../hooks/usePagination'

const TREND_ICONS = {
  up: '↗',
  down: '↘',
  neutral: '→',
}

export default function Statistik() {
  const { revision } = useDb()
  const [days,setDays] = useState(30)
  const [users, setUsers] = useState([])
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')
  useEffect(() => {
    Promise.all([repo.users(), repo.historyWindow(days)])
      .then(([userRows, historyRows]) => {
        setUsers(userRows.filter((user) => user.role === 'support'))
        setRows(historyRows)
        setError('')
      })
      .catch((cause) => setError(cause.message))
  }, [days, revision])
  const data = useMemo(() => users.map((user) => {
    const own = rows.filter((row) => row.user_id === user.id)
    return {
      nama:user.nama,
      jumlah:own.length,
      bobot:own.reduce((sum,row) => sum + row.bobot,0),
      hijau:own.filter((row) => row.bobot === 1).length,
      kuning:own.filter((row) => row.bobot === 2).length,
      merah:own.filter((row) => row.bobot === 3).length,
    }
  }), [users, rows])
  const pagination = usePagination(data, days)
  const scores = data.map((row) => row.bobot)
  const max = scores.length ? Math.max(...scores) : 0
  const min = scores.length ? Math.min(...scores) : 0
  const diff = max - min
  const average = scores.length ? scores.reduce((sum,score) => sum + score,0) / scores.length : 0
  const deviation = scores.length ? Math.sqrt(scores.reduce((sum,score) => sum + ((score-average)**2),0) / scores.length) : 0
  return (
    <div className="animate-fade-in">
      <div className="flex items-start justify-between gap-3 mb-6"><div><h1 className="page-title">Statistik Keadilan</h1><p className="mt-1 text-sm text-body">Pantau distribusi beban jaga antar support untuk memastikan keadilan penugasan.</p></div><select className="form-input w-40" value={days} onChange={(e) => setDays(Number(e.target.value))}><option value="7">7 hari</option><option value="14">14 hari</option><option value="30">30 hari</option><option value="60">60 hari</option></select></div>
      {error && <p className="mt-3 text-sm text-red-600" role="alert">{error}</p>}
      <section className="dashboard-stat-grid" aria-label="Ringkasan statistik">
        <article className="stat-card-erp">
          <div className="stat-card-header">
            <div>
              <p className="stat-label">Selisih Skor</p>
              <p className="stat-detail">Rentang bobot tertinggi vs terendah</p>
            </div>
            <div className="stat-icon indigo">📊</div>
          </div>
          <p className="stat-value">{diff}</p>
          <div className="stat-trend neutral"><span>{TREND_ICONS.neutral}</span><span>Tidak ada perubahan</span></div>
        </article>
        <article className="stat-card-erp">
          <div className="stat-card-header">
            <div>
              <p className="stat-label">Standar Deviasi</p>
              <p className="stat-detail">Konsistensi distribusi beban</p>
            </div>
            <div className="stat-icon purple">📈</div>
          </div>
          <p className="stat-value">{deviation.toFixed(2)}</p>
          <div className="stat-trend neutral"><span>{TREND_ICONS.neutral}</span><span>Distribusi stabil</span></div>
        </article>
        <article className="stat-card-erp">
          <div className="stat-card-header">
            <div>
              <p className="stat-label">Status Keadilan</p>
              <p className="stat-detail">{diff <= 3 ? 'Beban terdistribusi adil' : 'Beberapa support perlu penyesuaian'}</p>
            </div>
            <div className={`stat-icon ${diff <= 3 ? 'green' : 'red'}`}>{diff <= 3 ? '✅' : '⚠️'}</div>
          </div>
          <p className="stat-value">{diff <= 3 ? 'Adil' : 'Perlu diseimbangkan'}</p>
          <div className={`stat-trend ${diff <= 3 ? 'up' : 'down'}`}>
            <span>{diff <= 3 ? TREND_ICONS.up : TREND_ICONS.down}</span>
            <span>{diff <= 3 ? 'Kondisi optimal' : 'Perlu perhatian'}</span>
          </div>
        </article>
      </section>
      <section className="mt-6">
        <div className="erp-card">
          <header className="erp-card-header erp-card-header-indigo">
            <div className="erp-card-body" style={{ padding: 0 }}>
              <h2 className="erp-card-title">Total Bobot per Support</h2>
              <p className="erp-card-subtitle">Beban jaga kumulatif setiap support dalam periode yang dipilih</p>
            </div>
          </header>
          <div className="erp-card-body" style={{ paddingTop: 0 }}>
            <div className="h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={data}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)"/><XAxis dataKey="nama" stroke="var(--text-body)" tick={{ fill: 'var(--text-body)' }}/><YAxis allowDecimals={false} stroke="var(--text-body)" tick={{ fill: 'var(--text-body)' }}/><Tooltip/><Bar dataKey="bobot" fill="var(--secondary-500)" radius={[6,6,0,0]}/></BarChart></ResponsiveContainer></div>
          </div>
        </div>
      </section>
      <div className="mt-6">
        <div className="erp-card">
          <div className="erp-card-body">
            <table className="erp-table">
              <thead><tr><th>No</th><th>Support</th><th>Jumlah Jaga</th><th>Total Bobot</th><th>Hijau</th><th>Kuning</th><th>Merah</th></tr></thead>
              <tbody>{pagination.rows.map((row, index) => <tr key={row.nama}><td className="erp-table-row-number">{pagination.startIndex + index + 1}</td><td className="font-medium">{row.nama}</td><td>{row.jumlah}</td><td>{row.bobot}</td><td>{row.hijau}</td><td>{row.kuning}</td><td>{row.merah}</td></tr>)}</tbody>
            </table>
            <Pagination pagination={pagination} />
          </div>
        </div>
      </div>
    </div>
  )
}
