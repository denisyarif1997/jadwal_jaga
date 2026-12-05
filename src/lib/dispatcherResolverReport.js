function compareNames(left, right) {
  return left.localeCompare(right, 'id', { numeric: true, sensitivity: 'base' })
}

function roleBreakdown(rows, idKey, nameKey) {
  const people = new Map()

  rows.forEach((row) => {
    const id = row[idKey]
    if (id === null || id === undefined) return
    const person = people.get(id) || {
      id,
      nama: row[nameKey] || 'Tidak diketahui',
      jumlah: 0,
      wilayahs: new Set(),
    }
    person.jumlah += 1
    if (row.wilayah_nama) person.wilayahs.add(row.wilayah_nama)
    people.set(id, person)
  })

  const rekap = [...people.values()]
    .map((person) => ({
      ...person,
      wilayahCount: person.wilayahs.size,
      wilayahs: [...person.wilayahs].sort(compareNames),
      kontribusi: rows.length ? person.jumlah / rows.length * 100 : 0,
    }))
    .sort((left, right) => right.jumlah - left.jumlah || compareNames(left.nama, right.nama))

  return {
    total: rows.length,
    average: rekap.length ? rows.length / rekap.length : 0,
    people: rekap,
  }
}

export function buildDispatcherResolverInsights(rows) {
  const pairs = new Map()
  const coverage = new Map()
  const dates = new Set()

  rows.forEach((row) => {
    if (row.tanggal) dates.add(row.tanggal)

    const pairKey = `${row.dispatcher_id}:${row.resolver_id}`
    const pair = pairs.get(pairKey) || {
      key: pairKey,
      dispatcher_nama: row.dispatcher_nama || 'Tidak diketahui',
      resolver_nama: row.resolver_nama || 'Tidak diketahui',
      jumlah: 0,
      rumahSakit: new Set(),
      tanggal: new Set(),
    }
    pair.jumlah += 1
    pair.rumahSakit.add(row.rumah_sakit_id)
    pair.tanggal.add(row.tanggal)
    pairs.set(pairKey, pair)

    const coverageKey = `${row.wilayah_id ?? 'none'}:${row.shift_id ?? 'none'}`
    const region = coverage.get(coverageKey) || {
      key: coverageKey,
      wilayah_nama: row.wilayah_nama || 'Tanpa wilayah',
      shift_nama: row.shift_nama || 'Tanpa shift',
      jumlah: 0,
      rumahSakit: new Set(),
      tanggal: new Set(),
    }
    region.jumlah += 1
    region.rumahSakit.add(row.rumah_sakit_id)
    region.tanggal.add(row.tanggal)
    coverage.set(coverageKey, region)
  })

  const pairRows = [...pairs.values()]
    .map((pair) => ({
      ...pair,
      rumahSakit: pair.rumahSakit.size,
      tanggal: pair.tanggal.size,
    }))
    .sort((left, right) => right.jumlah - left.jumlah
      || compareNames(left.dispatcher_nama, right.dispatcher_nama)
      || compareNames(left.resolver_nama, right.resolver_nama))

  const coverageRows = [...coverage.values()]
    .map((region) => ({
      ...region,
      rumahSakit: region.rumahSakit.size,
      tanggal: region.tanggal.size,
    }))
    .sort((left, right) => compareNames(left.wilayah_nama, right.wilayah_nama)
      || compareNames(left.shift_nama, right.shift_nama))

  return {
    assignments: rows.length,
    dates: dates.size,
    dispatcher: roleBreakdown(rows, 'dispatcher_id', 'dispatcher_nama'),
    resolver: roleBreakdown(rows, 'resolver_id', 'resolver_nama'),
    pairs: pairRows,
    repeatedPairs: pairRows.filter((pair) => pair.jumlah > 1),
    coverage: coverageRows,
  }
}
