import type { ReactNode } from 'react'

export function Card({
  children,
  className = '',
  title,
  action,
  flushTable = false,
}: {
  children: ReactNode
  className?: string
  title?: string
  action?: ReactNode
  /** Tighter padding on mobile when the card body is mainly a DataTable */
  flushTable?: boolean
}) {
  return (
    <section
      className={`min-w-0 overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[0_1px_2px_rgba(1,43,96,0.04),0_4px_12px_rgba(1,43,96,0.03)] ${flushTable ? 'card-table-flush' : ''} ${className}`}
    >
      {(title || action) && (
        <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--color-border)] bg-[var(--color-surface-muted)]/60 px-4 py-3 sm:px-5">
          {title && (
            <h2 className="min-w-0 font-display text-sm font-bold tracking-tight text-[var(--color-primary)] sm:text-[15px]">
              {title}
            </h2>
          )}
          {action ? (
            <div className="flex min-w-0 flex-wrap items-center gap-2">{action}</div>
          ) : null}
        </header>
      )}
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  )
}
