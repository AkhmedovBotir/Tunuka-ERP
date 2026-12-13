import type { SelectHTMLAttributes } from 'react'

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string
}

export function Select({
  label,
  className = '',
  children,
  ...props
}: SelectProps) {
  return (
    <label className="block space-y-1.5">
      {label && (
        <span className="block text-sm font-medium text-[var(--color-ink)]">
          {label}
        </span>
      )}
      <select
        className={`w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-ink)] outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-soft)] ${className}`}
        {...props}
      >
        {children}
      </select>
    </label>
  )
}