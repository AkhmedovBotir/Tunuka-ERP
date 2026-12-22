const tones = {
  default: 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200/80',
  success: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200/80',
  warning: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200/90',
  danger: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200/80',
  info: 'bg-[var(--color-primary-soft)] text-[var(--color-primary)] ring-1 ring-inset ring-[var(--color-primary)]/15',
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
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${tones[tone]}`}
    >
      {children}
    </span>
  )
}
