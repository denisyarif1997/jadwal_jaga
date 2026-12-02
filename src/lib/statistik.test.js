import { describe, expect, it } from 'vitest'
import {
  computeFairnessStats,
  computeRegionSummaries,
  computeRotationHeatmap,
  filterStatistikData,
  getHeatmapCellClass,
} from './statistik'

const WILAYAHS = [
  { id: 1, nama: 'Wilayah 1', aktif: 1 },
  { id: 2, nama: 'Wilayah 2', aktif: 1 },
  { id: 3, nama: 'Wilayah Lama', aktif: 0 },
]

const USERS = [
  { id: 1, nama: 'Andi', role: 'support', wilayah_id: 1, wilayah_nama: 'Wilayah 1', aktif: 1 },
  { id: 2, nama: 'Budi', role: 'support', wilayah_id: 1, wilayah_nama: 'Wilayah 1', aktif: 1 },
  { id: 3, nama: 'Citra', role: 'support', wilayah_id: 2, wilayah_nama: 'Wilayah 2', aktif: 1 },
  { id: 4, nama: 'Dewi', role: 'support', wilayah_id: null, wilayah_nama: null, aktif: 1 },
  { id: 5, nama: 'Admin', role: 'admin', wilayah_id: null, wilayah_nama: null, aktif: 1 },
  { id: 6, nama: 'Nonaktif', role: 'support', wilayah_id: 1, wilayah_nama: 'Wilayah 1', aktif: 0 },
]

const HOSPITALS = [
  { id: 10, nama: 'RS Harapan', iprs: 'IPRS01', tingkat_keramaian_grup: 'hijau', wilayah_id: 1, wilayah_nama: 'Wilayah 1', aktif: 1 },
  { id: 11, nama: 'RS Sentosa', iprs: 'IPRS02', tingkat_keramaian_grup: 'merah', wilayah_id: 1, wilayah_nama: 'Wilayah 1', aktif: 1 },
  { id: 12, nama: 'RS Melati', iprs: 'IPRS03', tingkat_keramaian_grup: 'kuning', wilayah_id: 2, wilayah_nama: 'Wilayah 2', aktif: 1 },
  { id: 13, nama: 'RS Lepas', iprs: 'IPRS04', tingkat_keramaian_grup: 'hijau', wilayah_id: null, wilayah_nama: null, aktif: 1 },
]

const ROWS = [
  { user_id: 1, rumah_sakit_id: 11, bobot: 3, tanggal: '2026-11-28' },
  { user_id: 1, rumah_sakit_id: 11, bobot: 3, tanggal: '2026-11-30' },
  { user_id: 2, rumah_sakit_id: 10, bobot: 1, tanggal: '2026-11-29' },
  { user_id: 3, rumah_sakit_id: 12, bobot: 2, tanggal: '2026-11-30' },
]

describe('statistik helpers', () => {
  it('filters support, hospitals, and rows by region or unassigned', () => {
    const region1 = filterStatistikData({ users: USERS, hospitals: HOSPITALS, rows: ROWS, wilayahId: '1' })
    expect(region1.users.map((u) => u.nama)).toEqual(['Andi', 'Budi'])
    expect(region1.hospitals.map((r) => r.nama)).toEqual(['RS Harapan', 'RS Sentosa'])
    expect(region1.rows).toHaveLength(3)

    const unassigned = filterStatistikData({ users: USERS, hospitals: HOSPITALS, rows: ROWS, wilayahId: 'unassigned' })
    expect(unassigned.users.map((u) => u.nama)).toEqual(['Dewi'])
    expect(unassigned.hospitals.map((r) => r.nama)).toEqual(['RS Lepas'])
    expect(unassigned.rows).toHaveLength(0)
  })

  it('computes fairness stats accurately per scope', () => {
    const region1 = filterStatistikData({ users: USERS, hospitals: HOSPITALS, rows: ROWS, wilayahId: '1' })
    const { data, summary } = computeFairnessStats({ users: region1.users, rows: region1.rows })

    expect(data).toHaveLength(2)
    expect(data[0]).toMatchObject({ nama: 'Andi', jumlah: 2, bobot: 6, merah: 2 })
    expect(data[1]).toMatchObject({ nama: 'Budi', jumlah: 1, bobot: 1, hijau: 1 })
    expect(summary.max).toBe(6)
    expect(summary.min).toBe(1)
    expect(summary.diff).toBe(5)
    expect(summary.isFair).toBe(false)
    expect(summary.totalShifts).toBe(3)
  })

  it('builds rotation heatmap sorted by crowd level and computes coverage', () => {
    const region1 = filterStatistikData({ users: USERS, hospitals: HOSPITALS, rows: ROWS, wilayahId: '1' })
    const heatmap = computeRotationHeatmap({
      users: region1.users,
      hospitals: region1.hospitals,
      rows: region1.rows,
    })

    expect(heatmap.hospitals.map((rs) => rs.nama)).toEqual(['RS Sentosa', 'RS Harapan'])
    expect(heatmap.rows[0].nama).toBe('Andi')
    expect(heatmap.rows[0].cells[0]).toMatchObject({
      hospitalNama: 'RS Sentosa',
      count: 2,
      bobot: 6,
      lastDate: '2026-11-30',
    })
    expect(heatmap.rows[0].cells[1].count).toBe(0)
    expect(heatmap.summary).toMatchObject({
      totalPairs: 4,
      coveredPairs: 2,
      uncoveredPairs: 2,
      coveragePct: 50,
      maxCount: 2,
      topPair: { supportNama: 'Andi', rsNama: 'RS Sentosa', count: 2 },
    })

    const merahOnly = computeRotationHeatmap({
      users: region1.users,
      hospitals: region1.hospitals,
      rows: region1.rows,
      crowdFilter: 'merah',
    })
    expect(merahOnly.hospitals.map((rs) => rs.nama)).toEqual(['RS Sentosa'])
    expect(merahOnly.summary.coveragePct).toBe(50)
  })

  it('builds per-region comparison summaries for active wilayahs', () => {
    const summaries = computeRegionSummaries({ wilayahs: WILAYAHS, users: USERS, hospitals: HOSPITALS, rows: ROWS })
    expect(summaries).toHaveLength(2)
    expect(summaries[0]).toMatchObject({ nama: 'Wilayah 1', diff: 5, isFair: false, coveragePct: 50 })
    expect(summaries[1]).toMatchObject({ nama: 'Wilayah 2', diff: 0, isFair: true, coveragePct: 100 })
  })

  it('returns distinct classes across heatmap intensity buckets', () => {
    expect(getHeatmapCellClass(0)).toContain('bg-slate-50')
    expect(getHeatmapCellClass(1)).toContain('bg-emerald-50')
    expect(getHeatmapCellClass(2)).toContain('bg-sky-100')
    expect(getHeatmapCellClass(3)).toContain('bg-amber-100')
    expect(getHeatmapCellClass(5)).toContain('bg-rose-100')
  })
})
