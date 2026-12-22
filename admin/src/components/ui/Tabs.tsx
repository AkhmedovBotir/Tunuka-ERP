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
    <nav className="no-scrollbar inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-1">
      {tabs.map((tab) => {
        const isActive = active === tab.id
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`font-menu shrink-0 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs transition sm:px-4 sm:py-2 sm:text-sm ${
              isActive
                ? 'bg-white text-[var(--color-primary)] shadow-[0_1px_3px_rgba(1,43,96,0.1)] ring-1 ring-black/5'
                : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
            }`}
          >
            {tab.label}
          </button>
        )
      })}
    </nav>
  )
}
