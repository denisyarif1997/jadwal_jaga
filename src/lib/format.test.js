import { describe, expect, it } from 'vitest'
import { formatTanggalHari, teksWhatsApp } from './format'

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
      `*PIC Jaga Support — ${formatTanggalHari(tanggal)}*\nRS A [Wilayah Timur]: Agung\nRS B [Wilayah Barat]: Budi`,
    )
  })
})
