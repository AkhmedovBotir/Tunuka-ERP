import { useState, type InputHTMLAttributes } from 'react'

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
}

export function Input({
  label,
  error,
  className = '',
  id,
  type,
  ...props
}: InputProps) {
  const inputId = id ?? props.name
  const isPassword = type === 'password'
  const [showPassword, setShowPassword] = useState(false)
  const resolvedType = isPassword ? (showPassword ? 'text' : 'password') : type

  return (
    <label className="block space-y-1.5">
      {label && (
        <span className="block text-[13px] font-medium text-[var(--color-ink)]">
          {label}
        </span>
      )}
      <div className="relative">
        <input
          id={inputId}
          type={resolvedType}
          className={`h-10 w-full rounded-xl border border-[var(--color-border)] bg-white px-3 text-sm text-[var(--color-ink)] shadow-[0_1px_2px_rgba(1,43,96,0.03)] placeholder:text-[var(--color-muted)]/75 outline-none transition hover:border-[var(--color-border-strong)] focus:border-[var(--color-accent)] focus:ring-3 focus:ring-[var(--color-accent-soft)] disabled:cursor-not-allowed disabled:bg-[var(--color-surface-muted)] disabled:opacity-60 ${isPassword ? 'pr-10' : ''} ${error ? 'border-[var(--color-danger)]' : ''} ${className}`}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'Parolni yashirish' : "Parolni ko'rsatish"}
            className="absolute inset-y-0 right-0 flex items-center justify-center px-3 text-[var(--color-muted)] transition hover:text-[var(--color-ink)]"
          >
            {showPassword ? (
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                <line x1="1" y1="1" x2="23" y2="23" />
              </svg>
            ) : (
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            )}
          </button>
        )}
      </div>
      {error && (
        <span className="text-xs text-[var(--color-danger)]">{error}</span>
      )}
    </label>
  )
}
