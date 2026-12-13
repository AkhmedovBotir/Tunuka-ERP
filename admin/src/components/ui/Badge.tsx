const tones = {
  default: 'bg-stone-100 text-stone-700',
  success: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200',
  warning: 'bg-amber-50 text-amber-900 ring-1 ring-amber-200',
  danger: 'bg-red-50 text-red-800 ring-1 ring-red-200',
  info: 'bg-[var(--color-primary-soft)] text-[var(--color-primary)] ring-1 ring-[var(--color-border)]',
} as const

export function Badge({
  children,
  tone = 'default',
}: {
  children: React.ReactNode
  tone?: keyof typeof tones
}) {
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${tones[tone]}`}
    >
      {children}
    </span>
  )
}