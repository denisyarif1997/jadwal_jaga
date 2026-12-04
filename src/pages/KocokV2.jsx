import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { repo } from '../db/repo'
import { kocokSatuWilayah } from '../lib/fairShuffle'
import { emojiKeramaian, formatTanggalHari } from '../lib/format'
import ConfirmDialog from '../components/ConfirmDialog'
import { useDb } from '../context/DbContext'

export default function KocokV2() {
  const { refresh } = useDb()
  const [tanggal, setTanggal] = useState(todayLocal())
  const [users, setUsers] = useState([])
  const [rsList, setRsList] = useState([])
  const [wilayahList, setWilayahList] = useState([])
  const [shiftList, setShiftList] = useState([])
  const [selectedShiftId, setSelectedShiftId] = useState('')
  const [assignedRoles, setAssignedRoles] = useState({})
  const [hasil, setHasil] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadingSaved, setLoadingSaved] = useState(true)
  const [saving, setSaving] = useState(false)
  const [scheduleSaved, setScheduleSaved] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [shareUrl, setShareUrl] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [toast, setToast] = useState('')
  const toastTimer = useRef(null)
  const activeUsers = useMemo(() => users.filter((user) => user.aktif === 1), [users])
  const activeWilayah = useMemo(() => wilayahList.filter((item) => item.aktif === 1), [wilayahList])
  const activeShifts = useMemo(() => shiftList.filter((item) => item.aktif === 1), [shiftList])
  const shiftMap = useMemo(() => new Map(shiftList.map((shift) => [shift.id, shift])), [shiftList])
  const userMap = useMemo(() => new Map(users.map((user) => [user.id, user])), [users])

  const notify = useCallback((message) => {
    setToast(message)
    clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 2600)
  }, [])

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const [userRows, hospitals, regions, shifts] = await Promise.all([
          repo.users(),
          repo.activeRS(),
          repo.wilayah(),
          repo.shiftAll(),
        ])
        if (!alive) return
        setUsers(userRows)
        setRsList(hospitals)
        setWilayahList(regions)
        setShiftList(shifts)
        setAssignedRoles({})
        const firstActiveShift = shifts.find((shift) => shift.aktif === 1) ?? shifts[0]
        if (firstActiveShift) setSelectedShiftId(String(firstActiveShift.id))
      } catch (error) {
        if (alive) notify(error.message)
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
      clearTimeout(toastTimer.current)
    }
  }, [notify])

  useEffect(() => {
    if (loading) return undefined
    let alive = true
    repo.existingDateV2(tanggal, selectedShiftId || undefined)
      .then((rows) => {
        if (!alive) return
        if (!rows.length) {
          setHasil(null)
          setScheduleSaved(false)
          return
        }
        const scheduleRows = selectedShiftId
          ? rows
          : rows.filter((row) => row.shift_id === rows[0].shift_id)
        setScheduleSaved(true)
        if (!selectedShiftId) setSelectedShiftId(String(scheduleRows[0].shift_id || ''))
        setHasil(scheduleRows.map((row) => ({
          rumah_sakit_id: row.rumah_sakit_id,
          wilayah_id: row.wilayah_id,
          shift_id: row.shift_id,
          dispatcher_id: row.dispatcher_id,
          resolver_id: row.resolver_id,
        })))
      })
      .catch((error) => {
        if (alive) {
          setScheduleSaved(false)
          notify(error.message)
        }
      })
      .finally(() => {
        if (alive) setLoadingSaved(false)
      })
    return () => { alive = false }
  }, [loading, notify, selectedShiftId, tanggal])

  const assignRole = (userId, role) => {
    setAssignedRoles((current) => ({ ...current, [userId]: role }))
    setHasil(null)
    setScheduleSaved(false)
    setShareUrl('')
  }

  const runShuffle = (wilayahId = null) => {
    if (loading || loadingSaved || saving) return
    if (!selectedShiftId) return notify('Pilih shift jaga')
    if (!rsList.length) return notify('Belum ada rumah sakit aktif')
    if (!activeWilayah.length) return notify('Belum ada master wilayah. Tambah dulu di menu Wilayah.')

    const wilayahIds = new Set(activeWilayah.map((wilayah) => wilayah.id))
    const targetWilayah = wilayahId === null
      ? activeWilayah
      : activeWilayah.filter((wilayah) => wilayah.id === wilayahId)
    if (!targetWilayah.length) return notify('Wilayah tidak ditemukan atau sedang nonaktif')

    const targetWilayahIds = new Set(targetWilayah.map((wilayah) => wilayah.id))
    const targetHospitals = rsList.filter((rs) => targetWilayahIds.has(rs.wilayah_id))
    const withoutRegion = rsList.filter((rs) => !wilayahIds.has(rs.wilayah_id))
    if (wilayahId === null && withoutRegion.length) {
      return notify(`${withoutRegion.length} rumah sakit belum dipetakan ke wilayah aktif`)
    }
    if (!targetHospitals.length) return notify('Tidak ada rumah sakit aktif di wilayah ini')

    const newResults = []
    for (const wilayah of targetWilayah) {
      const regionHospitals = rsList.filter((rs) => rs.wilayah_id === wilayah.id)
      if (!regionHospitals.length) continue
      const regionDispatchers = activeUsers.filter((user) => assignedRoles[user.id] === 'dispatcher' && user.wilayah_id === wilayah.id)
      const regionResolvers = activeUsers.filter((user) => assignedRoles[user.id] === 'resolver' && user.wilayah_id === wilayah.id)
      if (!regionDispatchers.length) return notify(`Pilih Dispatcher yang hadir di wilayah ${wilayah.nama}`)
      if (!regionResolvers.length) return notify(`Pilih Resolver yang hadir di wilayah ${wilayah.nama}`)

      const dispatcherResults = kocokSatuWilayah({
        wilayah,
        rumahSakit: regionHospitals,
        supports: regionDispatchers,
        riwayat: [],
        shiftId: Number(selectedShiftId),
      }).detail
      const resolverResults = kocokSatuWilayah({
        wilayah,
        rumahSakit: regionHospitals,
        supports: regionResolvers,
        riwayat: [],
        shiftId: Number(selectedShiftId),
      }).detail
      const resolverByHospital = new Map(resolverResults.map((item) => [item.rumah_sakit_id, item.user_id]))

      for (const item of dispatcherResults) {
        newResults.push({
          rumah_sakit_id: item.rumah_sakit_id,
          wilayah_id: wilayah.id,
          shift_id: Number(selectedShiftId),
          dispatcher_id: item.user_id,
          resolver_id: resolverByHospital.get(item.rumah_sakit_id),
        })
      }
    }

    if (!newResults.length) return notify('Tidak ada rumah sakit pada wilayah yang memiliki petugas aktif')
    if (wilayahId === null) {
      setHasil(newResults)
      setScheduleSaved(false)
      setShareUrl('')
      notify('Pengocokan semua wilayah selesai')
    } else {
      setHasil((current) => [
        ...(current ?? []).filter((item) => item.wilayah_id !== wilayahId),
        ...newResults,
      ])
      setScheduleSaved(false)
      setShareUrl('')
      notify(`Pengocokan wilayah ${targetWilayah[0].nama} selesai`)
    }
  }

  const executeSave = async () => {
    if (!hasil || saving) return
    setSaving(true)
    try {
      await repo.saveBatchV2(crypto.randomUUID(), tanggal, hasil)
      refresh()
      setConfirmOpen(false)
      setScheduleSaved(true)
      setShareUrl('')
      notify('Jadwal Kocok Jaga V2 berhasil disimpan')
    } catch (error) {
      notify(error.message)
    } finally {
      setSaving(false)
    }
  }

  const save = async () => {
    if (!hasil || saving) return
    try {
      if ((await repo.existingDateV2(tanggal, Number(selectedShiftId))).length) setConfirmOpen(true)
      else await executeSave()
    } catch (error) {
      notify(error.message)
    }
  }

  const shareSchedule = async () => {
    if (!scheduleSaved) return notify('Simpan jadwal terlebih dahulu sebelum membagikannya')
    if (shareUrl) {
      try {
        await navigator.clipboard.writeText(shareUrl)
        notify('Link jadwal berhasil disalin')
      } catch {
        notify('Link tersedia di kolom bawah tombol untuk disalin manual')
      }
      return
    }

    setSharing(true)
    try {
      const { token } = await repo.createScheduleShare('v2', tanggal, Number(selectedShiftId))
      const url = `${window.location.origin}${window.location.pathname}#/bagikan/${token}`
      setShareUrl(url)
      try {
        await navigator.clipboard.writeText(url)
        notify('Link jadwal berhasil dibuat dan disalin')
      } catch {
        notify('Link dibuat. Salin dari kolom yang tersedia.')
      }
    } catch (error) {
      notify(error.message)
    } finally {
      setSharing(false)
    }
  }

  const copyText = async () => {
    if (!hasil) return
    const lines = ['*JADWAL JAGA V2 — DISPATCHER & RESOLVER*', `*${formatTanggalHari(tanggal)}*`]
    const shift = shiftMap.get(Number(selectedShiftId))
    if (shift) {
      const jam = shift.jam_mulai || shift.jam_selesai
        ? ` (${shift.jam_mulai || '-'} - ${shift.jam_selesai || '-'})`
        : ''
      lines.push(`Shift: ${shift.nama}${jam}`)
    }
    for (const wilayah of activeWilayah) {
      const regionResults = hasil
        .filter((item) => item.wilayah_id === wilayah.id)
        .sort((a, b) => {
          const dispatcherOrder = (userMap.get(a.dispatcher_id)?.nama || '').localeCompare(
            userMap.get(b.dispatcher_id)?.nama || '',
            'id',
            { numeric: true, sensitivity: 'base' },
          )
          if (dispatcherOrder) return dispatcherOrder
          return (rsList.find((rs) => rs.id === a.rumah_sakit_id)?.nama || '').localeCompare(
            rsList.find((rs) => rs.id === b.rumah_sakit_id)?.nama || '',
            'id',
            { numeric: true, sensitivity: 'base' },
          )
        })
      if (!regionResults.length) continue
      lines.push('', `*${wilayah.nama}*`)
      let previousDispatcherId = null
      for (const item of regionResults) {
        const rs = rsList.find((hospital) => hospital.id === item.rumah_sakit_id)
        if (previousDispatcherId !== item.dispatcher_id) {
          lines.push('', `*Dispatcher: ${userMap.get(item.dispatcher_id)?.nama || '-'}*`)
          previousDispatcherId = item.dispatcher_id
        }
        lines.push(`${emojiKeramaian(rs?.tingkat_keramaian_grup)} ${rs?.nama || '-'}`)
        lines.push(`   Resolver: ${userMap.get(item.resolver_id)?.nama || '-'}`)
      }
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      notify('Jadwal berhasil disalin untuk WhatsApp')
    } catch {
      notify('Gagal menyalin. Izinkan akses clipboard di browser lalu coba lagi.')
    }
  }

  return (
    <div>
      <header className="mb-6 border-b border-[color:var(--border)] pb-5">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.18em] text-body">Penjadwalan harian</p>
        <h1 className="page-title">Kocok Jaga V2</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-body">
          Pilih peran setiap nama; satu user hanya dapat menjadi Dispatcher atau Resolver. Kocok semua wilayah sekaligus atau wilayah satu per satu.
        </p>
      </header>

      <section className="card mb-5 grid gap-5 md:grid-cols-2">
        <label>
          <span className="label">Tanggal jaga</span>
          <input className="input" type="date" value={tanggal} onChange={(event) => {
            setLoadingSaved(true)
            setTanggal(event.target.value)
            setHasil(null)
            setScheduleSaved(false)
            setShareUrl('')
          }} />
        </label>
        <label>
          <span className="label">Shift jaga</span>
          <select className="input" value={selectedShiftId} onChange={(event) => {
            setLoadingSaved(true)
            setSelectedShiftId(event.target.value)
            setHasil(null)
            setScheduleSaved(false)
            setShareUrl('')
          }}>
            <option value="">Pilih shift</option>
            {activeShifts.map((shift) => (
              <option key={shift.id} value={shift.id}>
                {shift.nama}{shift.jam_mulai || shift.jam_selesai ? ` (${shift.jam_mulai || '-'} - ${shift.jam_selesai || '-'})` : ''}
              </option>
            ))}
          </select>
        </label>
        <UserRoleList
          users={users}
          wilayahList={wilayahList}
          assignedRoles={assignedRoles}
          onChange={assignRole}
        />
      </section>

      <section className="mb-5">
        <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.12em] text-body">Kocok berdasarkan Wilayah</h2>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {activeWilayah.map((wilayah) => {
            const hospitalCount = rsList.filter((rs) => rs.wilayah_id === wilayah.id).length
            const dispatcherCount = activeUsers.filter((user) => assignedRoles[user.id] === 'dispatcher' && user.wilayah_id === wilayah.id).length
            const resolverCount = activeUsers.filter((user) => assignedRoles[user.id] === 'resolver' && user.wilayah_id === wilayah.id).length
            return (
              <section key={wilayah.id} className="card p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="font-bold">{wilayah.nama}</p>
                    <p className="text-xs text-body">{hospitalCount} RS · {dispatcherCount} Dispatcher · {resolverCount} Resolver</p>
                  </div>
                  <button
                    className="btn-kocok"
                    onClick={() => runShuffle(wilayah.id)}
                    disabled={loading || loadingSaved || saving || !hospitalCount}
                  >
                    {hasil?.some((item) => item.wilayah_id === wilayah.id) ? 'Kocok Ulang' : 'Kocok'}
                  </button>
                </div>
              </section>
            )
          })}
        </div>
      </section>

      <button className="btn-kocok w-full md:w-auto" onClick={runShuffle} disabled={loading || loadingSaved || saving}>
        Kocok Semua Wilayah
      </button>

      {hasil && (
        <section className="mt-6">
          {activeWilayah.map((wilayah) => {
            const regionResults = hasil.filter((item) => item.wilayah_id === wilayah.id)
            if (!regionResults.length) return null
            return (
              <div key={wilayah.id} className="mb-6">
                <h2 className="mb-2 text-sm font-bold text-slate-700">{wilayah.nama} ({regionResults.length} RS)</h2>
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {regionResults.map((item) => {
                    const rs = rsList.find((hospital) => hospital.id === item.rumah_sakit_id)
                    return (
                      <article key={item.rumah_sakit_id} className="card border-l-[3px] border-l-green-primary">
                        <p className="font-bold text-green-dark">{rs?.nama || '-'}</p>
                        <p className="mt-3 text-sm">Dispatcher: <strong>{userMap.get(item.dispatcher_id)?.nama || '-'}</strong></p>
                        <p className="mt-1 text-sm">Resolver: <strong>{userMap.get(item.resolver_id)?.nama || '-'}</strong></p>
                      </article>
                    )
                  })}
                </div>
              </div>
            )
          })}
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary" onClick={runShuffle} disabled={loading || loadingSaved || saving}>Kocok Ulang Semua</button>
            <button className="btn-primary" onClick={save} disabled={saving || loadingSaved}>
              {saving ? 'Menyimpan...' : 'Simpan Hasil'}
            </button>
            {scheduleSaved && (
              <button className="btn-secondary" type="button" onClick={shareSchedule} disabled={sharing || saving}>
                {sharing ? 'Membuat link...' : shareUrl ? 'Salin Link' : 'Bagikan Link'}
              </button>
            )}
            <button className="btn-secondary" onClick={copyText} disabled={saving}>Salin untuk WhatsApp</button>
          </div>
          {scheduleSaved && shareUrl && (
            <input className="input mt-2 w-full" aria-label="Link jadwal untuk dibagikan" readOnly value={shareUrl} onFocus={(event) => event.target.select()} />
          )}
        </section>
      )}

      {!loading && !rsList.length && (
        <div className="empty-state mt-6">Belum ada rumah sakit aktif. Tambahkan dulu di menu Rumah Sakit.</div>
      )}
      {toast && (
        <div role="status" aria-live="polite" className="toast-message fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl px-4 py-3 text-sm md:bottom-6">
          {toast}
        </div>
      )}
      <ConfirmDialog
        open={confirmOpen}
        title="Timpa hasil Kocok Jaga V2?"
        message={`Tanggal ${tanggal}, shift ${shiftMap.get(Number(selectedShiftId))?.nama || '-'} sudah memiliki jadwal V2. Menyimpan akan mengganti jadwal pada shift ini saja; jadwal shift lain dan Kocok Jaga V1 tidak berubah.`}
        confirmText="Ya, timpa"
        destructive
        onConfirm={executeSave}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  )
}

function UserRoleList({ users, wilayahList, assignedRoles, onChange }) {
  return (
    <div className="md:col-span-2">
      <div className="mb-2">
        <span className="label">Pilih nama dan peran</span>
        <p className="mt-1 text-xs text-body">Setiap nama hanya dapat dipilih untuk satu peran. User nonaktif tidak dapat dikocok.</p>
      </div>
      <div className="grid max-h-72 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
        {users.map((user) => {
          const wilayah = wilayahList.find((item) => item.id === user.wilayah_id)
          return (
            <label key={user.id} className={`attendee-option flex items-center justify-between gap-3 px-3 py-2 text-sm ${assignedRoles[user.id] ? 'is-selected' : ''}`}>
              <span>{user.nama}<small className="ml-1 text-xs text-slate-400">[{wilayah?.nama || '-'}]</small></span>
              <select
                className="rounded-lg border border-slate-200 px-2 py-1 text-sm"
                value={assignedRoles[user.id] || ''}
                disabled={user.aktif !== 1}
                onChange={(event) => onChange(user.id, event.target.value)}
                aria-label={`Peran ${user.nama}`}
              >
                <option value="">Tidak dipilih</option>
                <option value="dispatcher">Dispatcher</option>
                <option value="resolver">Resolver</option>
              </select>
            </label>
          )
        })}
        {!users.length && <p className="text-sm text-body">Belum ada user support.</p>}
      </div>
    </div>
  )
}

function todayLocal() {
  return new Date().toLocaleDateString('en-CA')
}
