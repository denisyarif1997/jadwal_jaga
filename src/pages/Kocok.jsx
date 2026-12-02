import { useEffect, useState } from 'react'
import { repo } from '../db/repo'
import { kocokAdilPerWilayah, kocokSatuWilayah } from '../lib/fairShuffle'
import { teksWhatsApp } from '../lib/format'
import BadgeKeramaian from '../components/BadgeKeramaian'
import ConfirmDialog from '../components/ConfirmDialog'
import SupportSelect from '../components/SupportSelect'
import { useDb } from '../context/DbContext'

export default function Kocok() {
  const { refresh } = useDb()
  const [tanggal, setTanggal] = useState(new Date().toLocaleDateString('en-CA'))
  const [days, setDays] = useState(30)
  const [users, setUsers] = useState([])
  const [rsList, setRsList] = useState([])
  const [wilayahList, setWilayahList] = useState([])
  const [selected, setSelected] = useState({})
  const [hasil, setHasil] = useState(null)
  const [animating, setAnimating] = useState(false)
  const [animatingWilayah, setAnimatingWilayah] = useState(null)
  const [swapSourceRsId, setSwapSourceRsId] = useState(null)
  const [toast, setToast] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)

  const load = async () => {
    try {
      const [activeUsers, activeRS, wilayahs] = await Promise.all([
        repo.activeSupport(),
        repo.activeRS(),
        repo.wilayah(),
      ])
      setUsers(activeUsers)
      setRsList(activeRS)
      setWilayahList(wilayahs)
      setSelected(Object.fromEntries(activeUsers.map((user) => [user.id, true])))
    } catch (error) {
      notify(error.message)
    }
  }

  const notify = (message) => {
    setToast(message)
    window.setTimeout(() => setToast(''), 2600)
  }
  useEffect(() => {
    load().catch((error) => notify(error.message))
  }, [])

  const runShuffle = async () => {
    const supports = users.filter((user) => selected[user.id])
    if (!supports.length) return notify('Pilih sedikitnya satu support yang hadir')
    if (!rsList.length) return notify('Belum ada rumah sakit aktif')

    const wilayahs = wilayahList.filter((w) => w.aktif === 1)
    if (!wilayahs.length) return notify('Belum ada master wilayah. Tambah dulu di menu Wilayah.')

    let riwayat
    try {
      riwayat = await repo.historyWindow(days)
    } catch (error) {
      return notify(error.message)
    }
    setAnimating(true)
    setHasil(null)
    setSwapSourceRsId(null)
    window.setTimeout(() => {
      const { hasil: hasilGabung, detail } = kocokAdilPerWilayah({
        wilayahs,
        rumahSakit: rsList,
        supports,
        riwayat,
      })

      if (!hasilGabung.length) {
        setAnimating(false)
        return notify('Tidak ada wilayah yang memiliki baik rumah sakit maupun support aktif')
      }

      setHasil(detail)
      setAnimating(false)
      notify('Pengocokan selesai per wilayah')
    }, 1500)
  }

  const runShuffleWilayah = async (w) => {
    const supports = users.filter((user) => selected[user.id])
    const usersWilayah = supports.filter((u) => u.wilayah_id === w.id)
    if (!usersWilayah.length) return notify(`Pilih sedikitnya satu support hadir di wilayah ${w.nama}`)
    const rsWilayah = rsList.filter((rs) => rs.wilayah_id === w.id)
    if (!rsWilayah.length) return notify(`Belum ada rumah sakit aktif di wilayah ${w.nama}`)

    let riwayat
    try {
      riwayat = await repo.historyWindow(days)
    } catch (error) {
      return notify(error.message)
    }
    setAnimatingWilayah(w.id)
    window.setTimeout(() => {
      const { detail } = kocokSatuWilayah({
        wilayah: w,
        rumahSakit: rsWilayah,
        supports: usersWilayah,
        riwayat,
      })

      if (!detail.length) {
        setAnimatingWilayah(null)
        return notify(`Tidak ada hasil untuk wilayah ${w.nama}`)
      }

      setHasil((old) => [...(old ?? []).filter((h) => h.wilayah_id !== w.id), ...detail])
      setSwapSourceRsId(null)
      setAnimatingWilayah(null)
      notify(`Hasil kocok wilayah ${w.nama} berhasil`)
    }, 1000)
  }

  const executeSave = async () => {
    if (!hasil) return
    try {
      await repo.saveBatch(crypto.randomUUID(), tanggal, hasil)
      refresh()
      setConfirmOpen(false)
      notify('Hasil kocok berhasil disimpan')
    } catch (error) {
      notify(error.message)
    }
  }

  const save = async () => {
    if (!hasil) return
    try {
      if ((await repo.existingDate(tanggal)).length) {
        setConfirmOpen(true)
      } else await executeSave()
    } catch (error) {
      notify(error.message)
    }
  }

  const copyText = async () => {
    if (!hasil) return
    const rsMap = new Map(rsList.map((rs) => [rs.id, rs]))
    const userMap = new Map(users.map((user) => [user.id, user]))
    await navigator.clipboard.writeText(teksWhatsApp(tanggal, hasil, rsMap, userMap))
    notify('Teks WhatsApp berhasil disalin')
  }

  const updateAssignedUser = (rumahSakitId, newUserId) => {
    setHasil((old) => (old ?? []).map((item) => (
      item.rumah_sakit_id === rumahSakitId ? { ...item, user_id: newUserId } : item
    )))
    setSwapSourceRsId(null)
    notify('PIC jaga diperbarui')
  }

  const handleSwapCard = (targetRsId) => {
    if (!swapSourceRsId) {
      setSwapSourceRsId(targetRsId)
      return
    }
    if (swapSourceRsId === targetRsId) {
      setSwapSourceRsId(null)
      return
    }
    setHasil((old) => {
      if (!old) return old
      const first = old.find((item) => item.rumah_sakit_id === swapSourceRsId)
      const second = old.find((item) => item.rumah_sakit_id === targetRsId)
      if (!first || !second) return old
      return old.map((item) => {
        if (item.rumah_sakit_id === first.rumah_sakit_id) return { ...item, user_id: second.user_id }
        if (item.rumah_sakit_id === second.rumah_sakit_id) return { ...item, user_id: first.user_id }
        return item
      })
    })
    setSwapSourceRsId(null)
    notify('PIC jaga berhasil ditukar')
  }

  const rsMap = new Map(rsList.map((rs) => [rs.id, rs]))
  const hasilByWilayah = groupByWilayah(hasil, wilayahList)
  const swapSourceRs = swapSourceRsId ? rsMap.get(swapSourceRsId) : null

  const renderResultCard = (item, index) => {
    const rs = rsMap.get(item.rumah_sakit_id)
    const isSwapSource = swapSourceRsId === item.rumah_sakit_id
    return (
      <article
        key={item.rumah_sakit_id}
        className={`card border-l-[3px] ${isSwapSource ? 'border-l-amber-500 ring-2 ring-amber-400/50' : 'border-l-green-primary'}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="result-number">{index + 1}</span>
          {hasil.length > 1 && (
            <button
              type="button"
              className="btn-link"
              onClick={() => handleSwapCard(item.rumah_sakit_id)}
            >
              {isSwapSource ? 'Batal tukar' : swapSourceRsId ? 'Tukar ke sini' : 'Tukar PIC'}
            </button>
          )}
        </div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-bold text-green-dark">{rs?.nama}</p>
            <p className="mt-1 text-xs text-body">IPRS {rs?.iprs}</p>
          </div>
          <BadgeKeramaian value={rs?.tingkat_keramaian_grup} />
        </div>
        <div className="mt-4 border-t border-[color:var(--border)] pt-3">
          {/* <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-body">Support (bisa ubah manual)</p> */}
          <SupportSelect
            users={users}
            wilayahId={rs?.wilayah_id ?? item.wilayah_id}
            value={item.user_id}
            ariaLabel={`Support untuk ${rs?.nama || 'RS'}`}
            className="input mt-1.5 font-semibold"
            onChange={(newUserId) => updateAssignedUser(item.rumah_sakit_id, newUserId)}
          />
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
      <section className="card mb-5 grid gap-5 md:grid-cols-[.8fr_1fr_1.25fr]">
        <label><span className="label">Tanggal jaga</span><input className="input" type="date" value={tanggal} onChange={(event) => setTanggal(event.target.value)} /></label>
        <label><span className="label">Jendela riwayat</span><select className="input" value={days} onChange={(event) => setDays(Number(event.target.value))}>{[7, 14, 30, 60].map((day) => <option key={day} value={day}>{day} hari terakhir</option>)}</select></label>
        <div>
          <span className="label">Support hadir</span>
          <div className="grid max-h-36 grid-cols-2 gap-2 overflow-y-auto pr-1">
            {users.map((user) => {
              const w = wilayahList.find((wl) => wl.id === user.wilayah_id)
              return (
                <label key={user.id} className={`attendee-option flex cursor-pointer items-center gap-2 px-3 py-2 text-sm ${selected[user.id] ? 'is-selected' : ''}`}>
                  <input type="checkbox" checked={!!selected[user.id]} onChange={(event) => setSelected((old) => ({ ...old, [user.id]: event.target.checked }))} />
                  {user.nama}{w ? <span className="text-xs text-slate-400 ml-1">[{w.nama}]</span> : <span className="text-xs text-slate-400 ml-1">[-]</span>}
                </label>
              )
            })}
          </div>
        </div>
      </section>
      <section className="mb-6">
        <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.12em] text-body">Pengocokan per Wilayah</h2>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {wilayahList
            .filter((w) => w.aktif === 1)
            .map((w) => {
              const rsWilayah = rsList.filter((rs) => rs.wilayah_id === w.id)
              const usersWilayah = users.filter((u) => selected[u.id] && u.wilayah_id === w.id)
              const sudah = hasil ? hasil.some((h) => h.wilayah_id === w.id) : false
              return (
                <section key={w.id} className="card p-4">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div>
                      <p className="font-bold">{w.nama}</p>
                      <p className="text-xs text-body">{rsWilayah.length} RS • {usersWilayah.length} support hadir</p>
                    </div>
                    <button
                      className="btn-kocok"
                      onClick={() => runShuffleWilayah(w)}
                      disabled={animatingWilayah === w.id || !rsWilayah.length || !usersWilayah.length}
                    >
                      {animatingWilayah === w.id ? 'Mengocok...' : sudah ? 'Kocok Ulang' : 'Kocok'}
                    </button>
                  </div>
                </section>
              )
            })}
        </div>
        <p className="mt-3 text-xs text-body">Setiap wilayah dapat di-generate secara terpisah (misal 4 wilayah = kocok 4 kali). Hasil ditumpuk per wilayah.</p>
      </section>

      <section className="mb-6">
        <button className="btn-kocok w-full md:w-auto" onClick={runShuffle} disabled={animating}>
          {animating ? 'Sedang mengocok semua...' : 'Kocok Semua Wilayah Sekaligus'}
        </button>
      </section>

      {animatingWilayah && (
        <div className="mt-6 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {rsList
            .filter((rs) => rs.wilayah_id === animatingWilayah)
            .map((rs) => (
              <div key={rs.id} className="card animate-pulse">
                <p className="text-sm font-bold">{rs.nama}</p>
                <div className="mt-3 h-8 w-28 rounded-lg bg-green-soft" />
                <p className="mt-3 text-xs text-body">Mengocok nama...</p>
              </div>
            ))}
        </div>
      )}
      {animating && (
        <div className="mt-6 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {rsList.map((rs) => (
            <div key={rs.id} className="card animate-pulse">
              <p className="text-sm font-bold">{rs.nama}</p>
              <div className="mt-3 h-8 w-28 rounded-lg bg-green-soft" />
              <p className="mt-3 text-xs text-body">Mengocok nama...</p>
            </div>
          ))}
        </div>
      )}
      {!animating && hasil && <div className="mt-6">
        {swapSourceRs && (
          <div className="info-callout mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-2.5 text-sm">
            <span>Pilih kartu RS tujuan untuk menukar PIC dari <strong>{swapSourceRs.nama}</strong>.</span>
            <button type="button" className="btn-link" onClick={() => setSwapSourceRsId(null)}>Batal</button>
          </div>
        )}
        {hasilByWilayah.length > 0 ? (
          hasilByWilayah.map((wilayahGroup) => (
            <section key={wilayahGroup.wilayah_id} className="mb-6">
              <h2 className="mb-2 text-sm font-bold text-slate-700">{wilayahGroup.wilayah_nama} ({wilayahGroup.items.length} RS)</h2>
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {wilayahGroup.items.map(renderResultCard)}
              </div>
            </section>
          ))
        ) : (
          <>
            <div className="mb-3 flex items-center justify-between"><h2 className="font-bold">Hasil Pengocokan</h2><span className="text-xs text-body">{hasil.length} rumah sakit</span></div>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{hasil.map(renderResultCard)}</div>
          </>
        )}
        <div className="mt-5 flex flex-wrap gap-2"><button className="btn-secondary" onClick={runShuffle}>Kocok Ulang</button><button className="btn-primary" onClick={save}>Simpan Hasil</button><button className="btn-secondary" onClick={copyText}>Salin untuk WhatsApp</button></div>
      </div>}
      {!rsList.length && <div className="empty-state mt-6">Belum ada rumah sakit aktif. Tambahkan dulu di menu Rumah Sakit.</div>}
      {!wilayahList.length && <div className="empty-state mt-6">Belum ada master wilayah. Tambahkan dulu di menu Wilayah.</div>}
      {toast && <div className="toast-message fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl px-4 py-3 text-sm md:bottom-6">{toast}</div>}
      <ConfirmDialog open={confirmOpen} title="Timpa hasil jaga?" message={`Tanggal ${tanggal} sudah memiliki hasil tersimpan. Menyimpan akan menghapus batch lama pada tanggal tersebut.`} confirmText="Ya, timpa" destructive onConfirm={executeSave} onCancel={() => setConfirmOpen(false)} />
    </div>
  )
}

function groupByWilayah(hasil, wilayahList) {
  if (!hasil || !wilayahList) return []
  const byWilayah = new Map()
  for (const item of hasil) {
    const wid = item.wilayah_id
    if (!byWilayah.has(wid)) {
      const w = wilayahList.find((wl) => wl.id === wid)
      byWilayah.set(wid, { wilayah_id: wid, wilayah_nama: w ? w.nama : '-', items: [] })
    }
    byWilayah.get(wid).items.push(item)
  }
  return Array.from(byWilayah.values())
}