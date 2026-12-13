import type { InputHTMLAttributes } from 'react'
import {
  formatGroupedNumber,
  parseGroupedNumber,
} from '../../utils/format'

type MoneyInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'onChange'
> & {
  label?: string
  error?: string
  /** Xom qiymat: "10000" yoki "" */
  value: string
  onValueChange: (raw: string) => void
}

export function MoneyInput({
  label,
  error,
  className = '',
  id,
  value,
  onValueChange,
  ...props
}: MoneyInputProps) {
  const inputId = id ?? props.name
  const display =
    value.trim() === ''
      ? ''
      : formatGroupedNumber(parseGroupedNumber(value))

  return (
    <label className="block space-y-1.5">
      {label && (
        <span className="block text-sm font-medium text-[var(--color-ink)]">
          {label}
        </span>
      )}
      <input
        id={inputId}
        inputMode="numeric"
        autoComplete="off"
        className={`w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)] outline-none transition focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-soft)] ${error ? 'border-[var(--color-danger)]' : ''} ${className}`}
        value={display}
        onChange={(e) => {
          const digits = e.target.value.replace(/[^\d]/g, '')
          onValueChange(digits)
        }}
        {...props}
      />
      {error && (
        <span className="text-xs text-[var(--color-danger)]">{error}</span>
      )}
    </label>
  )
}
