import { useEffect, useRef, useState } from 'react'
import { repo } from '../db/repo'
import { useDb } from '../context/DbContext'
import BadgeKeramaian from '../components/BadgeKeramaian'
import ConfirmDialog from '../components/ConfirmDialog'
import { toCsv } from '../lib/format'

export default function RumahSakit() {
  const { refresh } = useDb()
  const [rows, setRows] = useState([])
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('')
  const [form, setForm] = useState({ id: null, nama: '', iprs: '', tingkat_keramaian_grup: 'hijau', wilayah_id: '', aktif: 1 })
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [deleteId, setDeleteId] = useState(null)
  const [wilayah, setWilayah] = useState([])
  const inputRef = useRef(null)
  const [pendingImport, setPendingImport] = useState([])
  const [confirmImport, setConfirmImport] = useState(false)
  const load = () => {
    setRows(repo.rumahSakit())
    setWilayah(repo.wilayahAll())
  }
  useEffect(load, [])

  const notify = (message) => { setToast(message); setTimeout(() => setToast(''), 2600) }
  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (!form.nama.trim() || !form.iprs.trim()) return setError('Nama dan IPRS wajib diisi')
    try {
      if (form.id) await repo.updateRS(form.id, form.nama.trim(), form.iprs.trim(), form.tingkat_keramaian_grup, form.wilayah_id || null, Number(form.aktif))
      else await repo.addRS(form.nama.trim(), form.iprs.trim(), form.tingkat_keramaian_grup, form.wilayah_id || null, Number(form.aktif))
      setForm({ id: null, nama: '', iprs: '', tingkat_keramaian_grup: 'hijau', wilayah_id: '', aktif: 1 })
      load(); refresh(); notify(form.id ? 'Rumah sakit diperbarui' : 'Rumah sakit ditambahkan')
    } catch (cause) { setError(cause.message.includes('UNIQUE') ? 'IPRS sudah digunakan' : cause.message) }
  }

  const exportCsv = () => {
    const csv = toCsv([
      ['Nama', 'IPRS', 'Keramaian', 'Wilayah', 'Aktif'],
      ...rows.map((row) => [
        row.nama,
        row.iprs,
        row.tingkat_keramaian_grup,
        row.wilayah_nama || '',
        row.aktif ? 'Aktif' : 'Nonaktif',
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
      if (namaIndex < 0 || iprsIndex < 0) throw new Error('Header CSV wajib memuat Nama dan IPRS')

      const imported = []
      for (let i = 1; i < matrix.length; i++) {
        const cells = matrix[i]
        const nama = (cells[namaIndex] || '').trim()
        const iprs = (cells[iprsIndex] || '').trim()
        if (!nama || !iprs) throw new Error(`Baris ${i + 1}: Nama dan IPRS wajib diisi`)

        const rawGrup = (grupIndex >= 0 ? cells[grupIndex] : 'hijau').trim().toLowerCase()
        const grup = rawGrup === 'kuning' ? 'kuning' : rawGrup === 'merah' ? 'merah' : 'hijau'
        const rawAktif = (aktifIndex >= 0 ? cells[aktifIndex] : '1').trim().toLowerCase()
        const aktif = ['0', 'false', 'nonaktif', 'tidak', 'off'].includes(rawAktif) ? 0 : 1
        imported.push({
          nama,
          iprs,
          grup,
          wilayah: wilayahIndex >= 0 ? (cells[wilayahIndex] || '').trim() : '',
          aktif,
        })
      }
      setPendingImport(imported)
      setConfirmImport(true)
    } catch (error) {
      notify(error.message || 'File CSV tidak dapat dibaca')
    } finally {
      event.target.value = ''
    }
  }

  const executeImport = async () => {
    try {
      const result = await repo.importRS(pendingImport)
      setConfirmImport(false)
      setPendingImport([])
      load()
      refresh()
      notify(`${result.added} ditambahkan, ${result.updated} diperbarui`)
    } catch (error) {
      setConfirmImport(false)
      setPendingImport([])
      notify(error.message)
    }
  }
  const visible = rows.filter((row) => (!filter || row.tingkat_keramaian_grup === filter) && (!search || `${row.nama} ${row.iprs}`.toLowerCase().includes(search.toLowerCase())))

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Rumah Sakit</h1>
        <div className="flex gap-2">
          <input ref={inputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={chooseImportFile}/>
          <button type="button" className="btn-secondary" onClick={() => inputRef.current?.click()}>⬆ Import</button>
          <button type="button" className="btn-secondary" onClick={downloadImportTemplate}>Unduh Template</button>
          <button type="button" className="btn-secondary" onClick={exportCsv}>⬇ Export CSV</button>
        </div>
      </div>
      <p className="mt-2 text-sm text-slate-500">Template berisi kolom Nama, IPRS, Keramaian (hijau/kuning/merah), Wilayah, Aktif (Aktif/Nonaktif), dan satu baris contoh. Hapus atau ganti baris contoh sebelum import.</p>
      <form className="card mt-5 grid gap-3 md:grid-cols-4" onSubmit={submit}>
        <label><span className="label">Nama RS</span><input className="input" value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })}/></label>
        <label><span className="label">Kode IPRS</span><input className="input" value={form.iprs} onChange={(e) => setForm({ ...form, iprs: e.target.value })}/></label>
        <label><span className="label">Keramaian</span><select className="input" value={form.tingkat_keramaian_grup} onChange={(e) => setForm({ ...form, tingkat_keramaian_grup: e.target.value })}><option value="hijau">Hijau</option><option value="kuning">Kuning</option><option value="merah">Merah</option></select></label>
        <label><span className="label">Wilayah</span><select className="input" value={form.wilayah_id} onChange={(e) => setForm({ ...form, wilayah_id: e.target.value })}><option value="">-</option>{wilayah.map((w) => <option key={w.id} value={w.id}>{w.nama}</option>)}</select></label>
        <div className="md:col-span-4 flex items-end gap-2"><button className="btn-primary flex-1" type="submit">{form.id ? 'Simpan' : 'Tambah'}</button>{form.id && <button type="button" className="btn-secondary" onClick={() => setForm({ id: null, nama: '', iprs: '', tingkat_keramaian_grup: 'hijau', wilayah_id: '', aktif: 1 })}>Batal</button>}</div>
        {error && <p className="text-sm text-red-600 md:col-span-4">{error}</p>}
      </form>
      <div className="mt-5 flex flex-wrap gap-2"><input className="input max-w-xs" placeholder="Cari nama atau IPRS..." value={search} onChange={(e) => setSearch(e.target.value)}/><select className="input max-w-xs" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">Semua warna</option><option value="hijau">Hijau</option><option value="kuning">Kuning</option><option value="merah">Merah</option></select></div>
      <div className="mt-3 overflow-x-auto rounded-2xl border border-slate-200 bg-white"><table className="table"><thead><tr><th>Nama</th><th>IPRS</th><th>Keramaian</th><th>Wilayah</th><th>Aktif</th><th></th></tr></thead><tbody>{visible.map((row) => <tr key={row.id}><td className="font-medium">{row.nama}</td><td>{row.iprs}</td><td><select className="rounded-lg border border-slate-200 px-2 py-1" value={row.tingkat_keramaian_grup} onChange={async (e) => { await repo.updateRS(row.id, row.nama, row.iprs, e.target.value, row.wilayah_id, row.aktif); load(); refresh(); notify('Warna keramaian diperbarui') }}><option value="hijau">Hijau</option><option value="kuning">Kuning</option><option value="merah">Merah</option></select> <BadgeKeramaian value={row.tingkat_keramaian_grup}/></td><td><select className="rounded-lg border border-slate-200 px-2 py-1 text-sm" value={row.wilayah_id || ''} onChange={async (e) => { await repo.updateRS(row.id, row.nama, row.iprs, row.tingkat_keramaian_grup, e.target.value || null, row.aktif); load(); refresh(); notify('Wilayah diperbarui') }}><option value="">-</option>{wilayah.map((w) => <option key={w.id} value={w.id}>{w.nama}</option>)}</select> <span className="text-xs text-slate-400">{row.wilayah_nama || '-'}</span></td><td><label className="toggle"><input type="checkbox" checked={!!row.aktif} onChange={async (e) => { await repo.updateRS(row.id, row.nama, row.iprs, row.tingkat_keramaian_grup, row.wilayah_id, e.target.checked ? 1 : 0); load(); refresh() }}/><span/></label></td><td className="text-right"><button className="btn-link" onClick={() => setForm({ ...row })}>Edit</button><button className="btn-link text-red-600" onClick={() => setDeleteId(row.id)}>Hapus</button></td></tr>)}</tbody></table>{!visible.length && <div className="empty-state">Tidak ada rumah sakit ditemukan.</div>}</div>
      {toast && <div className="toast">{toast}</div>}
      <ConfirmDialog open={!!deleteId} title="Hapus rumah sakit?" message="Hasil jaga yang terhubung dengan rumah sakit ini juga akan terhapus." destructive confirmText="Hapus" onConfirm={async () => { await repo.deleteRS(deleteId); setDeleteId(null); load(); refresh(); notify('Rumah sakit dihapus') }} onCancel={() => setDeleteId(null)}/>
      <ConfirmDialog
        open={confirmImport}
        title="Import data rumah sakit?"
        message={`${pendingImport.length} baris akan diproses. Rumah sakit dengan Kode IPRS yang sama akan diperbarui; wilayah baru akan ditambahkan otomatis.`}
        confirmText="Import"
        onConfirm={executeImport}
        onCancel={() => { setConfirmImport(false); setPendingImport([]) }}
      />
    </div>
  )
}
