import { useEffect, useState } from 'react'
import ConfirmDialog from '../components/ConfirmDialog'
import { useDb } from '../context/DbContext'
import { repo } from '../db/repo'

const EMPTY_FORM = {
  id: null,
  kategori: '',
  judul: '',
  gejala: '',
  langkah: '',
  no_ticket: '',
}

export default function PanduanPenanganan() {
  const { canManageGuides } = useDb()
  const [rows, setRows] = useState([])
  const [form, setForm] = useState(EMPTY_FORM)
  const [search, setSearch] = useState('')
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [deleteId, setDeleteId] = useState(null)
  const [busy, setBusy] = useState(false)

  const notify = (message) => {
    setToast(message)
    setTimeout(() => setToast(''), 2600)
  }

  const load = async () => {
    try {
      setRows(await repo.panduanPenanganan())
      setLoadError('')
    } catch (cause) {
      setLoadError(cause.message)
    }
  }

  useEffect(() => {
    let active = true
    repo.panduanPenanganan()
      .then((guideRows) => {
        if (active) setRows(guideRows)
      })
      .catch((cause) => {
        if (active) setLoadError(cause.message)
      })
    return () => { active = false }
  }, [])

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    const guide = {
      ...form,
      kategori: form.kategori.trim(),
      judul: form.judul.trim(),
      gejala: form.gejala.trim(),
      langkah: form.langkah.trim(),
      no_ticket: form.no_ticket.trim(),
    }
    if (!guide.kategori || !guide.judul || !guide.gejala || !guide.langkah) {
      setError('Kategori, judul, gejala, dan langkah penanganan wajib diisi.')
      return
    }

    setBusy(true)
    try {
      const isEdit = Boolean(form.id)
      if (isEdit) await repo.updatePanduanPenanganan(guide)
      else await repo.addPanduanPenanganan(guide)
      setForm(EMPTY_FORM)
      await load()
      notify(isEdit ? 'Panduan diperbarui' : 'Panduan ditambahkan')
    } catch (cause) {
      setError(cause.message)
    } finally {
      setBusy(false)
    }
  }

  const deleteGuide = async () => {
    try {
      await repo.deletePanduanPenanganan(deleteId)
      setDeleteId(null)
      await load()
      notify('Panduan dihapus')
    } catch (cause) {
      notify(cause.message)
    }
  }

  const query = search.trim().toLowerCase()
  const visible = rows.filter((row) => (
    !query || `${row.kategori} ${row.judul} ${row.gejala} ${row.langkah} ${row.no_ticket}`.toLowerCase().includes(query)
  ))

  return (
    <div>
      <div className="mb-5">
        <h1 className="page-title">Panduan Penanganan</h1>
        <p className="mt-1 text-sm text-body">
          Langkah pemeriksaan awal untuk kendala sistem.
        </p>
      </div>

      {canManageGuides && (
        <form className="card grid gap-3 p-4 md:grid-cols-2" onSubmit={submit}>
          <h2 className="text-base font-bold md:col-span-2">
            {form.id ? 'Ubah panduan' : 'Tambah panduan'}
          </h2>
          <label>
            <span className="label">Kategori</span>
            <input
              className="input"
              maxLength={80}
              value={form.kategori}
              onChange={(event) => setForm({ ...form, kategori: event.target.value })}
              placeholder="Contoh: Server"
              required
            />
          </label>
          <label>
            <span className="label">Judul kendala</span>
            <input
              className="input"
              maxLength={150}
              value={form.judul}
              onChange={(event) => setForm({ ...form, judul: event.target.value })}
              placeholder="Contoh: Server tidak dapat diakses"
              required
            />
          </label>
          <label className="md:col-span-2">
            <span className="label">Gejala</span>
            <textarea
              className="input min-h-20"
              maxLength={1000}
              value={form.gejala}
              onChange={(event) => setForm({ ...form, gejala: event.target.value })}
              placeholder="Jelaskan tanda atau pesan kendala yang dialami."
              required
            />
          </label>
          <label className="md:col-span-2">
            <span className="label">Langkah penanganan</span>
            <textarea
              className="input min-h-32"
              maxLength={5000}
              value={form.langkah}
              onChange={(event) => setForm({ ...form, langkah: event.target.value })}
              placeholder={'Tulis langkah satu per baris.\n1. Periksa koneksi...\n2. Laporkan ke admin jika belum teratasi.'}
              required
            />
          </label>
          <label>
            <span className="label">No. tiket referensi <span className="font-normal text-body">(opsional)</span></span>
            <input
              className="input"
              maxLength={100}
              value={form.no_ticket}
              onChange={(event) => setForm({ ...form, no_ticket: event.target.value })}
              placeholder="Contoh: INC-2026-001"
            />
          </label>
          <div className="flex items-end gap-2">
            <button className="btn-primary flex-1" type="submit" disabled={busy}>
              {busy ? 'Menyimpan...' : form.id ? 'Simpan perubahan' : 'Tambah panduan'}
            </button>
            {form.id && (
              <button type="button" className="btn-secondary" onClick={() => setForm(EMPTY_FORM)} disabled={busy}>
                Batal
              </button>
            )}
          </div>
          {error && <p className="text-sm text-red-600 md:col-span-2" role="alert">{error}</p>}
        </form>
      )}

      <div className="mt-5">
        <input
          className="input w-full md:max-w-md"
          placeholder="Cari kendala, gejala, langkah, atau no. tiket..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label="Cari panduan penanganan"
        />
      </div>

      {loadError ? (
        <div className="mt-4 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800" role="alert">
          Panduan gagal dimuat: {loadError}
          <button type="button" className="btn-link ml-2" onClick={load}>Coba lagi</button>
        </div>
      ) : (
        <div className="mt-4 grid gap-3">
          {visible.map((row) => (
            <article key={row.id} className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="badge-neutral rounded-full px-2.5 py-1 text-xs font-medium">{row.kategori}</span>
                  <h2 className="mt-3 text-lg font-bold">{row.judul}</h2>
                </div>
                {canManageGuides && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="btn-link"
                      onClick={() => {
                        setForm({
                          id: row.id,
                          kategori: row.kategori,
                          judul: row.judul,
                          gejala: row.gejala,
                          langkah: row.langkah,
                          no_ticket: row.no_ticket || '',
                        })
                        setError('')
                      }}
                    >
                      Edit
                    </button>
                    <button type="button" className="btn-link text-red-600" onClick={() => setDeleteId(row.id)}>
                      Hapus
                    </button>
                  </div>
                )}
              </div>
              <p className="mt-3 text-sm text-body"><strong>Gejala:</strong> {row.gejala}</p>
              <div className="mt-3">
                <h3 className="text-sm font-bold">Langkah penanganan</h3>
                <p className="mt-1 whitespace-pre-line text-sm text-body">{row.langkah}</p>
              </div>
              {row.no_ticket && (
                <p className="mt-3 text-xs text-body">
                  No. tiket referensi: <strong>{row.no_ticket}</strong>
                </p>
              )}
            </article>
          ))}
          {!visible.length && (
            <div className="empty-state">
              {rows.length
                ? 'Tidak ada panduan yang cocok dengan pencarian.'
                : 'Belum ada panduan penanganan. Minta admin menambahkan panduan.'}
            </div>
          )}
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Hapus panduan?"
        message="Panduan yang dihapus tidak dapat dikembalikan."
        destructive
        confirmText="Hapus"
        onConfirm={deleteGuide}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  )
}
