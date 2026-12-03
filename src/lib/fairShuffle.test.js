import { describe, expect, it } from 'vitest'
import { kocokAdil } from './fairShuffle'

describe('kocokAdil', () => {
  it('menambahkan shift_id pada detail hasil satu wilayah', async () => {
    const { kocokSatuWilayah } = await import('./fairShuffle')
    const wilayah = { id: 1, nama: 'Wilayah 1' }
    const { detail } = kocokSatuWilayah({
      wilayah,
      rumahSakit: [{ id: 10, nama: 'RS A', wilayah_id: 1, tingkat_keramaian_grup: 'hijau' }],
      supports: [{ id: 20, nama: 'Support A', wilayah_id: 1 }],
      riwayat: [],
      shiftId: 2,
    })
    expect(detail).toHaveLength(1)
    expect(detail[0].shift_id).toBe(2)
  })
  it('keeps a 60-day 6-support/5-RS simulation within a score difference of 3', () => {
    const supports = Array.from({ length: 6 }, (_, index) => ({ id: index + 1, nama: `Support ${index + 1}` }))
    const rumahSakit = [
      { id: 1, nama: 'RS Hijau A', tingkat_keramaian_grup: 'hijau' },
      { id: 2, nama: 'RS Hijau B', tingkat_keramaian_grup: 'hijau' },
      { id: 3, nama: 'RS Kuning', tingkat_keramaian_grup: 'kuning' },
      { id: 4, nama: 'RS Merah A', tingkat_keramaian_grup: 'merah' },
      { id: 5, nama: 'RS Merah B', tingkat_keramaian_grup: 'merah' },
    ]
    let riwayat = []
    for (let day = 1; day <= 60; day++) {
      const hasil = kocokAdil({ rumahSakit, supports, riwayat })
      riwayat = riwayat.concat(hasil.map((item) => ({
        ...item,
        tanggal: `2026-01-${String(day).padStart(2, '0')}`,
      })))
      riwayat = riwayat.slice(-300)
    }
    const skor = supports.map((support) => riwayat
      .filter((item) => item.user_id === support.id)
      .reduce((total, item) => total + item.bobot, 0))
    expect(Math.max(...skor) - Math.min(...skor)).toBeLessThanOrEqual(3)
  })
})
