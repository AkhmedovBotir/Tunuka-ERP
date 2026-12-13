import { useEffect, useRef, type ReactNode } from 'react'

function syncTableLabels(table: HTMLTableElement) {
  const headers = Array.from(table.querySelectorAll('thead th')).map((th) =>
    (th.textContent ?? '').trim(),
  )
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

  useEffect(() => {
    const table = tableRef.current
    if (!table) return
    syncTableLabels(table)
    const obs = new MutationObserver(() => syncTableLabels(table))
    obs.observe(table, { childList: true, subtree: true })
    return () => obs.disconnect()
  }, [children])

  return (
    <div className="responsive-table-wrap w-full max-w-full md:overflow-x-auto md:rounded-xl md:border md:border-[var(--color-border)] md:bg-white">
      <table
        ref={tableRef}
        className={`responsive-table w-full text-left text-sm md:min-w-[600px] ${className}`}
      >
        {children}
      </table>
    </div>
  )
}

export function DataTableHead({ children }: { children: ReactNode }) {
  return (
    <thead className="border-b border-[var(--color-border)] bg-[var(--color-primary-soft)] text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
      {children}
    </thead>
  )
}

export function DataTableBody({ children }: { children: ReactNode }) {
  return <tbody className="divide-y divide-[var(--color-border)]">{children}</tbody>
}
