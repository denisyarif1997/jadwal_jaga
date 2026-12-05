import { describe, expect, it } from 'vitest'
import { buildDispatcherResolverInsights } from './dispatcherResolverReport'

describe('buildDispatcherResolverInsights', () => {
  it('summarizes role workloads, recurring pairs, and regional coverage', () => {
    const rows = [
      {
        tanggal: '2026-12-01',
        shift_id: 1,
        shift_nama: 'Shift 1',
        rumah_sakit_id: 10,
        dispatcher_id: 1,
        dispatcher_nama: 'Dina',
        resolver_id: 2,
        resolver_nama: 'Raka',
        wilayah_id: 5,
        wilayah_nama: 'Utara',
      },
      {
        tanggal: '2026-12-02',
        shift_id: 1,
        shift_nama: 'Shift 1',
        rumah_sakit_id: 11,
        dispatcher_id: 1,
        dispatcher_nama: 'Dina',
        resolver_id: 2,
        resolver_nama: 'Raka',
        wilayah_id: 5,
        wilayah_nama: 'Utara',
      },
      {
        tanggal: '2026-12-02',
        shift_id: 2,
        shift_nama: 'Shift 2',
        rumah_sakit_id: 12,
        dispatcher_id: 3,
        dispatcher_nama: 'Bima',
        resolver_id: 4,
        resolver_nama: 'Sari',
        wilayah_id: 6,
        wilayah_nama: 'Selatan',
      },
    ]

    const insights = buildDispatcherResolverInsights(rows)

    expect(insights).toMatchObject({
      assignments: 3,
      dates: 2,
      dispatcher: {
        total: 3,
        people: [
          { id: 1, nama: 'Dina', jumlah: 2, kontribusi: 2 / 3 * 100 },
          { id: 3, nama: 'Bima', jumlah: 1, kontribusi: 1 / 3 * 100 },
        ],
      },
      resolver: {
        total: 3,
        people: [
          { id: 2, nama: 'Raka', jumlah: 2 },
          { id: 4, nama: 'Sari', jumlah: 1 },
        ],
      },
      repeatedPairs: [
        {
          dispatcher_nama: 'Dina',
          resolver_nama: 'Raka',
          jumlah: 2,
          rumahSakit: 2,
          tanggal: 2,
        },
      ],
      coverage: [
        { wilayah_nama: 'Selatan', shift_nama: 'Shift 2', jumlah: 1, rumahSakit: 1, tanggal: 1 },
        { wilayah_nama: 'Utara', shift_nama: 'Shift 1', jumlah: 2, rumahSakit: 2, tanggal: 2 },
      ],
    })
  })

  it('returns empty role and pair summaries when no schedules match', () => {
    expect(buildDispatcherResolverInsights([])).toMatchObject({
      assignments: 0,
      dates: 0,
      dispatcher: { total: 0, average: 0, people: [] },
      resolver: { total: 0, average: 0, people: [] },
      pairs: [],
      repeatedPairs: [],
      coverage: [],
    })
  })
})
