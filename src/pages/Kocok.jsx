import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { repo } from '../db/repo'
import { kocokAdilPerWilayah, kocokSatuWilayah } from '../lib/fairShuffle'
import { emojiKeramaian } from '../lib/format'
import BadgeKeramaian from '../components/BadgeKeramaian'
import ConfirmDialog from '../components/ConfirmDialog'
import SupportSelect from '../components/SupportSelect'
import { useDb } from '../context/DbContext'

const DELAY_SEMUA = 1500
const DELAY_SATU = 1000
const HISTORY_OPTIONS = [7, 14, 30, 60]

export default function Kocok() {
  const { refresh } = useDb()
  const [tanggal, setTanggal] = useState(todayLocal())
  const [days, setDays] = useState(30)
  const [users, setUsers] = useState([])
  const [rsList, setRsList] = useState([])
  const [wilayahList, setWilayahList] = useState([])
  const [shiftList, setShiftList] = useState([])
  const [selectedShiftId, setSelectedShiftId] = useState('')
  const [selected, setSelected] = useState({})
  const [hasil, setHasil] = useState(null)
  const [loading, setLoading] = useState(true)
  const [animating, setAnimating] = useState(false)
  const [animatingWilayah, setAnimatingWilayah] = useState(null)
  const [saving, setSaving] = useState(false)
  const [scheduleSaved, setScheduleSaved] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [shareUrl, setShareUrl] = useState('')
  const [swapSourceRsId, setSwapSourceRsId] = useState(null)
  const [toast, setToast] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)

  const toastTimer = useRef(null)
  const shuffleTimer = useRef(null)

  const notify = useCallback((message) => {
    setToast(message)
    clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 2600)
  }, [])

  // Bersihkan timer saat komponen di-unmount agar tidak setState pada komponen mati
  useEffect(() => () => {
    clearTimeout(toastTimer.current)
    clearTimeout(shuffleTimer.current)
  }, [])

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const [activeUsers, activeRS, wilayahs, shifts] = await Promise.all([
          repo.activeSupport(),
          repo.activeRS(),
          repo.wilayah(),
          repo.shift(),
        ])
        if (!alive) return
        setUsers(activeUsers)
        setRsList(activeRS)
        setWilayahList(wilayahs)
        setShiftList(shifts)
        const firstActive = shifts.find((s) => s.aktif === 1) ?? shifts[0]
        if (firstActive) setSelectedShiftId(String(firstActive.id))
        setSelected(Object.fromEntries(activeUsers.map((user) => [user.id, true])))
      } catch (error) {
        if (alive) notify(error.message)
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
  }, [notify])

  // ---------- Data turunan ----------
  const busy = animating || animatingWilayah !== null || saving
  const activeWilayah = useMemo(() => wilayahList.filter((w) => w.aktif === 1), [wilayahList])
  const activeShifts = useMemo(() => shiftList.filter((s) => s.aktif === 1), [shiftList])
  const rsMap = useMemo(() => new Map(rsList.map((rs) => [rs.id, rs])), [rsList])
  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users])
  const shiftMap = useMemo(() => new Map(shiftList.map((s) => [s.id, s])), [shiftList])
  const hasilByWilayah = useMemo(() => groupByWilayah(hasil, wilayahList), [hasil, wilayahList])

  const statPerWilayah = useMemo(() => {
    const stat = new Map()
    for (const w of activeWilayah) {
      stat.set(w.id, {
        rs: rsList.filter((rs) => rs.wilayah_id === w.id).length,
        hadir: users.filter((u) => selected[u.id] && u.wilayah_id === w.id).length,
      })
    }
    return stat
  }, [activeWilayah, rsList, users, selected])

  // Berapa RS yang dipegang tiap support pada hasil saat ini
  const bebanPerUser = useMemo(() => {
    const beban = new Map()
    for (const item of hasil ?? []) beban.set(item.user_id, (beban.get(item.user_id) ?? 0) + 1)
    return beban
  }, [hasil])

  const swapSourceItem = swapSourceRsId ? hasil?.find((h) => h.rumah_sakit_id === swapSourceRsId) : null
  const swapSourceRs = swapSourceRsId ? rsMap.get(swapSourceRsId) : null

  // ---------- Aksi ----------
  const setAllHadir = (value) =>
    setSelected(Object.fromEntries(users.map((user) => [user.id, value])))

  const loadRiwayat = async () => {
    try {
      return await repo.historyWindow(days)
    } catch (error) {
      notify(error.message)
      return null
    }
  }

  const runShuffle = async () => {
    if (busy) return
    const supports = users.filter((user) => selected[user.id])
    if (!supports.length) return notify('Pilih sedikitnya satu support yang hadir')
    if (!rsList.length) return notify('Belum ada rumah sakit aktif')
    if (!selectedShiftId) return notify('Pilih shift jaga')
    if (!activeWilayah.length) return notify('Belum ada master wilayah. Tambah dulu di menu Wilayah.')

    const riwayat = await loadRiwayat()
    if (!riwayat) return

    setAnimating(true)
    setHasil(null)
    setScheduleSaved(false)
    setShareUrl('')
    setSwapSourceRsId(null)
    shuffleTimer.current = window.setTimeout(() => {
      try {
        const { hasil: hasilGabung, detail } = kocokAdilPerWilayah({
          wilayahs: activeWilayah,
          rumahSakit: rsList,
          supports,
          riwayat,
          shiftId: Number(selectedShiftId),
        })
        if (!hasilGabung.length) {
          notify('Tidak ada wilayah yang memiliki baik rumah sakit maupun support aktif')
          return
        }
        setHasil(detail)
        notify('Pengocokan selesai per wilayah')
      } catch (error) {
        notify(error?.message || 'Pengocokan gagal')
      } finally {
        setAnimating(false)
      }
    }, DELAY_SEMUA)
  }

  const runShuffleWilayah = async (w) => {
    if (busy) return
    const supports = users.filter((user) => selected[user.id] && user.wilayah_id === w.id)
    if (!supports.length) return notify(`Pilih sedikitnya satu support hadir di wilayah ${w.nama}`)
    const rsWilayah = rsList.filter((rs) => rs.wilayah_id === w.id)
    if (!rsWilayah.length) return notify(`Belum ada rumah sakit aktif di wilayah ${w.nama}`)
    if (!selectedShiftId) return notify('Pilih shift jaga')

    const riwayat = await loadRiwayat()
    if (!riwayat) return

    setAnimatingWilayah(w.id)
    shuffleTimer.current = window.setTimeout(() => {
      try {
        const { detail } = kocokSatuWilayah({
          wilayah: w,
          rumahSakit: rsWilayah,
          supports,
          riwayat,
          shiftId: Number(selectedShiftId),
        })
        if (!detail.length) {
          notify(`Tidak ada hasil untuk wilayah ${w.nama}`)
          return
        }
        setHasil((old) => [...(old ?? []).filter((h) => h.wilayah_id !== w.id), ...detail])
        setScheduleSaved(false)
        setShareUrl('')
        setSwapSourceRsId(null)
        notify(`Hasil kocok wilayah ${w.nama} berhasil`)
      } catch (error) {
        notify(error?.message || `Pengocokan wilayah ${w.nama} gagal`)
      } finally {
        setAnimatingWilayah(null)
      }
    }, DELAY_SATU)
  }

  const executeSave = async () => {
    if (!hasil || saving) return
    setSaving(true)
    try {
      await repo.saveBatch(crypto.randomUUID(), tanggal, hasil, Number(selectedShiftId))
      refresh()
      setConfirmOpen(false)
      setScheduleSaved(true)
      setShareUrl('')
      notify('Hasil kocok berhasil disimpan')
    } catch (error) {
      notify(error.message)
    } finally {
      setSaving(false)
    }
  }

  const save = async () => {
    if (!hasil || saving) return
    try {
      if ((await repo.existingDate(tanggal, Number(selectedShiftId))).length) setConfirmOpen(true)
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
      const { token } = await repo.createScheduleShare('v1', tanggal, Number(selectedShiftId))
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
    try {
      await navigator.clipboard.writeText(
        buatTeksWhatsApp({ tanggal, hasilByWilayah, rsMap, userMap, shiftMap }),
      )
      notify('Teks WhatsApp berhasil disalin')
    } catch {
      notify('Gagal menyalin. Izinkan akses clipboard di browser lalu coba lagi.')
    }
  }

  const updateAssignedUser = (rumahSakitId, newUserId) => {
    setHasil((old) => (old ?? []).map((item) => (
      item.rumah_sakit_id === rumahSakitId ? { ...item, user_id: newUserId } : item
    )))
    setScheduleSaved(false)
    setShareUrl('')
    setSwapSourceRsId(null)
    notify('PIC jaga diperbarui')
  }

  const handleSwapCard = (targetRsId) => {
    if (!swapSourceRsId) return setSwapSourceRsId(targetRsId)
    if (swapSourceRsId === targetRsId) return setSwapSourceRsId(null)

    const first = hasil?.find((item) => item.rumah_sakit_id === swapSourceRsId)
    const second = hasil?.find((item) => item.rumah_sakit_id === targetRsId)
    if (!first || !second) return setSwapSourceRsId(null)
    if (first.wilayah_id !== second.wilayah_id) {
      return notify('Tukar PIC hanya bisa antar RS di wilayah yang sama')
    }

    setHasil((old) => (old ?? []).map((item) => {
      if (item.rumah_sakit_id === first.rumah_sakit_id) return { ...item, user_id: second.user_id }
      if (item.rumah_sakit_id === second.rumah_sakit_id) return { ...item, user_id: first.user_id }
      return item
    }))
    setScheduleSaved(false)
    setShareUrl('')
    setSwapSourceRsId(null)
    notify('PIC jaga berhasil ditukar')
  }

  // ---------- Render ----------
  const renderResultCard = (item, index, groupSize) => {
    const rs = rsMap.get(item.rumah_sakit_id)
    const isSwapSource = swapSourceRsId === item.rumah_sakit_id
    const sameWilayahAsSource = swapSourceItem && swapSourceItem.wilayah_id === item.wilayah_id
    const absen = !selected[item.user_id]
    const beban = bebanPerUser.get(item.user_id) ?? 0

    let swapLabel = null
    if (groupSize > 1) {
      if (isSwapSource) swapLabel = 'Batal tukar'
      else if (!swapSourceItem) swapLabel = 'Tukar PIC'
      else if (sameWilayahAsSource) swapLabel = 'Tukar ke sini'
    }

    return (
      <article
        key={item.rumah_sakit_id}
        className={`card border-l-[3px] ${isSwapSource ? 'border-l-amber-500 ring-2 ring-amber-400/50' : 'border-l-green-primary'}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="result-number">{index + 1}</span>
          {swapLabel && (
            <button type="button" className="btn-link" onClick={() => handleSwapCard(item.rumah_sakit_id)}>
              {swapLabel}
            </button>
          )}
        </div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-bold text-green-dark">{rs?.nama}</p>
            <p className="mt-1 text-xs text-body">IPRS {rs?.iprs}</p>
            <p className="mt-1 text-xs font-semibold text-slate-600">
              {shiftMap.get(item.shift_id)?.nama || 'Shift belum dipilih'}
            </p>
          </div>
          <BadgeKeramaian value={rs?.tingkat_keramaian_grup} />
        </div>
        <div className="mt-4 border-t border-[color:var(--border)] pt-3">
          <SupportSelect
            users={users}
            wilayahId={rs?.wilayah_id ?? item.wilayah_id}
            value={item.user_id}
            ariaLabel={`Support untuk ${rs?.nama || 'RS'}`}
            className="input mt-1.5 font-semibold"
            onChange={(newUserId) => updateAssignedUser(item.rumah_sakit_id, newUserId)}
          />
          {absen && (
            <p className="mt-1.5 text-xs font-semibold text-amber-600">
              Support ini ditandai tidak hadir. Ganti PIC atau kocok ulang.
            </p>
          )}
          {!absen && beban > 1 && (
            <p className="mt-1.5 text-xs text-body">Memegang {beban} RS pada jadwal ini</p>
          )}
        </div>
      </article>
    )
  }

  return (
    <div>
      <header className="mb-6 border-b border-[color:var(--border)] pb-5">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.18em] text-body">Penjadwalan harian</p>
        <h1 className="page-title">Kocok Jaga</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-body">
          Pengocokan dilakukan per wilayah. Rumah sakit hanya diassign ke support yang ter-mapping ke wilayah yang sama.
        </p>
      </header>

      <section className="card mb-5 grid gap-5 md:grid-cols-3">
        <label>
          <span className="label">Tanggal jaga</span>
          <input className="input" type="date" value={tanggal} onChange={(event) => {
            setTanggal(event.target.value)
            setScheduleSaved(false)
            setShareUrl('')
          }} />
        </label>
        <label>
          <span className="label">Jendela riwayat</span>
          <select className="input" value={days} onChange={(event) => setDays(Number(event.target.value))}>
            {HISTORY_OPTIONS.map((day) => <option key={day} value={day}>{day} hari terakhir</option>)}
          </select>
        </label>
        <label>
          <span className="label">Shift jaga</span>
          <select
            className="input"
            value={selectedShiftId}
            onChange={(event) => {
              setSelectedShiftId(event.target.value)
              setHasil(null)
              setScheduleSaved(false)
              setShareUrl('')
              setSwapSourceRsId(null)
            }}
          >
            <option value="">Pilih shift</option>
            {activeShifts.map((shift) => (
              <option key={shift.id} value={shift.id}>
                {shift.nama}{shift.jam_mulai || shift.jam_selesai ? ` (${shift.jam_mulai || '-'} - ${shift.jam_selesai || '-'})` : ''}
              </option>
            ))}
          </select>
        </label>
        <div className="md:col-span-3">
          <div className="flex items-center justify-between">
            <span className="label">Support hadir</span>
            <span className="flex gap-3">
              <button type="button" className="btn-link" onClick={() => setAllHadir(true)}>Semua</button>
              <button type="button" className="btn-link" onClick={() => setAllHadir(false)}>Kosongkan</button>
            </span>
          </div>
          <div className="grid max-h-56 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3 lg:grid-cols-4">
            {users.map((user) => {
              const w = wilayahList.find((wl) => wl.id === user.wilayah_id)
              return (
                <label
                  key={user.id}
                  className={`attendee-option flex cursor-pointer items-center gap-2 px-3 py-2 text-sm ${selected[user.id] ? 'is-selected' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={!!selected[user.id]}
                    onChange={(event) => setSelected((old) => ({ ...old, [user.id]: event.target.checked }))}
                  />
                  {user.nama}
                  <span className="ml-1 text-xs text-slate-400">[{w ? w.nama : '-'}]</span>
                </label>
              )
            })}
          </div>
        </div>
      </section>

      <section className="mb-6">
        <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.12em] text-body">Pengocokan per Wilayah</h2>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {activeWilayah.map((w) => {
            const { rs: jumlahRs = 0, hadir = 0 } = statPerWilayah.get(w.id) ?? {}
            const sudah = hasil ? hasil.some((h) => h.wilayah_id === w.id) : false
            return (
              <section key={w.id} className="card p-4">
                <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
                  <div>
                    <p className="font-bold">{w.nama}</p>
                    <p className="text-xs text-body">{jumlahRs} RS • {hadir} support hadir</p>
                  </div>
                  <button
                    className="btn-kocok"
                    onClick={() => runShuffleWilayah(w)}
                    disabled={busy || !jumlahRs || !hadir}
                  >
                    {animatingWilayah === w.id ? 'Mengocok...' : sudah ? 'Kocok Ulang' : 'Kocok'}
                  </button>
                </div>
              </section>
            )
          })}
        </div>
        <p className="mt-3 text-xs text-body">
          Setiap wilayah dapat di-generate secara terpisah (misal 4 wilayah = kocok 4 kali). Hasil ditumpuk per wilayah.
        </p>
      </section>

      <section className="mb-6">
        <button className="btn-kocok w-full md:w-auto" onClick={runShuffle} disabled={busy || loading}>
          {animating ? 'Sedang mengocok semua...' : 'Kocok Semua Wilayah Sekaligus'}
        </button>
      </section>

      {animatingWilayah !== null && (
        <SkeletonGrid items={rsList.filter((rs) => rs.wilayah_id === animatingWilayah)} />
      )}
      {animating && <SkeletonGrid items={rsList} />}

      {!animating && hasil && (
        <div className="mt-6">
          {swapSourceRs && (
            <div className="info-callout mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-2.5 text-sm">
              <span>
                Pilih kartu RS tujuan (wilayah yang sama) untuk menukar PIC dari <strong>{swapSourceRs.nama}</strong>.
              </span>
              <button type="button" className="btn-link" onClick={() => setSwapSourceRsId(null)}>Batal</button>
            </div>
          )}

          {hasilByWilayah.map((group) => (
            <section key={group.wilayah_id} className="mb-6">
              <h2 className="mb-2 text-sm font-bold text-slate-700">
                {group.wilayah_nama} ({group.items.length} RS)
              </h2>
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {group.items.map((item, index) => renderResultCard(item, index, group.items.length))}
              </div>
            </section>
          ))}

          <div className="mt-5 flex flex-wrap gap-2">
            <button className="btn-secondary" onClick={runShuffle} disabled={busy}>Kocok Ulang Semua</button>
            <button className="btn-primary" onClick={save} disabled={busy}>
              {saving ? 'Menyimpan...' : 'Simpan Hasil'}
            </button>
            {scheduleSaved && (
              <button className="btn-secondary" type="button" onClick={shareSchedule} disabled={sharing || saving}>
                {sharing ? 'Membuat link...' : shareUrl ? 'Salin Link' : 'Bagikan Link'}
              </button>
            )}
            <button className="btn-secondary" onClick={copyText} disabled={busy}>Salin untuk WhatsApp</button>
          </div>
          {scheduleSaved && shareUrl && (
            <input className="input mt-2 w-full" aria-label="Link jadwal untuk dibagikan" readOnly value={shareUrl} onFocus={(event) => event.target.select()} />
          )}
        </div>
      )}

      {!loading && !rsList.length && (
        <div className="empty-state mt-6">Belum ada rumah sakit aktif. Tambahkan dulu di menu Rumah Sakit.</div>
      )}
      {!loading && !wilayahList.length && (
        <div className="empty-state mt-6">Belum ada master wilayah. Tambahkan dulu di menu Wilayah.</div>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="toast-message fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl px-4 py-3 text-sm md:bottom-6"
        >
          {toast}
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Timpa hasil jaga?"
        message={`Tanggal ${tanggal}, shift ${shiftMap.get(Number(selectedShiftId))?.nama || '-'} sudah memiliki hasil tersimpan. Menyimpan akan mengganti jadwal pada shift ini saja.`}
        confirmText="Ya, timpa"
        destructive
        onConfirm={executeSave}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  )
}

function SkeletonGrid({ items }) {
  return (
    <div className="mt-6 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
      {items.map((rs) => (
        <div key={rs.id} className="card animate-pulse">
          <p className="text-sm font-bold">{rs.nama}</p>
          <div className="mt-3 h-8 w-28 rounded-lg bg-green-soft" />
          <p className="mt-3 text-xs text-body">Mengocok nama...</p>
        </div>
      ))}
    </div>
  )
}

// Teks untuk WhatsApp: emoji warna mengikuti tingkat_keramaian_grup di master RS
function buatTeksWhatsApp({ tanggal, hasilByWilayah: grupAsli, rsMap, userMap, shiftMap }) {
  // Urut A-Z berdasarkan nama PIC, hanya untuk teks WhatsApp (tampilan di layar tidak diubah)
  const hasilByWilayah = grupAsli.map((group) => ({
    ...group,
    items: [...group.items].sort((a, b) => bandingNama(
      userMap.get(a.user_id)?.nama,
      userMap.get(b.user_id)?.nama,
    )),
  }))
  const tglLabel = new Date(`${tanggal}T00:00:00`).toLocaleDateString('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  })
  const firstItem = hasilByWilayah[0]?.items[0]
  const shift = firstItem ? shiftMap.get(firstItem.shift_id) : null
  const jam = shift && (shift.jam_mulai || shift.jam_selesai)
    ? ` (${shift.jam_mulai || '-'} - ${shift.jam_selesai || '-'})`
    : ''

  const lines = ['*JADWAL JAGA SUPPORT*', tglLabel]
  if (shift) lines.push(`Shift: ${shift.nama}${jam}`)

  for (const group of hasilByWilayah) {
    lines.push('', `*${group.wilayah_nama}*`)
    let prevUserId = null
    for (const item of group.items) {
      const rs = rsMap.get(item.rumah_sakit_id)
      const user = userMap.get(item.user_id)
      // Baris kosong (paragraf baru) setiap ganti nama PIC
      if (prevUserId !== null && prevUserId !== item.user_id) lines.push('')
      prevUserId = item.user_id
      lines.push(`${emojiKeramaian(rs?.tingkat_keramaian_grup)} ${rs?.nama ?? '-'} - ${user?.nama ?? '-'}`)
    }
  }

  return lines.join('\n')
}

function todayLocal() {
  return new Date().toLocaleDateString('en-CA')
}

// Kelompokkan hasil per wilayah, urutan mengikuti master wilayah
function groupByWilayah(hasil, wilayahList) {
  if (!hasil?.length || !wilayahList) return []
  const byWilayah = new Map()
  for (const item of hasil) {
    const wid = item.wilayah_id
    if (!byWilayah.has(wid)) {
      const w = wilayahList.find((wl) => wl.id === wid)
      byWilayah.set(wid, { wilayah_id: wid, wilayah_nama: w ? w.nama : '-', items: [] })
    }
    byWilayah.get(wid).items.push(item)
  }
  const order = new Map(wilayahList.map((w, i) => [w.id, i]))
  return Array.from(byWilayah.values()).sort(
    (a, b) => (order.get(a.wilayah_id) ?? 999) - (order.get(b.wilayah_id) ?? 999),
  )
}

// Urut abjad (A-Z), angka diurutkan secara numerik
const bandingNama = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'id', { numeric: true, sensitivity: 'base' })