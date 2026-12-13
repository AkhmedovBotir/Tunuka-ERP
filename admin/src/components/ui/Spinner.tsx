export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12 text-[var(--color-muted)]">
      <span className="size-8 animate-spin rounded-full border-2 border-stone-200 border-t-[var(--color-accent)]" />
      {label && <p className="text-sm">{label}</p>}
    </div>
  )
}