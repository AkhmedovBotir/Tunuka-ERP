import {
  Children,
  isValidElement,
  useEffect,
  useId,
  type ReactElement,
  type ReactNode,
} from 'react'
import { useDataTableFilterContext } from './DataTable'
import { SortTh, type SortDir } from './SortTh'

interface ExtractedSort {
  sortKey: string
  activeKey: string | null
  dir: SortDir
  onSort: (key: string) => void
}

function extractSortAndFilterControls(node: ReactNode): {
  sort: ExtractedSort | null
  controls: ReactNode[]
} {
  let sort: ExtractedSort | null = null
  const controls: ReactNode[] = []

  Children.forEach(node, (child) => {
    if (!isValidElement(child)) {
      if (child != null && child !== false && child !== '') {
        controls.push(child)
      }
      return
    }

    if (child.type === SortTh) {
      const props = child.props as ExtractedSort
      sort = {
        sortKey: props.sortKey,
        activeKey: props.activeKey,
        dir: props.dir,
        onSort: props.onSort,
      }
      return
    }

    const el = child as ReactElement<{ children?: ReactNode }>
    if (el.props?.children != null) {
      const nested = extractSortAndFilterControls(el.props.children)
      if (nested.sort && !sort) sort = nested.sort
      // If this wrapper ONLY contained a SortTh (like <div className="mt-1"><SortTh .../></div>), omit it from filter controls.
      if (nested.sort && nested.controls.length === 0) {
        return
      }
    }

    controls.push(child)
  })

  return { sort, controls }
}

export function FilterTh({
  label,
  active,
  children,
  align = 'left',
}: {
  label: string
  active: boolean
  open?: boolean
  onToggle?: () => void
  children: ReactNode
  align?: 'left' | 'right'
}) {
  const ctx = useDataTableFilterContext()
  const id = useId()
  const { sort, controls } = extractSortAndFilterControls(children)

  useEffect(() => {
    if (!ctx || controls.length === 0) return
    ctx.registerFilter({
      id,
      label,
      active,
      content: controls,
    })
  }, [ctx, id, label, active, children])

  useEffect(() => {
    if (!ctx) return
    return () => ctx.unregisterFilter(id)
  }, [ctx, id])

  if (sort) {
    const isSorted = sort.activeKey === sort.sortKey && sort.dir != null
    const indicator = !isSorted ? '↕' : sort.dir === 'asc' ? '▲' : '▼'
    return (
      <th
        data-label={label}
        className={`px-4 py-3 ${align === 'right' ? 'text-right' : ''}`}
      >
        <button
          type="button"
          onClick={() => sort.onSort(sort.sortKey)}
          className={`inline-flex items-center gap-1 rounded-md px-1 -mx-1 py-0.5 text-left text-[11px] font-semibold uppercase tracking-wider transition ${
            isSorted || active
              ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
              : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
          }`}
        >
          {label}
          <span className="text-[10px] opacity-75">{indicator}</span>
        </button>
      </th>
    )
  }

  return (
    <th
      data-label={label}
      className={`px-4 py-3 text-[11px] font-semibold uppercase tracking-wider ${
        active ? 'text-[var(--color-accent)]' : 'text-[var(--color-muted)]'
      } ${align === 'right' ? 'text-right' : ''}`}
    >
      {label}
    </th>
  )
}
