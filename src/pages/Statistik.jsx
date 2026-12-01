import { useEffect, useMemo, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { repo } from '../db/repo'
import { useDb } from '../context/DbContext'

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
  const scores = data.map((row) => row.bobot)
  const max = scores.length ? Math.max(...scores) : 0
  const min = scores.length ? Math.min(...scores) : 0
  const diff = max - min
  const average = scores.length ? scores.reduce((sum,score) => sum + score,0) / scores.length : 0
  const deviation = scores.length ? Math.sqrt(scores.reduce((sum,score) => sum + ((score-average)**2),0) / scores.length) : 0
  return (
    <div>
      <div className="flex items-start justify-between gap-3"><div><h1 className="page-title">Statistik Keadilan</h1><p className="mt-1 text-sm text-body">Beban jaga kumulatif support</p></div><select className="input w-40" value={days} onChange={(e) => setDays(Number(e.target.value))}><option value="7">7 hari</option><option value="14">14 hari</option><option value="30">30 hari</option><option value="60">60 hari</option></select></div>
      {error && <p className="mt-3 text-sm text-red-600" role="alert">{error}</p>}
      <section className="mt-5 grid gap-3 sm:grid-cols-3"><div className="card"><p className="text-sm text-body">Selisih skor</p><p className="mt-1 text-2xl font-bold">{diff}</p></div><div className="card"><p className="text-sm text-body">Standar deviasi</p><p className="mt-1 text-2xl font-bold">{deviation.toFixed(2)}</p></div><div className="card"><p className="text-sm text-body">Status</p><span className={`mt-2 inline-flex rounded-full px-3 py-1 text-sm font-semibold ${diff <= 3 ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>{diff <= 3 ? 'Adil' : 'Perlu diseimbangkan'}</span></div></section>
      <section className="card mt-5"><h2 className="mb-4 font-bold">Total Bobot per Support</h2><div className="h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={data}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)"/><XAxis dataKey="nama" stroke="var(--text-body)" tick={{ fill: 'var(--text-body)' }}/><YAxis allowDecimals={false} stroke="var(--text-body)" tick={{ fill: 'var(--text-body)' }}/><Tooltip/><Bar dataKey="bobot" fill="var(--green-primary)" radius={[6,6,0,0]}/></BarChart></ResponsiveContainer></div></section>
      <div className="mt-5 overflow-x-auto rounded-2xl border border-slate-200 bg-white"><table className="table"><thead><tr><th>Support</th><th>Jumlah Jaga</th><th>Total Bobot</th><th>Hijau</th><th>Kuning</th><th>Merah</th></tr></thead><tbody>{data.map((row) => <tr key={row.nama}><td className="font-medium">{row.nama}</td><td>{row.jumlah}</td><td>{row.bobot}</td><td>{row.hijau}</td><td>{row.kuning}</td><td>{row.merah}</td></tr>)}</tbody></table></div>
    </div>
  )
}
