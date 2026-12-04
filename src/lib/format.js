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

const EMOJI_KERAMAIAN = { merah: '🔴', kuning: '🟡', hijau: '🟢' }

export function emojiKeramaian(value) {
  return EMOJI_KERAMAIAN[String(value ?? '').trim().toLowerCase()] ?? '⚪'
}

export function formatWaktu(value) {
  if (!value) return '-'
  const normalized = value.includes('T') ? value : value.replace(' ', 'T')
  const timestamp = /(?:Z|[+-]\d{2}:\d{2})$/i.test(normalized) ? normalized : `${normalized}Z`
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  }).format(date)
}

export function teksWhatsApp(tanggal, items, rsMap, userMap, shiftMap = null) {
  const lines = [`*deni-workspace — ${formatTanggalHari(tanggal)}*`]
  const sortedItems = [...items].sort((a, b) =>
    (userMap.get(a.user_id)?.nama ?? '').localeCompare(
      userMap.get(b.user_id)?.nama ?? '',
      'id',
      { sensitivity: 'base' },
    ),
  )
  sortedItems.forEach((item) => {
    const rs = rsMap.get(item.rumah_sakit_id)
    const user = userMap.get(item.user_id)
    if (rs && user) {
      const wilayah = item.wilayah_nama ?? rs.wilayah_nama ?? '-'
      const shiftNama = shiftMap?.get(item.shift_id)?.nama
      lines.push(`${rs.nama} [${wilayah}${shiftNama ? ` - ${shiftNama}` : ''}]: ${user.nama}`)
    }
  })
  return lines.join('\n')
}

export function toCsv(rows) {
  const escape = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
  return rows.map((row) => row.map(escape).join(',')).join('\n')
}

function isIpv4(host) {
  const parts = host.split('.')
  if (parts.length !== 4) return false
  return parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)
}

function isValidHost(hostname) {
  if (!hostname) return false
  if (hostname === 'localhost' || isIpv4(hostname)) return true
  if (hostname.startsWith('[') && hostname.endsWith(']')) return true
  if (!hostname.includes('.') || hostname.startsWith('.') || hostname.endsWith('.')) return false
  const labels = hostname.split('.')
  const lastLabel = labels[labels.length - 1]
  return labels.every((label) => /^[a-z\d-]+$/i.test(label)) && !/^\d+$/.test(lastLabel)
}

function toExternalHref(value, defaultSchemeForHost) {
  const trimmed = String(value ?? '').trim()
  if (!trimmed || /\s/.test(trimmed)) return null

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed)
      return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname ? trimmed : null
    } catch {
      return null
    }
  }

  if (/^[a-z][a-z\d+.-]*:(?!\d+(?:[/?#]|$))/i.test(trimmed)) {
    return null
  }

  try {
    const url = new URL(`http://${trimmed}`)
    if (!isValidHost(url.hostname)) return null
    const scheme = defaultSchemeForHost(url.hostname)
    return `${scheme}://${trimmed}`
  } catch {
    return null
  }
}

/** Convert an IPRS IP/host/URL value into a safe http(s) href for opening in a new tab. */
export function toIprsHref(value) {
  return toExternalHref(value, () => 'http')
}

/** Convert a bookmark URL or host into a safe http(s) href for opening in a new tab. */
export function toBookmarkHref(value) {
  return toExternalHref(value, (hostname) => (
    hostname === 'localhost' || isIpv4(hostname) || hostname.startsWith('[') ? 'http' : 'https'
  ))
}
