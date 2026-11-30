import { WARNA } from '../lib/constants'

export default function BadgeKeramaian({ value }) {
  const item = WARNA[value] ?? WARNA.hijau
  return <span className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-semibold ${item.badge}`}>{item.label}</span>
}
