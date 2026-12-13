import type { ReactNode } from 'react'

export function Card({
  children,
  className = '',
  title,
  action,
}: {
  children: ReactNode
  className?: string
  title?: string
  action?: ReactNode
}) {
  return (
    <section
      className={`min-w-0 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] shadow-sm shadow-[color-mix(in_srgb,var(--primary)_8%,transparent)] ${className}`}
    >
      {(title || action) && (
        <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--color-border)] px-3.5 py-3 sm:px-5">
          {title && (
            <h2 className="font-display text-sm font-bold text-[var(--color-primary)] sm:text-base">
              {title}
            </h2>
          )}
          {action}
        </header>
      )}
      <div className="p-3.5 sm:p-5">{children}</div>
    </section>
  )
}
