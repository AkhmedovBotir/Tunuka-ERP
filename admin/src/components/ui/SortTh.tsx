export type SortDir = 'asc' | 'desc' | null

export function SortTh({
  label,
  sortKey,
  activeKey,
  dir,
  onSort,
  align = 'left',
  /** When true, render only the button (for FilterTh dropdowns). */
  inline = false,
}: {
  label: string
  sortKey: string
  activeKey: string | null
  dir: SortDir
  onSort: (key: string) => void
  align?: 'left' | 'right'
  inline?: boolean
}) {
  const active = activeKey === sortKey && dir != null
  const indicator = !active ? '↕' : dir === 'asc' ? '▲' : '▼'

  const button = (
    <button
      type="button"
      onClick={() => onSort(sortKey)}
      className={`inline-flex items-center gap-1 rounded-md px-1 -mx-1 py-0.5 text-[11px] font-semibold uppercase tracking-wider transition ${
        active
          ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
          : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
      }`}
    >
      {label}
      <span className="text-[10px] opacity-75">{indicator}</span>
    </button>
  )

  if (inline) return button

  return (
    <th
      data-label={label}
      className={`px-4 py-3 ${align === 'right' ? 'text-right' : ''}`}
    >
      {button}
    </th>
  )
}

/** asc → desc → null (default) */
export function nextSortDir(currentKey: string | null, currentDir: SortDir, clickedKey: string): {
  key: string | null
  dir: SortDir
} {
  if (currentKey !== clickedKey || currentDir == null) {
    return { key: clickedKey, dir: 'asc' }
  }
  if (currentDir === 'asc') {
    return { key: clickedKey, dir: 'desc' }
  }
  return { key: null, dir: null }
}
