import { useEffect, useState } from 'react'
import ConfirmDialog from '../components/ConfirmDialog'
import { repo } from '../db/repo'

const EMPTY_FORM = {
  id: null,
  rumah_sakit_id: '',
  no_ticket: '',
  judul: '',
  deskripsi: '',
  status: 'baru',
  prioritas: 'sedang',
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
  rendah: 'border-l-4 border-l-slate-300',
  sedang: 'border-l-4 border-l-amber-400',
  tinggi: 'border-l-4 border-l-red-500',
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

function formatDateTime(value) {
  if (!value) return ''
  const date = new Date(value.replace(' ', 'T'))
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function formFromRow(row) {
  return {
    id: row.id,
    rumah_sakit_id: String(row.rumah_sakit_id),
    no_ticket: row.no_ticket || '',
    judul: row.judul,
    deskripsi: row.deskripsi || '',
    status: row.status,
    prioritas: row.prioritas,
    tanggal_tindak_lanjut: row.tanggal_tindak_lanjut || '',
    pinned: Boolean(row.pinned),
  }
}

export default function KendalaRS() {
  const [rows, setRows] = useState([])
  const [hospitals, setHospitals] = useState([])
  const [form, setForm] = useState(EMPTY_FORM)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [hospitalFilter, setHospitalFilter] = useState('')
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [toast, setToast] = useState('')
  const [deleteId, setDeleteId] = useState(null)
  const [busy, setBusy] = useState(false)

  const notify = (message) => {
    setToast(message)
    setTimeout(() => setToast(''), 2600)
  }

  const load = async () => {
    const [notes, rsRows] = await Promise.all([repo.kendalaRS(), repo.rumahSakit()])
    setRows(notes)
    setHospitals(rsRows)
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
        judul: form.judul.trim(),
        deskripsi: form.deskripsi.trim(),
      }
      const isEdit = Boolean(form.id)
      if (isEdit) await repo.updateKendalaRS(payload)
      else await repo.addKendalaRS(payload)
      setForm(EMPTY_FORM)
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
  const visible = rows.filter((row) => {
    const matchesSearch = !query
      || `${row.no_ticket} ${row.judul} ${row.deskripsi || ''} ${row.rs_nama} ${row.iprs}`.toLowerCase().includes(query)
    const matchesStatus = !statusFilter || row.status === statusFilter
    const matchesHospital = !hospitalFilter || String(row.rumah_sakit_id) === hospitalFilter
    return matchesSearch && matchesStatus && matchesHospital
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
        <h1 className="page-title">Kendala RS</h1>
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
          <select className="input" value={form.rumah_sakit_id} onChange={(event) => setForm({ ...form, rumah_sakit_id: event.target.value })}>
            <option value="">Pilih rumah sakit...</option>
            {hospitals.map((hospital) => (
              <option key={hospital.id} value={hospital.id}>{hospital.nama} ({hospital.iprs})</option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">No. ticket <span className="font-normal text-body">(opsional)</span></span>
          <input className="input" maxLength={100} value={form.no_ticket} onChange={(event) => setForm({ ...form, no_ticket: event.target.value })} placeholder="Contoh: INC-2026-001" />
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
          <span className="label">Prioritas</span>
          <select className="input" value={form.prioritas} onChange={(event) => setForm({ ...form, prioritas: event.target.value })}>
            <option value="rendah">Rendah</option>
            <option value="sedang">Sedang</option>
            <option value="tinggi">Tinggi</option>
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
          {form.id && <button className="btn-secondary" type="button" onClick={() => { setForm(EMPTY_FORM); setError('') }}>Batal</button>}
        </div>
        {error && <p className="text-sm text-red-600 md:col-span-3" role="alert">{error}</p>}
      </form>

      <div className="mt-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        <input className="input w-full" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari ticket, kendala, atau RS..." aria-label="Cari catatan kendala" />
        <select className="input w-full" value={hospitalFilter} onChange={(event) => setHospitalFilter(event.target.value)} aria-label="Filter rumah sakit">
          <option value="">Semua rumah sakit</option>
          {hospitals.map((hospital) => <option key={hospital.id} value={hospital.id}>{hospital.nama}</option>)}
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
          return (
            <article key={row.id} className={`card flex flex-col p-4 ${PRIORITY_STYLES[row.prioritas] || PRIORITY_STYLES.sedang}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLES[row.status] || STATUS_STYLES.baru}`}>{STATUS_LABELS[row.status] || row.status}</span>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700">Prioritas {row.prioritas}</span>
                {row.pinned ? <span className="text-xs font-semibold text-primary-700">Dipin</span> : null}
              </div>
              <h2 className="mt-3 text-lg font-bold">{row.judul}</h2>
              <p className="mt-1 text-sm font-medium text-primary-700">{row.rs_nama} <span className="font-normal text-body">({row.iprs})</span></p>
              <p className="mt-2 text-sm text-body">No. ticket: <span className="font-semibold">{row.no_ticket || 'Belum ada'}</span></p>
              {row.deskripsi && <p className="mt-3 whitespace-pre-wrap text-sm text-body">{row.deskripsi}</p>}
              <div className="mt-4 border-t border-slate-200 pt-3 text-xs text-body">
                <p className={due ? 'font-semibold text-red-600' : ''}>
                  Tindak lanjut: {row.tanggal_tindak_lanjut ? formatDate(row.tanggal_tindak_lanjut) : 'Belum dijadwalkan'}
                  {due ? ' - perlu ditindaklanjuti' : ''}
                </p>
                <p className="mt-1">Diperbarui: {formatDateTime(row.updated_at)}</p>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1">
                <button className="btn-link" type="button" onClick={() => { setForm(formFromRow(row)); setError('') }}>Edit</button>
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
