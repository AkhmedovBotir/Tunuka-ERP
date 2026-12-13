export interface TabItem {
  id: string
  label: string
}

export function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: TabItem[]
  active: string
  onChange: (id: string) => void
}) {
  return (
    <nav className="no-scrollbar flex gap-1 overflow-x-auto border-b border-[var(--color-border)] pb-px">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => onChange(tab.id)}
          className={`font-menu shrink-0 rounded-t-lg px-3 py-2 text-xs transition sm:px-4 sm:py-2.5 sm:text-sm ${
            active === tab.id
              ? 'border border-b-0 border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-accent)]'
              : 'text-[var(--color-muted)] hover:bg-white/60 hover:text-[var(--color-primary)]'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </nav>
  )
}
