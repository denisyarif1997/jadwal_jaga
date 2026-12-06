import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import BadgeKeramaian from '../components/BadgeKeramaian'
import { getSharedSchedule } from '../db/database'
import { formatTanggalHari, toIprsHref } from '../lib/format'

const expiryFormatter = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'Asia/Jakarta',
})

export default function SharedSchedule() {
  const { token } = useParams()
  const [schedule, setSchedule] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [supportFilter, setSupportFilter] = useState('')
  const [hospitalFilter, setHospitalFilter] = useState('')

  useEffect(() => {
    let active = true
    getSharedSchedule(token)
      .then((result) => {
        if (active) setSchedule(result)
      })
      .catch((cause) => {
        if (active) setError(cause.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [token])

  const supportQuery = supportFilter.trim().toLowerCase()
  const hospitalQuery = hospitalFilter.trim().toLowerCase()
  const visibleRows = (schedule?.rows ?? []).filter((row) => {
    const matchesSupport = !supportQuery || [row.support_nama, row.dispatcher_nama, row.resolver_nama]
      .some((name) => name?.toLowerCase().includes(supportQuery))
    const matchesHospital = !hospitalQuery || row.rumah_sakit_nama?.toLowerCase().includes(hospitalQuery)
    return matchesSupport && matchesHospital
  }).slice().sort((left, right) => {
    const compareNames = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'id', {
      numeric: true,
      sensitivity: 'base',
    })
    const leftNames = schedule?.version === 'v2'
      ? [left.dispatcher_nama, left.resolver_nama]
      : [left.support_nama]
    const rightNames = schedule?.version === 'v2'
      ? [right.dispatcher_nama, right.resolver_nama]
      : [right.support_nama]
    for (let index = 0; index < leftNames.length; index += 1) {
      const result = compareNames(leftNames[index], rightNames[index])
      if (result !== 0) return result
    }
    return compareNames(left.rumah_sakit_nama, right.rumah_sakit_nama)
  })

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 md:px-8">
      <div className="mx-auto max-w-5xl">
        <header className="mb-6">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-green-700">Deni-Workspace</p>
          <h1 className="mt-2 text-2xl font-bold md:text-3xl">
            {schedule?.version === 'v2' ? 'Jadwal Jaga — Dispatcher & Resolver' : 'Jadwal Jaga'}
          </h1>
          {schedule && (
            <p className="mt-2 text-sm text-slate-600">
              {formatTanggalHari(schedule.tanggal)}
            </p>
          )}
        </header>

        {loading && (
          <div className="card p-6 text-center text-sm text-slate-600" role="status">
            Memuat jadwal...
          </div>
        )}

        {!loading && error && (
          <div className="card p-6 text-center" role="alert">
            <p className="font-semibold">{error}</p>
            <p className="mt-2 text-sm text-slate-600">Periksa kembali tautan atau minta tautan terbaru dari pengirim.</p>
          </div>
        )}

        {schedule && (
          <>
            <div className="mb-4 grid gap-3 md:grid-cols-2">
              <label className="block max-w-md">
                <span className="label">Filter nama support</span>
                <input
                  className="input"
                  type="search"
                  value={supportFilter}
                  onChange={(event) => setSupportFilter(event.target.value)}
                  placeholder="Ketik nama support..."
                  aria-label="Filter jadwal berdasarkan nama support"
                />
              </label>
              <label className="block max-w-md">
                <span className="label">Cari nama rumah sakit</span>
                <input
                  className="input"
                  type="search"
                  value={hospitalFilter}
                  onChange={(event) => setHospitalFilter(event.target.value)}
                  placeholder="Ketik nama rumah sakit..."
                  aria-label="Filter jadwal berdasarkan nama rumah sakit"
                />
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visibleRows.map((row, index) => {
                const iprsHref = toIprsHref(row.iprs)
                return (
                  <article key={`${row.rumah_sakit_nama}-${index}`} className="card p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="font-bold text-green-800">{row.rumah_sakit_nama}</h2>
                      <BadgeKeramaian value={row.tingkat_keramaian_grup} />
                    </div>
                    <p className="mt-1 text-sm text-slate-600">
                      IPRS: {iprsHref ? (
                        <a
                          href={iprsHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-primary-600 underline underline-offset-2 hover:text-primary-700"
                          aria-label={`Buka IPRS rumah sakit ${row.rumah_sakit_nama}`}
                        >
                          Buka Link Rs
                        </a>
                      ) : row.iprs}
                    </p>
                    <p className="mt-3 text-xs font-medium text-slate-500">
                      Shift: {row.shift_nama || 'Belum ditentukan'}
                    </p>
                    {schedule.version === 'v2' ? (
                      <div className="mt-3 space-y-1 border-t border-slate-200 pt-3 text-sm">
                        <p>Dispatcher: <strong>{row.dispatcher_nama}</strong></p>
                        <p>Resolver: <strong>{row.resolver_nama}</strong></p>
                      </div>
                    ) : (
                      <p className="mt-3 border-t border-slate-200 pt-3 text-sm">
                        Support: <strong>{row.support_nama}</strong>
                      </p>
                    )}
                  </article>
                )
              })}
            </div>
            {!visibleRows.length && (
              <p className="empty-state mt-4">Tidak ada jadwal yang cocok dengan pencarian.</p>
            )}
            <p className="mt-5 text-center text-xs text-slate-500">
              Tautan berlaku sampai {expiryFormatter.format(new Date(schedule.expiresAt))} WIB.
            </p>
          </>
        )}
      </div>
    </main>
  )
}
