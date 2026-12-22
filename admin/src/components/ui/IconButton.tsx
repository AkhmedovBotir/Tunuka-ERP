import type { ButtonHTMLAttributes, ReactNode } from 'react'

const tones = {
  default:
    'text-[var(--color-muted)] hover:bg-[var(--color-primary-soft)] hover:text-[var(--color-primary)]',
  accent:
    'text-[var(--color-accent)] hover:bg-[var(--color-accent-soft)]',
  danger:
    'text-[var(--color-danger)] hover:bg-red-50',
  success:
    'text-emerald-700 hover:bg-emerald-50',
} as const

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
  tone?: keyof typeof tones
  children: ReactNode
}

/** Jadval Amallar ustuni uchun faqat icon tugma */
export function IconButton({
  label,
  tone = 'default',
  className = '',
  children,
  type = 'button',
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      title={label}
      aria-label={label}
      className={`inline-flex size-9 items-center justify-center rounded-lg border border-transparent transition disabled:cursor-not-allowed disabled:opacity-50 sm:size-8 ${tones[tone]} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}

export function RowActions({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-0.5">
      {children}
    </div>
  )
}
