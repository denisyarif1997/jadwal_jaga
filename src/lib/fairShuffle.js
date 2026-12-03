import { BOBOT } from './constants'

function randInt(n) {
  const a = new Uint32Array(1)
  crypto.getRandomValues(a)
  return a[0] % n
}

export function shuffle(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function kocokAdil({ rumahSakit, supports, riwayat }) {
  if (!supports.length || !rumahSakit.length) return []

  const skor = new Map(supports.map((user) => [user.id, 0]))
  const dalamRun = new Map(supports.map((user) => [user.id, 0]))
  const terakhir = new Map()

  riwayat.forEach((row) => {
    if (skor.has(row.user_id)) skor.set(row.user_id, skor.get(row.user_id) + row.bobot)
    terakhir.set(row.rumah_sakit_id, row.user_id)
  })

  const urut = shuffle(rumahSakit).sort(
    (a, b) => BOBOT[b.tingkat_keramaian_grup] - BOBOT[a.tingkat_keramaian_grup],
  )
  const hasil = []

  for (const rs of urut) {
    const bobot = BOBOT[rs.tingkat_keramaian_grup]
    let kandidat = [...supports]
    const saring = (fn) => {
      const minimum = Math.min(...kandidat.map(fn))
      kandidat = kandidat.filter((user) => fn(user) === minimum)
    }
    saring((user) => dalamRun.get(user.id))
    saring((user) => skor.get(user.id))
    const bukanTerakhir = kandidat.filter((user) => user.id !== terakhir.get(rs.id))
    if (bukanTerakhir.length) kandidat = bukanTerakhir

    const terpilih = kandidat[randInt(kandidat.length)]
    hasil.push({ rumah_sakit_id: rs.id, user_id: terpilih.id, bobot })
    skor.set(terpilih.id, skor.get(terpilih.id) + bobot)
    dalamRun.set(terpilih.id, dalamRun.get(terpilih.id) + 1)
  }
  return hasil
}

export function kocokSatuWilayah({ wilayah, rumahSakit, supports, riwayat, shiftId = null }) {
  const rsWilayah = rumahSakit.filter((rs) => rs.wilayah_id === wilayah.id)
  const usersWilayah = supports.filter((u) => u.wilayah_id === wilayah.id)

  if (!rsWilayah.length || !usersWilayah.length) return { hasil: [], detail: [] }

  const hasilWilayah = kocokAdil({
    rumahSakit: rsWilayah,
    supports: usersWilayah,
    riwayat,
  })

  const detail = hasilWilayah.map((item) => ({
    ...item,
    wilayah_id: wilayah.id,
    wilayah_nama: wilayah.nama,
    shift_id: shiftId,
  }))

  return { hasil: hasilWilayah, detail }
}

export function kocokAdilPerWilayah({ wilayahs, rumahSakit, supports, riwayat, shiftId = null }) {
  const hasil = []
  const detail = []

  for (const w of wilayahs) {
    const { detail: detailWilayah } = kocokSatuWilayah({
      wilayah: w,
      rumahSakit,
      supports,
      riwayat,
      shiftId,
    })

    for (const item of detailWilayah) {
      hasil.push(item)
      detail.push(item)
    }
  }

  return { hasil, detail }
}
