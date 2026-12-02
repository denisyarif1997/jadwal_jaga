import { BOBOT } from './constants'

const compareName = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'id', { sensitivity: 'base' })

/** Compute per-support workload rows and fairness summary metrics. */
export function computeFairnessStats({ users, rows }) {
  const grouped = new Map()
  for (const row of rows) {
    let bucket = grouped.get(row.user_id)
    if (!bucket) {
      bucket = { jumlah: 0, bobot: 0, hijau: 0, kuning: 0, merah: 0 }
      grouped.set(row.user_id, bucket)
    }
    bucket.jumlah += 1
    bucket.bobot += Number(row.bobot) || 0
    if (row.bobot === 1) bucket.hijau += 1
    else if (row.bobot === 2) bucket.kuning += 1
    else if (row.bobot === 3) bucket.merah += 1
  }

  const data = [...users]
    .sort((a, b) => compareName(a.nama, b.nama))
    .map((user) => {
      const own = grouped.get(user.id) ?? { jumlah: 0, bobot: 0, hijau: 0, kuning: 0, merah: 0 }
      return {
        id: user.id,
        nama: user.nama,
        wilayah_id: user.wilayah_id ?? null,
        wilayah_nama: user.wilayah_nama || '-',
        aktif: user.aktif ?? 1,
        ...own,
      }
    })

  const scores = data.map((row) => row.bobot)
  const max = scores.length ? Math.max(...scores) : 0
  const min = scores.length ? Math.min(...scores) : 0
  const diff = max - min
  const average = scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : 0
  const deviation = scores.length
    ? Math.sqrt(scores.reduce((sum, score) => sum + ((score - average) ** 2), 0) / scores.length)
    : 0
  const totalShifts = data.reduce((sum, row) => sum + row.jumlah, 0)

  return {
    data,
    summary: {
      max,
      min,
      diff,
      average,
      deviation,
      totalShifts,
      isFair: diff <= 3,
    },
  }
}

/** Filter support users, hospitals, and duty history rows by region selection. */
export function filterStatistikData({ users, hospitals, rows, wilayahId = '' }) {
  const supportUsers = users.filter((user) => user.role === 'support')
  const rowHospitalIds = new Set(rows.map((row) => row.rumah_sakit_id))
  const rowUserIds = new Set(rows.map((row) => row.user_id))

  const relevantHospitals = hospitals.filter(
    (rs) => Number(rs.aktif) !== 0 || rowHospitalIds.has(rs.id),
  )
  const relevantUsers = supportUsers.filter(
    (user) => Number(user.aktif) !== 0 || rowUserIds.has(user.id),
  )

  if (!wilayahId) {
    return {
      users: relevantUsers,
      hospitals: relevantHospitals,
      rows,
    }
  }

  const matchesRegion = (item) => (
    wilayahId === 'unassigned'
      ? !item.wilayah_id
      : Number(item.wilayah_id) === Number(wilayahId)
  )

  const filteredUsers = relevantUsers.filter(matchesRegion)
  const filteredHospitals = relevantHospitals.filter(matchesRegion)
  const userIds = new Set(filteredUsers.map((user) => user.id))
  const hospitalIds = new Set(filteredHospitals.map((rs) => rs.id))

  return {
    users: filteredUsers,
    hospitals: filteredHospitals,
    rows: rows.filter((row) => userIds.has(row.user_id) || hospitalIds.has(row.rumah_sakit_id)),
  }
}

/** Build Support x Rumah Sakit rotation matrix and coverage summary. */
export function computeRotationHeatmap({ users, hospitals, rows, crowdFilter = '' }) {
  const filteredHospitals = [...hospitals]
    .filter((rs) => !crowdFilter || rs.tingkat_keramaian_grup === crowdFilter)
    .sort((a, b) => {
      const weightDiff = (BOBOT[b.tingkat_keramaian_grup] ?? 0) - (BOBOT[a.tingkat_keramaian_grup] ?? 0)
      return weightDiff !== 0 ? weightDiff : compareName(a.nama, b.nama)
    })

  const sortedUsers = [...users].sort((a, b) => compareName(a.nama, b.nama))
  const pairStats = new Map()

  for (const row of rows) {
    const key = `${row.user_id}:${row.rumah_sakit_id}`
    const current = pairStats.get(key) ?? { count: 0, bobot: 0, lastDate: '' }
    current.count += 1
    current.bobot += Number(row.bobot) || 0
    if (row.tanggal && row.tanggal > current.lastDate) {
      current.lastDate = row.tanggal
    }
    pairStats.set(key, current)
  }

  let coveredPairs = 0
  let maxCount = 0
  let topPair = null

  const matrix = sortedUsers.map((user) => {
    let rowTotal = 0
    const cells = filteredHospitals.map((rs) => {
      const stat = pairStats.get(`${user.id}:${rs.id}`) ?? { count: 0, bobot: 0, lastDate: '' }
      rowTotal += stat.count
      if (stat.count > 0) coveredPairs += 1
      if (stat.count > maxCount) {
        maxCount = stat.count
        topPair = { supportNama: user.nama, rsNama: rs.nama, count: stat.count }
      }
      return {
        hospitalId: rs.id,
        hospitalNama: rs.nama,
        keramaian: rs.tingkat_keramaian_grup,
        count: stat.count,
        bobot: stat.bobot,
        lastDate: stat.lastDate,
      }
    })
    return {
      userId: user.id,
      nama: user.nama,
      wilayahNama: user.wilayah_nama || '-',
      total: rowTotal,
      cells,
    }
  })

  const totalPairs = sortedUsers.length * filteredHospitals.length
  const uncoveredPairs = Math.max(0, totalPairs - coveredPairs)
  const coveragePct = totalPairs ? Math.round((coveredPairs / totalPairs) * 100) : 0

  return {
    hospitals: filteredHospitals,
    rows: matrix,
    summary: {
      totalPairs,
      coveredPairs,
      uncoveredPairs,
      coveragePct,
      maxCount,
      topPair,
    },
  }
}

/** Build per-region fairness comparison cards for the "Semua wilayah" overview. */
export function computeRegionSummaries({ wilayahs, users, hospitals, rows }) {
  return wilayahs
    .filter((w) => Number(w.aktif) === 1)
    .map((wilayah) => {
      const scoped = filterStatistikData({
        users,
        hospitals,
        rows,
        wilayahId: String(wilayah.id),
      })
      const { summary } = computeFairnessStats({ users: scoped.users, rows: scoped.rows })
      const heatmap = computeRotationHeatmap({
        users: scoped.users,
        hospitals: scoped.hospitals,
        rows: scoped.rows,
      })
      return {
        id: wilayah.id,
        nama: wilayah.nama,
        supportCount: scoped.users.length,
        rsCount: scoped.hospitals.length,
        totalShifts: summary.totalShifts,
        diff: summary.diff,
        deviation: summary.deviation,
        isFair: summary.isFair,
        coveragePct: heatmap.summary.coveragePct,
      }
    })
}

/** Return Tailwind classes for a heatmap cell based on assignment frequency. */
export function getHeatmapCellClass(count) {
  if (!count) return 'bg-slate-50 text-slate-400 border-slate-200/80'
  if (count === 1) return 'bg-emerald-50 text-emerald-800 border-emerald-200 font-semibold'
  if (count === 2) return 'bg-sky-100 text-sky-900 border-sky-200 font-semibold'
  if (count <= 4) return 'bg-amber-100 text-amber-900 border-amber-300 font-bold'
  return 'bg-rose-100 text-rose-900 border-rose-300 font-bold'
}
