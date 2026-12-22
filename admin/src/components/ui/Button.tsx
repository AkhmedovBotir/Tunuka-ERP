import type { ButtonHTMLAttributes, ReactNode } from 'react'

const variants = {
  primary:
    'bg-[var(--color-accent)] text-white hover:bg-[var(--color-accent-hover)] shadow-[0_1px_2px_rgba(253,62,1,0.28)] hover:shadow-[0_4px_12px_rgba(253,62,1,0.24)]',
  secondary:
    'bg-white text-[var(--color-ink)] border border-[var(--color-border)] shadow-[0_1px_2px_rgba(1,43,96,0.04)] hover:border-[var(--color-border-strong)] hover:bg-[var(--color-surface-muted)]',
  ghost:
    'text-[var(--color-muted)] hover:bg-[var(--color-primary-soft)] hover:text-[var(--color-ink)]',
  danger:
    'bg-[var(--color-danger)] text-white hover:bg-red-700 shadow-[0_1px_2px_rgba(211,47,47,0.25)]',
} as const

const sizes = {
  sm: 'h-9 px-3 text-xs sm:text-sm',
  md: 'h-10 px-4 text-sm',
  lg: 'h-11 px-5 text-base',
} as const

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof variants
  size?: keyof typeof sizes
  loading?: boolean
  children: ReactNode
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading,
  disabled,
  className = '',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      className={`font-menu inline-flex shrink-0 items-center justify-center gap-2 rounded-xl whitespace-nowrap transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {loading && (
        <span className="size-4 animate-spin rounded-full border-2 border-current/25 border-t-current" />
      )}
      {children}
    </button>
  )
}
