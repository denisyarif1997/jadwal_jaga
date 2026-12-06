import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { repo } from '../db/repo'
import { useDb } from '../context/DbContext'
import BadgeKeramaian from '../components/BadgeKeramaian'
import ConfirmDialog from '../components/ConfirmDialog'
import Pagination from '../components/Pagination'
import { usePagination } from '../hooks/usePagination'
import { toCsv, toIprsHref } from '../lib/format'

const emptyForm = () => ({
  id: null,
  nama: '',
  iprs: '',
  tingkat_keramaian_grup: 'hijau',
  wilayah_id: '',
  aktif: 1,
  kontak_it: [],
})

function toWhatsAppHref(phone) {
  let digits = String(phone || '').replace(/\D/g, '')
  if (digits.startsWith('00')) digits = digits.slice(2)
  else if (digits.startsWith('0')) digits = `62${digits.slice(1)}`
  else if (digits.startsWith('8')) digits = `62${digits}`
  return digits ? `https://wa.me/${digits}` : ''
}

export default function RumahSakit() {
  const { refresh } = useDb()
  const [searchParams, setSearchParams] = useSearchParams()
  const [rows, setRows] = useState([])
  const search = searchParams.get('search') || ''
  const [filter, setFilter] = useState('')
  const [wilayahFilter, setWilayahFilter] = useState('')
  const [form, setForm] = useState(emptyForm)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [deleteId, setDeleteId] = useState(null)
  const [wilayah, setWilayah] = useState([])
  const inputRef = useRef(null)
  const [pendingImport, setPendingImport] = useState([])
  const [confirmImport, setConfirmImport] = useState(false)
  const [importBusy, setImportBusy] = useState(false)
  const [importStatus, setImportStatus] = useState(null)
  const notify = (message) => { setToast(message); setTimeout(() => setToast(''), 2600) }
  const load = async () => {
    try {
      const [hospitals, wilayahRows] = await Promise.all([repo.rumahSakit(), repo.wilayahAll()])
      setRows(hospitals)
      setWilayah(wilayahRows)
    } catch (error) {
      notify(error.message)
    }
  }
  useEffect(() => { load().catch((error) => notify(error.message)) }, [])
  const updateSearch = (value) => {
    const nextParams = new URLSearchParams(searchParams)
    if (value) nextParams.set('search', value)
    else nextParams.delete('search')
    setSearchParams(nextParams, { replace: true })
  }
  const updateContact = (index, key, value) => {
    setForm((current) => ({
      ...current,
      kontak_it: current.kontak_it.map((contact, contactIndex) =>
        contactIndex === index ? { ...contact, [key]: value } : contact),
    }))
  }
  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (!form.nama.trim() || !form.iprs.trim()) return setError('Nama dan IPRS wajib diisi')
    try {
      if (form.id) await repo.updateRS(form.id, form.nama.trim(), form.iprs.trim(), form.tingkat_keramaian_grup, form.wilayah_id || null, Number(form.aktif), form.kontak_it)
      else await repo.addRS(form.nama.trim(), form.iprs.trim(), form.tingkat_keramaian_grup, form.wilayah_id || null, Number(form.aktif), form.kontak_it)
      setForm(emptyForm())
      load(); refresh(); notify(form.id ? 'Rumah sakit diperbarui' : 'Rumah sakit ditambahkan')
    } catch (cause) { setError(cause.message.includes('UNIQUE') ? 'IPRS sudah digunakan' : cause.message) }
  }

  const updateHospital = async (row, changes, message) => {
    try {
      const value = (key) => Object.prototype.hasOwnProperty.call(changes, key) ? changes[key] : row[key]
      await repo.updateRS(row.id, value('nama'), value('iprs'), value('tingkat_keramaian_grup'), value('wilayah_id'), value('aktif'), value('kontak_it') || [])
      await load()
      refresh()
      if (message) notify(message)
    } catch (error) {
      notify(error.message)
    }
  }

  const deleteHospital = async () => {
    try {
      await repo.deleteRS(deleteId)
      setDeleteId(null)
      await load()
      refresh()
      notify('Rumah sakit dihapus')
    } catch (error) {
      notify(error.message)
    }
  }

  const exportCsv = () => {
    const csv = toCsv([
      ['Nama', 'IPRS', 'Keramaian', 'Wilayah', 'Aktif', 'Kontak IT (JSON)'],
      ...rows.map((row) => [
        row.nama,
        row.iprs,
        row.tingkat_keramaian_grup,
        row.wilayah_nama || '',
        row.aktif ? 'Aktif' : 'Nonaktif',
        JSON.stringify(row.kontak_it || []),
      ]),
    ])
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `data-rumah-sakit-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
    notify('Data rumah sakit berhasil diekspor')
  }

  const downloadImportTemplate = () => {
    const csv = toCsv([
      ['Nama', 'IPRS', 'Keramaian', 'Wilayah', 'Aktif'],
      ['Contoh Rumah Sakit', 'CONTOH001', 'hijau', 'Wilayah 1', 'Aktif'],
    ])
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'template-import-rumah-sakit.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  const parseCsv = (text) => {
    const cleaned = text.replace(/^\ufeff/, '')
    const delimiter = (cleaned.match(/;/g)?.length || 0) > (cleaned.match(/,/g)?.length || 0) ? ';' : ','
    const matrix = []
    let row = []
    let value = ''
    let quoted = false

    for (let i = 0; i < cleaned.length; i++) {
      const char = cleaned[i]
      if (char === '"') {
        if (quoted && cleaned[i + 1] === '"') {
          value += '"'
          i++
        } else {
          quoted = !quoted
        }
      } else if (char === delimiter && !quoted) {
        row.push(value)
        value = ''
      } else if ((char === '\n' || char === '\r') && !quoted) {
        if (char === '\r' && cleaned[i + 1] === '\n') i++
        row.push(value)
        if (row.some((cell) => cell.trim())) matrix.push(row)
        row = []
        value = ''
      } else {
        value += char
      }
    }
    if (value || row.length) {
      row.push(value)
      if (row.some((cell) => cell.trim())) matrix.push(row)
    }
    return matrix
  }

  const chooseImportFile = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    setImportStatus(null)
    try {
      const matrix = parseCsv(await file.text())
      if (matrix.length < 2) throw new Error('File CSV tidak memiliki data')

      const headers = matrix[0].map((header) => header.trim().toLowerCase())
      const findColumn = (...names) => headers.findIndex((header) => names.includes(header))
      const namaIndex = findColumn('nama', 'nama rs', 'nama rumah sakit')
      const iprsIndex = findColumn('iprs', 'kode iprs')
      const grupIndex = findColumn('keramaian', 'tingkat keramaian', 'grup')
      const wilayahIndex = findColumn('wilayah')
      const aktifIndex = findColumn('aktif', 'status')
      const kontakIndex = findColumn('kontak it (json)', 'kontak_it')
      if (namaIndex < 0 || iprsIndex < 0) throw new Error('Header CSV wajib memuat Nama dan IPRS')

      const imported = []
      for (let i = 1; i < matrix.length; i++) {
        const cells = matrix[i]
        const nama = (cells[namaIndex] || '').trim()
        const iprs = (cells[iprsIndex] || '').trim()
        if (!nama || !iprs) throw new Error(`Baris ${i + 1}: Nama dan IPRS wajib diisi`)

        const rawGrup = (cells[grupIndex] || 'hijau').trim().toLowerCase()
        const grup = rawGrup === 'kuning' ? 'kuning' : rawGrup === 'merah' ? 'merah' : 'hijau'
        const rawAktif = (cells[aktifIndex] || '1').trim().toLowerCase()
        const aktif = ['0', 'false', 'nonaktif', 'tidak', 'off'].includes(rawAktif) ? 0 : 1
        const importedRow = {
          nama,
          iprs,
          grup,
          wilayah: wilayahIndex >= 0 ? (cells[wilayahIndex] || '').trim() : '',
          aktif,
        }
        if (kontakIndex >= 0 && (cells[kontakIndex] || '').trim()) {
          try {
            importedRow.kontak_it = JSON.parse(cells[kontakIndex])
          } catch {
            throw new Error(`Baris ${i + 1}: JSON Kontak IT tidak valid`)
          }
          if (!Array.isArray(importedRow.kontak_it)) throw new Error(`Baris ${i + 1}: JSON Kontak IT harus berupa daftar`)
        }
        imported.push(importedRow)
      }
      setPendingImport(imported)
      setConfirmImport(true)
    } catch (error) {
      setImportStatus({ type: 'error', message: error.message || 'File CSV tidak dapat dibaca' })
      notify(error.message || 'File CSV tidak dapat dibaca')
    } finally {
      event.target.value = ''
    }
  }

  const executeImport = async () => {
    setImportBusy(true)
    setImportStatus({ type: 'pending', message: `Mengimpor ${pendingImport.length} rumah sakit...` })
    try {
      const result = await repo.importRS(pendingImport)
      setConfirmImport(false)
      setPendingImport([])
      await load()
      refresh()
      const message = `${result.added} ditambahkan, ${result.updated} diperbarui`
      setImportStatus({ type: 'success', message })
      notify(message)
    } catch (error) {
      setConfirmImport(false)
      setPendingImport([])
      const message = error.message || 'Import rumah sakit gagal'
      setImportStatus({ type: 'error', message })
      notify(message)
    } finally {
      setImportBusy(false)
    }
  }
  const visible = rows.filter((row) => {
    const matchesColor = !filter || row.tingkat_keramaian_grup === filter
    const matchesWilayah = !wilayahFilter
      || (wilayahFilter === 'none' ? !row.wilayah_id : String(row.wilayah_id ?? '') === wilayahFilter)
    const matchesSearch = !search || `${row.nama} ${row.iprs}`.toLowerCase().includes(search.toLowerCase())
    return matchesColor && matchesWilayah && matchesSearch
  })
  const pagination = usePagination(visible, `${search}|${filter}|${wilayahFilter}`)

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="page-title">Rumah Sakit</h1>
        <div className="rs-import-actions grid grid-cols-2 gap-2 sm:flex">
          <input ref={inputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={chooseImportFile}/>
          {/* <button type="button" className="btn-secondary w-full px-3 sm:w-auto sm:px-5" onClick={() => inputRef.current?.click()}>⬆ Import</button> */}
          {/* <button type="button" className="btn-secondary w-full px-3 sm:w-auto sm:px-5" onClick={downloadImportTemplate}>Unduh Template</button> */}
          <button type="button" className="btn-secondary col-span-2 w-full px-3 sm:col-span-1 sm:w-auto sm:px-5" onClick={exportCsv}>⬇ Export CSV</button>
        </div>
      </div>
      {/* <p className="mt-2 text-sm text-slate-500">Template berisi kolom Nama, IPRS, Keramaian (hijau/kuning/merah), Wilayah, Aktif (Aktif/Nonaktif), dan satu baris contoh. Hapus atau ganti baris contoh sebelum import.</p> */}
      <form className="card rs-form mt-5 grid gap-3 md:grid-cols-4" onSubmit={submit}>
        <label><span className="label">Nama RS</span><input className="input" value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })}/></label>
        <label><span className="label">Kode IPRS</span><input className="input" value={form.iprs} onChange={(e) => setForm({ ...form, iprs: e.target.value })}/></label>
        <label><span className="label">Keramaian</span><select className="input" value={form.tingkat_keramaian_grup} onChange={(e) => setForm({ ...form, tingkat_keramaian_grup: e.target.value })}><option value="hijau">Hijau</option><option value="kuning">Kuning</option><option value="merah">Merah</option></select></label>
        <label><span className="label">Wilayah</span><select className="input" value={form.wilayah_id} onChange={(e) => setForm({ ...form, wilayah_id: e.target.value })}><option value="">-</option>{wilayah.map((w) => <option key={w.id} value={w.id}>{w.nama}</option>)}</select></label>
        <fieldset className="md:col-span-4">
          <legend className="label">Kontak No. IT</legend>
          <div className="grid gap-2">
            {form.kontak_it.map((contact, index) => (
              <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <input className="input" aria-label={`Nama kontak IT ${index + 1}`} placeholder="Nama kontak (opsional)" value={contact.nama || ''} onChange={(event) => updateContact(index, 'nama', event.target.value)}/>
                <input className="input" aria-label={`Nomor kontak IT ${index + 1}`} type="tel" placeholder="Nomor WhatsApp" value={contact.no_hp || ''} onChange={(event) => updateContact(index, 'no_hp', event.target.value)}/>
                <button className="btn-secondary" type="button" onClick={() => setForm((current) => ({ ...current, kontak_it: current.kontak_it.filter((_, contactIndex) => contactIndex !== index) }))}>Hapus</button>
              </div>
            ))}
            <button className="btn-secondary justify-self-start" type="button" onClick={() => setForm((current) => ({ ...current, kontak_it: [...current.kontak_it, { nama: '', no_hp: '' }] }))}>+ Tambah kontak IT</button>
          </div>
        </fieldset>
        <div className="md:col-span-4 flex items-end gap-2"><button className="btn-primary flex-1" type="submit">{form.id ? 'Simpan' : 'Tambah'}</button>{form.id && <button type="button" className="btn-secondary" onClick={() => setForm(emptyForm())}>Batal</button>}</div>
        {error && <p className="text-sm text-red-600 md:col-span-4">{error}</p>}
      </form>
      <div className="mt-5 grid gap-2 sm:grid-cols-3 md:flex">
        <input className="input w-full sm:max-w-none md:max-w-xs" placeholder="Cari nama atau IPRS..." value={search} onChange={(e) => updateSearch(e.target.value)}/>
        <select aria-label="Filter warna keramaian" className="input w-full sm:max-w-none md:max-w-xs" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">Semua warna</option><option value="hijau">Hijau</option><option value="kuning">Kuning</option><option value="merah">Merah</option></select>
        <select aria-label="Filter wilayah" className="input w-full sm:max-w-none md:max-w-xs" value={wilayahFilter} onChange={(e) => setWilayahFilter(e.target.value)}>
          <option value="">Semua wilayah</option>
          <option value="none">Tanpa wilayah</option>
          {wilayah.map((w) => <option key={w.id} value={String(w.id)}>{w.nama}</option>)}
        </select>
      </div>
      {importStatus && <p className={`mt-3 text-sm ${importStatus.type === 'error' ? 'text-red-700' : importStatus.type === 'success' ? 'text-green-700' : 'text-body'}`} role={importStatus.type === 'error' ? 'alert' : 'status'}>{importStatus.message}</p>}
      <div className="rs-table-wrap mt-3 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="table rs-table">
          <thead><tr><th>No</th><th>Nama</th><th>IPRS</th><th>Kontak IT</th><th>Keramaian</th><th>Wilayah</th><th>Aktif</th><th>Aksi</th></tr></thead>
          <tbody>{pagination.rows.map((row, index) => {
            const iprsHref = toIprsHref(row.iprs)
            return (
            <tr key={row.id}>
              <td className="row-number" data-label="No">{pagination.startIndex + index + 1}</td>
              <td className="font-medium" data-label="Nama">{row.nama}</td>
              <td data-label="IPRS">
                {iprsHref ? (
                  <a
                    href={iprsHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-primary-600 underline decoration-primary-500/40 underline-offset-2 hover:text-primary-700 hover:decoration-primary-700"
                  >
                    {row.iprs}
                  </a>
                ) : (
                  row.iprs
                )}
              </td>
              <td data-label="Kontak IT">
                {row.kontak_it?.length ? (
                  <div className="grid gap-1">
                    {row.kontak_it.map((contact, contactIndex) => (
                      <a
                        key={`${contact.no_hp}-${contactIndex}`}
                        href={toWhatsAppHref(contact.no_hp)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-primary-600 underline decoration-primary-500/40 underline-offset-2 hover:text-primary-700"
                        aria-label={`Chat WhatsApp ${contact.nama || contact.no_hp}`}
                      >
                        {contact.nama ? `${contact.nama}: ` : ''}{contact.no_hp}
                      </a>
                    ))}
                  </div>
                ) : '-'}
              </td>
              <td data-label="Keramaian">
                <select aria-label={`Keramaian ${row.nama}`} className="rounded-lg border border-slate-200 px-2 py-1" value={row.tingkat_keramaian_grup} onChange={(event) => updateHospital(row, { tingkat_keramaian_grup: event.target.value }, 'Warna keramaian diperbarui')}><option value="hijau">Hijau</option><option value="kuning">Kuning</option><option value="merah">Merah</option></select> <BadgeKeramaian value={row.tingkat_keramaian_grup}/>
              </td>
              <td data-label="Wilayah">
                <select aria-label={`Wilayah ${row.nama}`} className="rounded-lg border border-slate-200 px-2 py-1 text-sm" value={row.wilayah_id || ''} onChange={(event) => updateHospital(row, { wilayah_id: event.target.value || null }, 'Wilayah diperbarui')}><option value="">-</option>{wilayah.map((w) => <option key={w.id} value={w.id}>{w.nama}</option>)}</select>
                <span className="rs-wilayah-name text-xs text-slate-400">{row.wilayah_nama || '-'}</span>
              </td>
              <td data-label="Aktif"><label className="toggle"><input aria-label={`Status aktif ${row.nama}`} type="checkbox" checked={!!row.aktif} onChange={(event) => updateHospital(row, { aktif: event.target.checked ? 1 : 0 })}/><span/></label></td>
              <td className="rs-actions text-right" data-label="Aksi"><button className="btn-link" onClick={() => setForm({ ...row, kontak_it: row.kontak_it || [] })}>Edit</button><button className="btn-link text-red-600" onClick={() => setDeleteId(row.id)}>Hapus</button></td>
            </tr>
          )})}</tbody>
        </table>
        <Pagination pagination={pagination} />
        {!visible.length && <div className="empty-state">Tidak ada rumah sakit ditemukan.</div>}
      </div>
      {toast && <div className="toast">{toast}</div>}
      <ConfirmDialog open={!!deleteId} title="Hapus rumah sakit?" message="Hasil jaga yang terhubung dengan rumah sakit ini juga akan terhapus." destructive confirmText="Hapus" onConfirm={deleteHospital} onCancel={() => setDeleteId(null)}/>
      <ConfirmDialog
        open={confirmImport}
        title="Import data rumah sakit?"
        message={`${pendingImport.length} baris akan diproses. Rumah sakit dengan Kode IPRS yang sama akan diperbarui; wilayah baru akan ditambahkan otomatis.`}
        confirmText={importBusy ? 'Mengimpor...' : 'Import'}
        busy={importBusy}
        onConfirm={executeImport}
        onCancel={() => { setConfirmImport(false); setPendingImport([]); setImportStatus(null) }}
      />
    </div>
  )
}
