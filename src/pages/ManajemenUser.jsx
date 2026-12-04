import { useEffect, useState } from 'react'
import { repo } from '../db/repo'
import ConfirmDialog from '../components/ConfirmDialog'
import Pagination from '../components/Pagination'
import { usePagination } from '../hooks/usePagination'

const emptyAccount = { id: null, nama: '', username: '', password: '', jabatan_id: '', aktif: 1 }
const emptyJabatan = { id: null, nama: '' }

export default function ManajemenUser() {
  const [accounts, setAccounts] = useState([])
  const [jabatans, setJabatans] = useState([])
  const [accountForm, setAccountForm] = useState(emptyAccount)
  const [jabatanForm, setJabatanForm] = useState(emptyJabatan)
  const [deleteAccountId, setDeleteAccountId] = useState(null)
  const [deleteJabatanId, setDeleteJabatanId] = useState(null)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const accountPagination = usePagination(accounts)
  const jabatanPagination = usePagination(jabatans)
  const notify = (message) => { setToast(message); setTimeout(() => setToast(''), 2600) }

  const load = async () => {
    try {
      const [accountRows, jabatanRows] = await Promise.all([repo.loginAccounts(), repo.jabatan()])
      setAccounts(accountRows)
      setJabatans(jabatanRows)
    } catch (cause) {
      setError(cause.message)
    }
  }

  useEffect(() => { load().catch((cause) => setError(cause.message)) }, [])

  const submitAccount = async (event) => {
    event.preventDefault()
    setError('')
    try {
      const values = [
        accountForm.nama.trim(),
        accountForm.username.trim().toLowerCase(),
        accountForm.password,
        accountForm.jabatan_id || null,
        Number(accountForm.aktif),
      ]
      if (accountForm.id) await repo.updateLoginAccount(accountForm.id, ...values)
      else await repo.addLoginAccount(...values)
      setAccountForm(emptyAccount)
      await load()
      notify(accountForm.id ? 'Akun diperbarui' : 'Akun login dibuat')
    } catch (cause) {
      setError(cause.message)
    }
  }

  const submitJabatan = async (event) => {
    event.preventDefault()
    setError('')
    if (!jabatanForm.nama.trim()) return setError('Nama jabatan wajib diisi')
    try {
      if (jabatanForm.id) await repo.updateJabatan(jabatanForm.id, jabatanForm.nama.trim())
      else await repo.addJabatan(jabatanForm.nama.trim())
      setJabatanForm(emptyJabatan)
      await load()
      notify(jabatanForm.id ? 'Jabatan diperbarui' : 'Jabatan ditambahkan')
    } catch (cause) {
      setError(cause.message)
    }
  }

  const deleteAccount = async () => {
    try {
      await repo.deleteLoginAccount(deleteAccountId)
      setDeleteAccountId(null)
      await load()
      notify('Akun login dihapus')
    } catch (cause) {
      setError(cause.message)
    }
  }

  const deleteJabatan = async () => {
    try {
      await repo.deleteJabatan(deleteJabatanId)
      setDeleteJabatanId(null)
      await load()
      notify('Jabatan dihapus')
    } catch (cause) {
      setError(cause.message)
    }
  }

  return (
    <div>
      <h1 className="page-title">Manajemen User</h1>
      <p className="mt-2 text-sm text-body">
        {/* Semua akun aktif memiliki akses penuh ke aplikasi. Password disimpan dalam bentuk hash. */}
      </p>

      <section className="card mt-5">
        <h2 className="text-lg font-bold">Akun Login</h2>
        <form className="mt-4 grid gap-3 md:grid-cols-3" onSubmit={submitAccount}>
          <label>
            <span className="label">Nama</span>
            <input className="input" required maxLength={100} value={accountForm.nama} onChange={(event) => setAccountForm({ ...accountForm, nama: event.target.value })} />
          </label>
          <label>
            <span className="label">Email</span>
            <input className="input" type="email" required maxLength={254} autoComplete="email" placeholder="nama@email.com" value={accountForm.username} onChange={(event) => setAccountForm({ ...accountForm, username: event.target.value })} />
          </label>
          <label>
            <span className="label">{accountForm.id ? 'Password baru (opsional)' : 'Password'}</span>
            <input className="input" type="password" autoComplete="new-password" minLength={8} maxLength={256} required={!accountForm.id} value={accountForm.password} onChange={(event) => setAccountForm({ ...accountForm, password: event.target.value })} />
          </label>
          <label>
            <span className="label">Jabatan</span>
            <select className="input" value={accountForm.jabatan_id || ''} onChange={(event) => setAccountForm({ ...accountForm, jabatan_id: event.target.value })}>
              <option value="">- Pilih jabatan -</option>
              {jabatans.map((jabatan) => <option key={jabatan.id} value={jabatan.id}>{jabatan.nama}</option>)}
            </select>
          </label>
          <label>
            <span className="label">Status akun</span>
            <select className="input" value={accountForm.aktif} onChange={(event) => setAccountForm({ ...accountForm, aktif: Number(event.target.value) })}>
              <option value="1">Aktif</option>
              <option value="0">Nonaktif</option>
            </select>
          </label>
          <div className="flex items-end gap-2">
            <button className="btn-primary flex-1" type="submit">{accountForm.id ? 'Simpan akun' : 'Buat akun'}</button>
            {accountForm.id && <button className="btn-secondary" type="button" onClick={() => setAccountForm(emptyAccount)}>Batal</button>}
          </div>
        </form>

        <div className="mt-5 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="table">
            <thead><tr><th>No</th><th>Nama</th><th>Email</th><th>Jabatan</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>{accountPagination.rows.map((account, index) => (
              <tr key={account.id}>
                <td className="row-number">{accountPagination.startIndex + index + 1}</td>
                <td className="font-medium">{account.nama}</td>
                <td>{account.username}</td>
                <td>{account.jabatan_nama || '-'}</td>
                <td>{account.aktif ? 'Aktif' : 'Nonaktif'}</td>
                <td className="text-right whitespace-nowrap">
                  <button className="btn-link" type="button" onClick={() => setAccountForm({ ...account, password: '', jabatan_id: account.jabatan_id || '' })}>Edit</button>
                  <button className="btn-link text-red-600" type="button" onClick={() => setDeleteAccountId(account.id)}>Hapus</button>
                </td>
              </tr>
            ))}</tbody>
          </table>
          <Pagination pagination={accountPagination} />
          {!accounts.length && <div className="empty-state">Belum ada akun login tambahan.</div>}
        </div>
      </section>

      <section className="card mt-5">
        <h2 className="text-lg font-bold">Master Jabatan</h2>
        <form className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]" onSubmit={submitJabatan}>
          <label>
            <span className="label">Nama jabatan</span>
            <input className="input" required maxLength={100} value={jabatanForm.nama} onChange={(event) => setJabatanForm({ ...jabatanForm, nama: event.target.value })} />
          </label>
          <div className="flex items-end gap-2">
            <button className="btn-primary" type="submit">{jabatanForm.id ? 'Simpan' : 'Tambah jabatan'}</button>
            {jabatanForm.id && <button className="btn-secondary" type="button" onClick={() => setJabatanForm(emptyJabatan)}>Batal</button>}
          </div>
        </form>
        <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="table">
            <thead><tr><th>No</th><th>Nama jabatan</th><th>Digunakan akun</th><th>Aksi</th></tr></thead>
            <tbody>{jabatanPagination.rows.map((jabatan, index) => (
              <tr key={jabatan.id}>
                <td className="row-number">{jabatanPagination.startIndex + index + 1}</td>
                <td className="font-medium">{jabatan.nama}</td>
                <td>{accounts.filter((account) => account.jabatan_id === jabatan.id).length}</td>
                <td className="text-right whitespace-nowrap">
                  <button className="btn-link" type="button" onClick={() => setJabatanForm({ ...jabatan })}>Edit</button>
                  <button className="btn-link text-red-600" type="button" onClick={() => setDeleteJabatanId(jabatan.id)}>Hapus</button>
                </td>
              </tr>
            ))}</tbody>
          </table>
          <Pagination pagination={jabatanPagination} />
          {!jabatans.length && <div className="empty-state">Belum ada master jabatan.</div>}
        </div>
      </section>

      {error && <p className="mt-4 text-sm text-red-700" role="alert">{error}</p>}
      {toast && <div className="toast" role="status">{toast}</div>}
      <ConfirmDialog
        open={!!deleteAccountId}
        title="Hapus akun login?"
        message="Akun ini tidak dapat digunakan untuk login lagi."
        destructive
        confirmText="Hapus"
        onConfirm={deleteAccount}
        onCancel={() => setDeleteAccountId(null)}
      />
      <ConfirmDialog
        open={!!deleteJabatanId}
        title="Hapus jabatan?"
        message="Jabatan yang sedang dipakai akun akan dikosongkan dari akun tersebut."
        destructive
        confirmText="Hapus"
        onConfirm={deleteJabatan}
        onCancel={() => setDeleteJabatanId(null)}
      />
    </div>
  )
}
