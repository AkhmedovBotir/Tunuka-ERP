import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { Button } from './Button'
import { Modal } from './Modal'

export interface RegisteredTableFilter {
  id: string
  label: string
  active: boolean
  content: ReactNode
}

interface DataTableFilterContextValue {
  registerFilter: (filter: RegisteredTableFilter) => void
  unregisterFilter: (id: string) => void
}

const DataTableFilterContext =
  createContext<DataTableFilterContextValue | null>(null)

export function useDataTableFilterContext() {
  return useContext(DataTableFilterContext)
}

function IconFilter({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
    </svg>
  )
}

function headerLabel(th: Element): string {
  const explicit = th.getAttribute('data-label')
  if (explicit != null && explicit !== '') return explicit.trim()
  const btn = th.querySelector(':scope > button')
  if (btn) {
    const clone = btn.cloneNode(true) as HTMLElement
    clone.querySelectorAll('span').forEach((s) => s.remove())
    return (clone.textContent ?? '').trim()
  }
  return (th.textContent ?? '').trim()
}

function syncTableLabels(table: HTMLTableElement) {
  const headers = Array.from(table.querySelectorAll('thead th')).map(headerLabel)
  if (headers.length === 0) return
  table.querySelectorAll('tbody tr').forEach((tr) => {
    Array.from(tr.children).forEach((cell, idx) => {
      if (cell.tagName === 'TD') {
        const label = headers[idx] ?? ''
        if (cell.getAttribute('data-label') !== label) {
          cell.setAttribute('data-label', label)
        }
      }
    })
  })
}

export function DataTable({
  children,
  className = '',
}: {
  children: ReactNode
  className?: string
}) {
  const tableRef = useRef<HTMLTableElement>(null)
  const tableId = useId()
  const [filters, setFilters] = useState<RegisteredTableFilter[]>([])
  const [filterOpen, setFilterOpen] = useState(false)
  const [portalSlot, setPortalSlot] = useState<HTMLElement | null>(null)

  const registerFilter = useCallback((filter: RegisteredTableFilter) => {
    setFilters((prev) => {
      const idx = prev.findIndex((f) => f.id === filter.id)
      if (idx === -1) return [...prev, filter]
      const next = [...prev]
      next[idx] = filter
      return next
    })
  }, [])

  const unregisterFilter = useCallback((id: string) => {
    setFilters((prev) => prev.filter((f) => f.id !== id))
  }, [])

  useEffect(() => {
    if (filters.length === 0) {
      setPortalSlot(null)
      return
    }
    const slot = document.querySelector<HTMLElement>('[data-page-filter-slot]')
    if (!slot) {
      setPortalSlot(null)
      return
    }
    const owner = slot.getAttribute('data-owner')
    if (owner && owner !== tableId) {
      setPortalSlot(null)
      return
    }
    slot.setAttribute('data-owner', tableId)
    setPortalSlot(slot)
    return () => {
      if (slot.getAttribute('data-owner') === tableId) {
        slot.removeAttribute('data-owner')
      }
    }
  }, [filters.length, tableId])

  useEffect(() => {
    const table = tableRef.current
    if (!table) return
    syncTableLabels(table)
    const obs = new MutationObserver(() => syncTableLabels(table))
    obs.observe(table, { childList: true, subtree: true })
    return () => obs.disconnect()
  }, [children])

  // Drop arbitrary min-w-* from callers on small screens (CSS also forces min-width:0).
  const desktopMin =
    /\bmin-w-(?:\[|0\b)/.test(className) ? '' : 'md:min-w-[600px]'

  const activeCount = filters.filter((f) => f.active).length

  const filterButton =
    filters.length > 0 ? (
      <Button
        type="button"
        variant={activeCount > 0 ? 'primary' : 'secondary'}
        size={portalSlot ? 'md' : 'sm'}
        onClick={() => setFilterOpen(true)}
      >
        <IconFilter size={15} />
        <span>Filtr</span>
        {activeCount > 0 ? (
          <span className="ml-0.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-white/25 px-1 text-[10px] font-bold">
            {activeCount}
          </span>
        ) : null}
      </Button>
    ) : null

  return (
    <DataTableFilterContext.Provider
      value={{ registerFilter, unregisterFilter }}
    >
      {filterButton
        ? portalSlot
          ? createPortal(filterButton, portalSlot)
          : (
              <div className="mb-2.5 flex items-center justify-end gap-2">
                {filterButton}
              </div>
            )
        : null}

      <div className="responsive-table-wrap w-full max-w-full min-w-0 md:overflow-x-auto md:rounded-xl md:border md:border-[var(--color-border)] md:bg-white [-webkit-overflow-scrolling:touch]">
        <table
          ref={tableRef}
          className={`responsive-table w-full text-left text-sm tabular-nums ${desktopMin} ${className}`}
        >
          {children}
        </table>
      </div>

      <Modal
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        title="Filtrlar"
        size="md"
        footer={
          <Button size="sm" onClick={() => setFilterOpen(false)}>
            Qo‘llash
          </Button>
        }
      >
        <div className="grid gap-3.5 sm:grid-cols-2">
          {filters.map((f) => (
            <div key={f.id} className="space-y-1.5">
              <p className="text-xs font-semibold text-[var(--color-ink)]">
                {f.label}
              </p>
              <div>{f.content}</div>
            </div>
          ))}
        </div>
      </Modal>
    </DataTableFilterContext.Provider>
  )
}

export function DataTableHead({ children }: { children: ReactNode }) {
  return (
    <thead className="border-b border-[var(--color-border)] bg-[var(--color-surface-muted)] text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
      {children}
    </thead>
  )
}

export function DataTableBody({ children }: { children: ReactNode }) {
  return (
    <tbody className="divide-y divide-[var(--color-border)]/75 [&_tr]:transition-colors md:[&_tr:hover]:bg-[var(--color-primary-soft)]/55">
      {children}
    </tbody>
  )
}
