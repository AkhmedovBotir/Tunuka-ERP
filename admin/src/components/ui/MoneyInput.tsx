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
        <span className="block text-[13px] font-medium text-[var(--color-ink)]">
          {label}
        </span>
      )}
      <input
        id={inputId}
        inputMode="numeric"
        autoComplete="off"
        className={`h-10 w-full rounded-xl border border-[var(--color-border)] bg-white px-3 text-sm tabular-nums text-[var(--color-ink)] shadow-[0_1px_2px_rgba(1,43,96,0.03)] placeholder:text-[var(--color-muted)]/75 outline-none transition hover:border-[var(--color-border-strong)] focus:border-[var(--color-accent)] focus:ring-3 focus:ring-[var(--color-accent-soft)] disabled:cursor-not-allowed disabled:bg-[var(--color-surface-muted)] disabled:opacity-60 ${error ? 'border-[var(--color-danger)]' : ''} ${className}`}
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
