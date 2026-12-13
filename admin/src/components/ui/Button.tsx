import type { ButtonHTMLAttributes, ReactNode } from 'react'

const variants = {
  primary:
    'bg-[var(--color-accent)] text-white hover:bg-[var(--color-accent-hover)] shadow-sm shadow-[color-mix(in_srgb,var(--accent)_25%,transparent)]',
  secondary:
    'bg-white text-[var(--color-ink)] hover:bg-[var(--color-primary-soft)] border border-[var(--color-border)]',
  ghost:
    'text-[var(--color-muted)] hover:bg-[var(--color-primary-soft)] hover:text-[var(--color-ink)]',
  danger:
    'bg-[var(--color-danger)] text-white hover:bg-red-700 shadow-sm',
} as const

const sizes = {
  sm: 'px-3 py-1.5 text-sm',
  md: 'px-4 py-2 text-sm',
  lg: 'px-5 py-2.5 text-base',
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
      className={`font-menu inline-flex items-center justify-center gap-2 rounded-lg transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {loading && (
        <span className="size-4 animate-spin rounded-full border-2 border-current/25 border-t-current" />
      )}
      {children}
    </button>
  )
}