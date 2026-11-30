export function formatTanggal(value, options = {}) {
  if (!value) return ''
  const date = value.includes('T') ? new Date(value) : new Date(`${value}T12:00:00`)
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...options,
  }).format(date)
}

export function formatTanggalHari(value) {
  const date = new Date(`${value}T12:00:00`)
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

export function teksWhatsApp(tanggal, items, rsMap, userMap) {
  const icons = { hijau: '🟢', kuning: '🟡', merah: '🔴' }
  const lines = [`*PIC Jaga Support — ${formatTanggalHari(tanggal)}*`]
  items.forEach((item) => {
    const rs = rsMap.get(item.rumah_sakit_id)
    const user = userMap.get(item.user_id)
    if (rs && user) {
      const wilayah = item.wilayah_nama ?? rs.wilayah_nama ?? '-'
      lines.push(`${icons[rs.tingkat_keramaian_grup]} ${rs.nama} (${rs.iprs}) [${wilayah}]: ${user.nama}`)
    }
  })
  return lines.join('\n')
}

export function toCsv(rows) {
  const escape = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
  return rows.map((row) => row.map(escape).join(',')).join('\n')
}
