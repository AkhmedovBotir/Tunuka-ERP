import { useMemo, useState } from 'react'
import { nextSortDir, type SortDir } from '../components/ui/SortTh'

export type FilterMap = Record<string, string>

/**
 * Client-side filter + sort for lists already loaded in memory.
 */
export function useClientTable<T>({
  rows,
  filterFns,
  sortFns,
  initialFilters = {},
  defaultSortKey = null,
  defaultSortDir = null,
}: {
  rows: T[]
  filterFns: Partial<Record<string, (row: T, value: string) => boolean>>
  sortFns: Partial<Record<string, (a: T, b: T) => number>>
  initialFilters?: FilterMap
  defaultSortKey?: string | null
  defaultSortDir?: SortDir
}) {
  const [filters, setFilters] = useState<FilterMap>(initialFilters)
  const [openFilter, setOpenFilter] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<string | null>(defaultSortKey)
  const [sortDir, setSortDir] = useState<SortDir>(defaultSortDir)

  const filtersActive = useMemo(
    () => Object.values(filters).some((v) => String(v ?? '').trim() !== ''),
    [filters],
  )

  const filtered = useMemo(() => {
    let list = [...rows]
    for (const [key, raw] of Object.entries(filters)) {
      const value = String(raw ?? '').trim()
      if (!value) continue
      const fn = filterFns[key]
      if (!fn) continue
      list = list.filter((row) => fn(row, value))
    }
    if (sortKey && sortDir) {
      const cmp = sortFns[sortKey]
      if (cmp) {
        list.sort((a, b) => {
          const r = cmp(a, b)
          return sortDir === 'asc' ? r : -r
        })
      }
    }
    return list
  }, [rows, filters, filterFns, sortKey, sortDir, sortFns])

  function setFilter(key: string, value: string) {
    setFilters((prev) => ({ ...prev, [key]: value }))
  }

  function clearFilters() {
    setFilters(initialFilters)
    setOpenFilter(null)
  }

  function toggleFilter(key: string) {
    setOpenFilter((prev) => (prev === key ? null : key))
  }

  function onSort(key: string) {
    const next = nextSortDir(sortKey, sortDir, key)
    setSortKey(next.key)
    setSortDir(next.dir)
  }

  return {
    rows: filtered,
    filters,
    setFilter,
    setFilters,
    clearFilters,
    filtersActive,
    openFilter,
    toggleFilter,
    setOpenFilter,
    sortKey,
    sortDir,
    onSort,
  }
}
