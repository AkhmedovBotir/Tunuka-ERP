import type { TextareaHTMLAttributes } from 'react'

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string
  error?: string
}

export function Textarea({
  label,
  error,
  className = '',
  id,
  ...props
}: TextareaProps) {
  const inputId = id ?? props.name
  return (
    <label className="block space-y-1.5">
      {label && (
        <span className="text-sm font-medium text-[var(--color-ink)]">
          {label}
        </span>
      )}
      <textarea
        id={inputId}
        className={`min-h-[88px] w-full resize-y rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)] outline-none transition focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-soft)] ${error ? 'border-[var(--color-danger)]' : ''} ${className}`}
        {...props}
      />
      {error && (
        <span className="text-xs text-[var(--color-danger)]">{error}</span>
      )}
    </label>
  )
}