import { useEffect, useState } from 'react'
import ConfirmDialog from '../components/ConfirmDialog'
import { repo } from '../db/repo'
import { formatWaktu } from '../lib/format'

const CRM_TICKET_URL = 'https://crm.app.nuha.care/helpdesk/management-task/t/'

const EMPTY_FORM = {
  id: null,
  rumah_sakit_id: '',
  no_ticket: '',
  operan_ke: '',
  judul: '',
  deskripsi: '',
  status: 'baru',
  prioritas: 'proses',
  tanggal_tindak_lanjut: '',
  pinned: false,
}

const STATUS_LABELS = {
  baru: 'Baru',
  diproses: 'Diproses',
  selesai: 'Selesai',
}

const STATUS_STYLES = {
  baru: 'bg-blue-100 text-blue-800',
  diproses: 'bg-amber-100 text-amber-800',
  selesai: 'bg-green-100 text-green-800',
}

const PRIORITY_STYLES = {
  backlog: 'border-l-4 border-l-slate-300',
  proses: 'border-l-4 border-l-amber-400',
  complete: 'border-l-4 border-l-green-500',
}

const PRIORITY_LABELS = {
  backlog: 'Backlog',
  proses: 'Proses',
  complete: 'Complete',
}

const LEGACY_PRIORITY_VALUES = {
  rendah: 'backlog',
  sedang: 'proses',
  tinggi: 'complete',
}

function priorityValue(value) {
  return LEGACY_PRIORITY_VALUES[value] || value
}

function dateKey(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatDate(value) {
  if (!value) return ''
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(date)
}

function formFromRow(row) {
  return {
    id: row.id,
    rumah_sakit_id: String(row.rumah_sakit_id),
    no_ticket: row.no_ticket || '',
    operan_ke: row.operan_ke || '',
    judul: row.judul,
    deskripsi: row.deskripsi || '',
    status: row.status,
    prioritas: priorityValue(row.prioritas),
    tanggal_tindak_lanjut: row.tanggal_tindak_lanjut || '',
    pinned: Boolean(row.pinned),
  }
}

export default function KendalaRS() {
  const [rows, setRows] = useState([])
  const [hospitals, setHospitals] = useState([])
  const [accounts, setAccounts] = useState([])
  const [wilayahs, setWilayahs] = useState([])
  const [form, setForm] = useState(EMPTY_FORM)
  const [hospitalQuery, setHospitalQuery] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [hospitalFilter, setHospitalFilter] = useState('')
  const [wilayahFilter, setWilayahFilter] = useState('')
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [accountLoadError, setAccountLoadError] = useState('')
  const [toast, setToast] = useState('')
  const [deleteId, setDeleteId] = useState(null)
  const [busy, setBusy] = useState(false)

  const notify = (message) => {
    setToast(message)
    setTimeout(() => setToast(''), 2600)
  }

  const load = async () => {
    const accountRequest = repo.loginAccounts().then(
      (rows) => ({ rows, error: '' }),
      (cause) => ({ rows: [], error: cause.message }),
    )
    const [notes, rsRows, wilayahRows, accountResult] = await Promise.all([
      repo.kendalaRS(),
      repo.rumahSakit(),
      repo.wilayahAll(),
      accountRequest,
    ])
    setRows(notes)
    setHospitals(rsRows)
    setAccounts(accountResult.rows)
    setAccountLoadError(accountResult.error)
    setWilayahs(wilayahRows)
    setLoadError('')
  }

  useEffect(() => {
    load().catch((cause) => setLoadError(cause.message))
  }, [])

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (!form.rumah_sakit_id) return setError('Rumah sakit wajib dipilih')
    if (!form.judul.trim()) return setError('Judul kendala wajib diisi')

    setBusy(true)
    try {
      const payload = {
        ...form,
        rumah_sakit_id: Number(form.rumah_sakit_id),
        no_ticket: form.no_ticket.trim(),
        operan_ke: form.operan_ke.trim(),
        judul: form.judul.trim(),
        deskripsi: form.deskripsi.trim(),
      }
      const isEdit = Boolean(form.id)
      if (isEdit) await repo.updateKendalaRS(payload)
      else await repo.addKendalaRS(payload)
      setForm(EMPTY_FORM)
      setHospitalQuery('')
      await load()
      notify(isEdit ? 'Catatan kendala diperbarui' : 'Catatan kendala ditambahkan')
    } catch (cause) {
      setError(cause.message)
    } finally {
      setBusy(false)
    }
  }

  const togglePin = async (row) => {
    try {
      await repo.updateKendalaRS({ ...formFromRow(row), rumah_sakit_id: row.rumah_sakit_id, pinned: !row.pinned })
      await load()
      notify(row.pinned ? 'Catatan dilepas dari pin' : 'Catatan dipin')
    } catch (cause) {
      notify(cause.message)
    }
  }

  const deleteNote = async () => {
    try {
      await repo.deleteKendalaRS(deleteId)
      setDeleteId(null)
      await load()
      notify('Catatan kendala dihapus')
    } catch (cause) {
      notify(cause.message)
    }
  }

  const query = search.trim().toLowerCase()
  const filterHospitalQuery = hospitalFilter.trim().toLowerCase().replace(/[()]/g, '')
  const visible = rows.filter((row) => {
    const matchesSearch = !query
      || `${row.no_ticket} ${row.operan_ke_nama || row.operan_ke || ''} ${row.judul} ${row.deskripsi || ''} ${row.rs_nama} ${row.iprs}`.toLowerCase().includes(query)
    const matchesStatus = !statusFilter || row.status === statusFilter
    const matchesHospital = !hospitalFilter
      || `${row.rs_nama} ${row.iprs}`.toLowerCase().includes(filterHospitalQuery)
    const hospital = hospitals.find((item) => String(item.id) === String(row.rumah_sakit_id))
    const matchesWilayah = !wilayahFilter
      || (wilayahFilter === 'none' ? !hospital?.wilayah_id : String(hospital?.wilayah_id ?? '') === wilayahFilter)
    return matchesSearch && matchesStatus && matchesHospital && matchesWilayah
  })
  const openCount = rows.filter((row) => row.status !== 'selesai').length
  const dueCount = rows.filter((row) => (
    row.status !== 'selesai'
    && row.tanggal_tindak_lanjut
    && row.tanggal_tindak_lanjut <= dateKey()
  )).length

  return (
    <div className="animate-fade-in">
      <div className="mb-5">
        <h1 className="page-title">Kendala / Operan Shift</h1>
        <p className="mt-1 text-sm text-body">Catat kendala operasional dan tindak lanjut tiap rumah sakit.</p>
      </div>

      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <div className="card p-4">
          <p className="text-sm text-body">Belum selesai</p>
          <p className="mt-1 text-2xl font-bold">{openCount}</p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-body">Jatuh tempo / perlu ditindaklanjuti</p>
          <p className="mt-1 text-2xl font-bold">{dueCount}</p>
        </div>
      </div>

      <form className="card grid gap-3 p-4 md:grid-cols-3" onSubmit={submit}>
        <label>
          <span className="label">Rumah sakit</span>
          <input
            className="input"
            list="kendala-rs-form-hospitals"
            value={hospitalQuery}
            onChange={(event) => {
              const value = event.target.value
              const selected = hospitals.find((hospital) => `${hospital.nama} (${hospital.iprs})` === value)
              setHospitalQuery(value)
              setForm({ ...form, rumah_sakit_id: selected ? String(selected.id) : '' })
            }}
            placeholder="Ketik nama atau IPRS..."
            aria-label="Pilih rumah sakit"
          />
          <datalist id="kendala-rs-form-hospitals">
            {hospitals.map((hospital) => (
              <option key={hospital.id} value={`${hospital.nama} (${hospital.iprs})`} />
            ))}
          </datalist>
        </label>
        <label>
          <span className="label">No. ticket <span className="font-normal text-body">(opsional)</span></span>
          <input className="input" maxLength={100} value={form.no_ticket} onChange={(event) => setForm({ ...form, no_ticket: event.target.value })} placeholder="Contoh:  TKT-SINYL3RB" />
        </label>
        <label>
          <span className="label">Operan ke <span className="font-normal text-body">(opsional)</span></span>
          <select className="input" value={form.operan_ke} onChange={(event) => setForm({ ...form, operan_ke: event.target.value })}>
            <option value="">Tidak ditentukan</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.username}>
                {account.nama} ({account.username}){account.aktif ? '' : ' · Nonaktif'}
              </option>
            ))}
            {form.operan_ke && !accounts.some((account) => account.username === form.operan_ke) && (
              <option value={form.operan_ke}>{form.operan_ke} (tidak ada di master)</option>
            )}
          </select>
          {accountLoadError && <p className="mt-1 text-xs text-red-600" role="alert">Daftar user tidak dapat dimuat: {accountLoadError}</p>}
        </label>
        <label>
          <span className="label">Judul kendala</span>
          <input className="input" maxLength={150} value={form.judul} onChange={(event) => setForm({ ...form, judul: event.target.value })} placeholder="Contoh: Koneksi SIMRS terputus" />
        </label>
        <label>
          <span className="label">Status</span>
          <select className="input" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
            <option value="baru">Baru</option>
            <option value="diproses">Diproses</option>
            <option value="selesai">Selesai</option>
          </select>
        </label>
        <label>
          <span className="label">Tanggal tindak lanjut</span>
          <input className="input" type="date" value={form.tanggal_tindak_lanjut} onChange={(event) => setForm({ ...form, tanggal_tindak_lanjut: event.target.value })} />
        </label>
        <label className="md:col-span-3">
          <span className="label">Catatan</span>
          <textarea className="input min-h-24 resize-y" maxLength={2000} value={form.deskripsi} onChange={(event) => setForm({ ...form, deskripsi: event.target.value })} placeholder="Ringkasan kendala, langkah yang sudah dicoba, atau tindak lanjut berikutnya..." />
        </label>
        <label className="flex items-center gap-2 text-sm md:col-span-3">
          <input type="checkbox" checked={form.pinned} onChange={(event) => setForm({ ...form, pinned: event.target.checked })} />
          Pin catatan agar tampil di bagian atas
        </label>
        <div className="flex items-center gap-2 md:col-span-3">
          <button className="btn-primary flex-1" type="submit" disabled={busy}>
            {busy ? 'Menyimpan...' : form.id ? 'Simpan perubahan' : 'Tambah catatan'}
          </button>
          {form.id && <button className="btn-secondary" type="button" onClick={() => { setForm(EMPTY_FORM); setHospitalQuery(''); setError('') }}>Batal</button>}
        </div>
        {error && <p className="text-sm text-red-600 md:col-span-3" role="alert">{error}</p>}
      </form>

      <div className="mt-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <input className="input w-full" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari ticket, kendala, atau RS..." aria-label="Cari catatan kendala" />
        <div>
          <input
            className="input w-full"
            list="kendala-rs-filter-hospitals"
            value={hospitalFilter}
            onChange={(event) => setHospitalFilter(event.target.value)}
            placeholder="Semua rumah sakit"
            aria-label="Filter rumah sakit"
          />
          <datalist id="kendala-rs-filter-hospitals">
            {hospitals.map((hospital) => (
              <option key={hospital.id} value={`${hospital.nama} (${hospital.iprs})`} />
            ))}
          </datalist>
        </div>
        <select className="input w-full" value={wilayahFilter} onChange={(event) => setWilayahFilter(event.target.value)} aria-label="Filter wilayah">
          <option value="">Semua wilayah</option>
          <option value="none">Tanpa wilayah</option>
          {wilayahs.map((wilayah) => <option key={wilayah.id} value={String(wilayah.id)}>{wilayah.nama}</option>)}
        </select>
        <select className="input w-full" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter status">
          <option value="">Semua status</option>
          <option value="baru">Baru</option>
          <option value="diproses">Diproses</option>
          <option value="selesai">Selesai</option>
        </select>
      </div>

      {loadError && <p className="mt-4 text-sm text-red-600" role="alert">{loadError}</p>}
      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {visible.map((row) => {
          const due = row.status !== 'selesai' && row.tanggal_tindak_lanjut && row.tanggal_tindak_lanjut <= dateKey()
          const priority = priorityValue(row.prioritas)
          return (
            <article key={row.id} className={`card flex flex-col p-4 ${PRIORITY_STYLES[priority] || PRIORITY_STYLES.proses}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLES[row.status] || STATUS_STYLES.baru}`}>{STATUS_LABELS[row.status] || row.status}</span>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">Prioritas {PRIORITY_LABELS[priority] || priority}</span>
                {row.pinned ? <span className="text-xs font-semibold text-primary-700">Dipin</span> : null}
              </div>
              <h2 className="mt-3 text-lg font-bold">{row.judul}</h2>
              <p className="mt-1 text-sm font-medium text-primary-700">{row.rs_nama} <span className="font-normal text-body">({row.iprs})</span></p>
              <p className="mt-2 text-sm text-body">
                No. ticket:{' '}
                {row.no_ticket ? (
                  <a
                    className="font-semibold text-primary-600 underline underline-offset-2 hover:text-primary-700"
                    href={`${CRM_TICKET_URL}${encodeURIComponent(row.no_ticket)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {row.no_ticket}
                  </a>
                ) : (
                  <span className="font-semibold">Belum ada</span>
                )}
              </p>
              <p className="mt-1 text-sm text-body">
                Operan ke: <span className="font-semibold">{row.operan_ke_nama || row.operan_ke || 'Belum ditentukan'}</span>
              </p>
              {row.deskripsi && <p className="mt-3 whitespace-pre-wrap text-sm text-body">{row.deskripsi}</p>}
              <div className="mt-4 border-t border-slate-200 pt-3 text-xs text-body">
                <p className={due ? 'font-semibold text-red-600' : ''}>
                  Tindak lanjut: {row.tanggal_tindak_lanjut ? formatDate(row.tanggal_tindak_lanjut) : 'Belum dijadwalkan'}
                  {due ? ' - perlu ditindaklanjuti' : ''}
                </p>
                <p className="mt-1">Dibuat oleh: {row.created_by_name || 'Tidak diketahui'} · {formatWaktu(row.created_at)}</p>
                <p className="mt-1">Diperbarui oleh: {row.updated_by_name || 'Tidak diketahui'} · {formatWaktu(row.updated_at)}</p>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1">
                <button className="btn-link" type="button" onClick={() => {
                  setForm(formFromRow(row))
                  const hospital = hospitals.find((item) => String(item.id) === String(row.rumah_sakit_id))
                  setHospitalQuery(hospital ? `${hospital.nama} (${hospital.iprs})` : '')
                  setError('')
                }}>Edit</button>
                <button className="btn-link" type="button" onClick={() => togglePin(row)}>{row.pinned ? 'Lepas pin' : 'Pin'}</button>
                <button className="btn-link text-red-600" type="button" onClick={() => setDeleteId(row.id)}>Hapus</button>
              </div>
            </article>
          )
        })}
      </div>

      {!visible.length && (
        <div className="empty-state mt-4">
          {loadError ? 'Catatan kendala tidak dapat dimuat.' : rows.length ? 'Tidak ada catatan yang cocok dengan filter.' : 'Belum ada catatan kendala. Tambahkan catatan pertama di atas.'}
        </div>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Hapus catatan kendala?"
        message="Catatan yang dihapus tidak dapat dikembalikan."
        destructive
        confirmText="Hapus"
        onConfirm={deleteNote}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  )
}
