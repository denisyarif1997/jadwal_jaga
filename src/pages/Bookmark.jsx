import { useEffect, useState } from 'react'
import { repo } from '../db/repo'
import ConfirmDialog from '../components/ConfirmDialog'
import Pagination from '../components/Pagination'
import { usePagination } from '../hooks/usePagination'
import { toBookmarkHref } from '../lib/format'

const EMPTY_FORM = { id: null, nama: '', url: '', deskripsi: '' }

export default function Bookmark() {
  const [rows, setRows] = useState([])
  const [search, setSearch] = useState('')
  const [form, setForm] = useState(EMPTY_FORM)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [deleteId, setDeleteId] = useState(null)

  const notify = (message) => {
    setToast(message)
    setTimeout(() => setToast(''), 2600)
  }

  const load = async () => {
    try {
      setRows(await repo.bookmarks())
    } catch (cause) {
      notify(cause.message)
    }
  }

  useEffect(() => {
    load().catch((cause) => notify(cause.message))
  }, [])

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    const nama = form.nama.trim()
    const url = form.url.trim()
    const deskripsi = form.deskripsi.trim()
    if (!nama || !url) return setError('Nama dan URL wajib diisi')
    if (!toBookmarkHref(url)) return setError('Format URL tidak valid (contoh: https://contoh.com atau 192.168.1.1)')

    try {
      if (form.id) await repo.updateBookmark(form.id, nama, url, deskripsi)
      else await repo.addBookmark(nama, url, deskripsi)
      const isEdit = Boolean(form.id)
      setForm(EMPTY_FORM)
      await load()
      notify(isEdit ? 'Bookmark diperbarui' : 'Bookmark ditambahkan')
    } catch (cause) {
      setError(cause.message)
    }
  }

  const deleteBookmark = async () => {
    try {
      await repo.deleteBookmark(deleteId)
      setDeleteId(null)
      await load()
      notify('Bookmark dihapus')
    } catch (cause) {
      notify(cause.message)
    }
  }

  const visible = rows.filter((row) => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return `${row.nama} ${row.url} ${row.deskripsi || ''}`.toLowerCase().includes(q)
  })
  const pagination = usePagination(visible, search)

  return (
    <div>
      <h1 className="page-title">Bookmark</h1>
      <form className="card mt-5 grid gap-3 md:grid-cols-3" onSubmit={submit}>
        <label>
          <span className="label">Nama</span>
          <input
            className="input"
            placeholder="Contoh: Dashboard SIMRS"
            value={form.nama}
            onChange={(e) => setForm({ ...form, nama: e.target.value })}
          />
        </label>
        <label>
          <span className="label">URL</span>
          <input
            className="input"
            placeholder="https://contoh.com atau 192.168.1.1"
            value={form.url}
            onChange={(e) => setForm({ ...form, url: e.target.value })}
          />
        </label>
        <label>
          <span className="label">Deskripsi</span>
          <input
            className="input"
            placeholder="Keterangan singkat..."
            value={form.deskripsi}
            onChange={(e) => setForm({ ...form, deskripsi: e.target.value })}
          />
        </label>
        <div className="md:col-span-3 flex items-end gap-2">
          <button className="btn-primary flex-1" type="submit">
            {form.id ? 'Simpan' : 'Tambah'}
          </button>
          {form.id && (
            <button type="button" className="btn-secondary" onClick={() => setForm(EMPTY_FORM)}>
              Batal
            </button>
          )}
        </div>
        {error && <p className="text-sm text-red-600 md:col-span-3">{error}</p>}
      </form>

      <div className="mt-5">
        <input
          className="input w-full md:max-w-xs"
          placeholder="Cari nama, URL, atau deskripsi..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="rs-table-wrap mt-3 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="table rs-table">
          <thead>
            <tr>
              <th>No</th>
              <th>Nama</th>
              <th>URL</th>
              <th>Deskripsi</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {pagination.rows.map((row, index) => {
              const href = toBookmarkHref(row.url)
              return (
                <tr key={row.id}>
                  <td className="row-number" data-label="No">{pagination.startIndex + index + 1}</td>
                  <td className="font-medium" data-label="Nama">{row.nama}</td>
                  <td data-label="URL">
                    {href ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-primary-600 underline decoration-primary-500/40 underline-offset-2 hover:text-primary-700 hover:decoration-primary-700 break-all"
                      >
                        {row.url}
                      </a>
                    ) : (
                      row.url
                    )}
                  </td>
                  <td data-label="Deskripsi">{row.deskripsi || '-'}</td>
                  <td className="rs-actions text-right" data-label="Aksi">
                    <button
                      type="button"
                      className="btn-link"
                      onClick={() => setForm({ id: row.id, nama: row.nama, url: row.url, deskripsi: row.deskripsi || '' })}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn-link text-red-600"
                      onClick={() => setDeleteId(row.id)}
                    >
                      Hapus
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <Pagination pagination={pagination} />
        {!visible.length && (
          <div className="empty-state">
            {rows.length ? 'Tidak ada bookmark ditemukan.' : 'Belum ada bookmark.'}
          </div>
        )}
      </div>

      {toast && <div className="toast">{toast}</div>}
      <ConfirmDialog
        open={!!deleteId}
        title="Hapus bookmark?"
        message="Bookmark yang dihapus tidak dapat dikembalikan."
        destructive
        confirmText="Hapus"
        onConfirm={deleteBookmark}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  )
}
