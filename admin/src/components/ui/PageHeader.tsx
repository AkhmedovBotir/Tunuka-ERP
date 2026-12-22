import type { ReactNode } from 'react'

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <h1 className="font-display text-xl font-bold tracking-tight text-[var(--color-primary)] sm:text-2xl">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 text-xs text-[var(--color-muted)] sm:text-sm">
            {subtitle}
          </p>
        )}
      </div>
      <div className="page-actions flex min-w-0 flex-wrap items-center gap-2 sm:max-w-none sm:justify-end">
        <span data-page-filter-slot="" className="contents" />
        {actions}
      </div>
    </div>
  )
}
