interface PhoneInputProps {
  label?: string
  value: string
  onChange: (value: string) => void
  error?: string
  required?: boolean
  disabled?: boolean
  className?: string
  id?: string
  name?: string
}

function extractLocalDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (digits.startsWith('998') && digits.length > 9) {
    return digits.slice(3, 12)
  }
  if (digits.startsWith('998') && raw.trim().startsWith('+')) {
    return digits.slice(3, 12)
  }
  return digits.slice(0, 9)
}

function formatUzLocal(digits: string): string {
  const d = digits.slice(0, 9)
  const parts: string[] = []
  if (d.length > 0) parts.push(d.slice(0, 2))
  if (d.length > 2) parts.push(d.slice(2, 5))
  if (d.length > 5) parts.push(d.slice(5, 7))
  if (d.length > 7) parts.push(d.slice(7, 9))
  return parts.join(' ')
}

export function PhoneInput({
  label,
  value,
  onChange,
  error,
  required,
  disabled,
  className = '',
  id,
  name,
}: PhoneInputProps) {
  const localDigits = extractLocalDigits(value)
  const formatted = formatUzLocal(localDigits)

  return (
    <label className={`block space-y-1.5 ${className}`}>
      {label && (
        <span className="block text-[13px] font-medium text-[var(--color-ink)]">
          {label}
        </span>
      )}
      <div
        className={`flex h-10 w-full overflow-hidden rounded-xl border border-[var(--color-border)] bg-white shadow-[0_1px_2px_rgba(1,43,96,0.03)] transition hover:border-[var(--color-border-strong)] focus-within:border-[var(--color-accent)] focus-within:ring-3 focus-within:ring-[var(--color-accent-soft)] ${error ? 'border-[var(--color-danger)]' : ''} ${disabled ? 'cursor-not-allowed bg-[var(--color-surface-muted)] opacity-60' : ''}`}
      >
        <span className="flex shrink-0 select-none items-center border-r border-[var(--color-border)] bg-[var(--color-surface-muted)] px-3 text-sm font-semibold text-[var(--color-ink)]">
          +998
        </span>
        <input
          id={id ?? name}
          name={name}
          type="tel"
          inputMode="numeric"
          value={formatted}
          disabled={disabled}
          required={required}
          placeholder="90 123 45 67"
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 9)
            onChange(digits ? `+998${digits}` : '')
          }}
          className="h-full w-full min-w-0 bg-transparent px-3 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)]/75 outline-none"
        />
      </div>
      {error && (
        <span className="text-xs text-[var(--color-danger)]">{error}</span>
      )}
    </label>
  )
}
