import { describe, expect, it } from 'vitest'
import { emojiKeramaian, formatTanggalHari, formatWaktu, teksWhatsApp, toBookmarkHref, toIprsHref } from './format'

describe('formatWaktu', () => {
  it('formats UTC timestamps in the Jakarta timezone regardless of the host timezone', () => {
    const expected = new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    }).format(new Date('2026-12-04T11:00:00Z'))

    expect(formatWaktu('2026-12-04 11:00:00')).toBe(expected)
  })
})

describe('emojiKeramaian', () => {
  it('uses the same traffic-level colors as the original shuffle page', () => {
    expect(emojiKeramaian('merah')).toBe('🔴')
    expect(emojiKeramaian('kuning')).toBe('🟡')
    expect(emojiKeramaian('hijau')).toBe('🟢')
    expect(emojiKeramaian('unknown')).toBe('⚪')
  })
})

describe('teksWhatsApp', () => {
  it('copies only the hospital name, region, and support name for each assignment', () => {
    const tanggal = '2026-12-01'
    const items = [
      { rumah_sakit_id: 1, user_id: 2, wilayah_nama: 'Wilayah Barat' },
      { rumah_sakit_id: 2, user_id: 1, wilayah_nama: 'Wilayah Timur' },
    ]
    const rsMap = new Map([
      [1, { nama: 'RS B', iprs: 'IPRS123', tingkat_keramaian_grup: 'merah' }],
      [2, { nama: 'RS A', iprs: 'IPRS456', tingkat_keramaian_grup: 'hijau' }],
    ])
    const userMap = new Map([
      [1, { nama: 'Agung' }],
      [2, { nama: 'Budi' }],
    ])

    expect(teksWhatsApp(tanggal, items, rsMap, userMap)).toBe(
      `*deni-workspace — ${formatTanggalHari(tanggal)}*\nRS A [Wilayah Timur]: Agung\nRS B [Wilayah Barat]: Budi`,
    )
  })
})

describe('toIprsHref', () => {
  it('prepends http:// for bare IP addresses, hosts, ports, and paths', () => {
    expect(toIprsHref('192.168.1.10')).toBe('http://192.168.1.10')
    expect(toIprsHref(' 10.20.30.40:8080/simrs ')).toBe('http://10.20.30.40:8080/simrs')
    expect(toIprsHref('localhost:3000')).toBe('http://localhost:3000')
    expect(toIprsHref('simrs.rs.local:8443')).toBe('http://simrs.rs.local:8443')
  })

  it('preserves explicit http and https URLs', () => {
    expect(toIprsHref('http://192.168.1.10')).toBe('http://192.168.1.10')
    expect(toIprsHref('https://10.0.0.1:8443/login')).toBe('https://10.0.0.1:8443/login')
  })

  it('returns null for non-IP codes, empty values, and unsafe schemes', () => {
    expect(toIprsHref('IPRS001')).toBeNull()
    expect(toIprsHref('')).toBeNull()
    expect(toIprsHref('999.999.999.999')).toBeNull()
    expect(toIprsHref('javascript:alert(1)')).toBeNull()
    expect(toIprsHref('data:text/html,hello')).toBeNull()
  })
})

describe('toBookmarkHref', () => {
  it('defaults domains to https:// and IPs/localhost to http://', () => {
    expect(toBookmarkHref('github.com/org/repo')).toBe('https://github.com/org/repo')
    expect(toBookmarkHref('192.168.1.50:8080')).toBe('http://192.168.1.50:8080')
    expect(toBookmarkHref('localhost:3000')).toBe('http://localhost:3000')
  })

  it('preserves explicit http and https URLs and rejects unsafe schemes', () => {
    expect(toBookmarkHref('https://example.com')).toBe('https://example.com')
    expect(toBookmarkHref('http://intranet.local')).toBe('http://intranet.local')
    expect(toBookmarkHref('javascript:alert(1)')).toBeNull()
  })
})
