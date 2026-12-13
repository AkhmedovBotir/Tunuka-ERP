import type { Brigade } from '../types'
import { formatDate } from './format'

export type WarehouseUnit = 'metr' | 'kg' | 'dona'

export function normalizeWarehouseUnit(unit: string): WarehouseUnit {
  const u = unit.trim().toLowerCase()
  if (u === 'm2' || u === 'm²' || u === 'meter' || u === 'metr') return 'metr'
  if (u === 'shtuk' || u === 'dona' || u === 'pcs') return 'dona'
  if (u === 'kg') return 'kg'
  if (u === 'metr' || u === 'dona') return u
  return 'metr'
}

export function brigadeAvailabilityLabel(b: Brigade): string {
  if (b.is_busy) {
    const until = b.busy_until ? formatDate(b.busy_until) : '—'
    const free = b.free_from ? formatDate(b.free_from) : '—'
    return `Band: ${until}gacha, bo'shash: ${free}`
  }
  return "Bo'sh"
}

export function brigadeSelectLabel(b: Brigade): string {
  return `${b.name} (${brigadeAvailabilityLabel(b)})`
}

export function toDateInputValue(iso: string | null | undefined): string {
  if (!iso) return ''
  return iso.slice(0, 10)
}