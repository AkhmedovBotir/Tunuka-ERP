import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { NavIcon } from '../components/icons'
import { visibleNavGroups, type NavGroup } from '../utils/roles'

const GROUP_META: Record<string, { subtitle: string; tone: string }> = {
  orders: {
    subtitle: 'Mijozlar, buyurtmalar, tashqi brigada va qarzlar',
    tone: 'bg-blue-50 text-blue-600 ring-blue-200/70',
  },
  warehouse: {
    subtitle: 'Statistika, kirim, chiqim, sotuv POS va nasiya',
    tone: 'bg-amber-50 text-amber-600 ring-amber-200/70',
  },
  catalog: {
    subtitle: 'Kategoriyalar, mahsulotlar va fasonlar',
    tone: 'bg-violet-50 text-violet-600 ring-violet-200/70',
  },
  team: {
    subtitle: 'Brigadalar, ustalar va xodimlar hisoblari',
    tone: 'bg-teal-50 text-teal-600 ring-teal-200/70',
  },
  leads: {
    subtitle: 'Saytdan kelgan arizalar va leadlar boshqaruvi',
    tone: 'bg-orange-50 text-orange-600 ring-orange-200/70',
  },
  finance: {
    subtitle: 'Balans, buyurtma foydasi va kirim-chiqim',
    tone: 'bg-emerald-50 text-emerald-600 ring-emerald-200/70',
  },
  stats: {
    subtitle: "To'laqonli tahlil, filterlar va Excel eksport",
    tone: 'bg-sky-50 text-sky-600 ring-sky-200/70',
  },
  staff: {
    subtitle: 'Omborchi va xodimlar hisoblari',
    tone: 'bg-indigo-50 text-indigo-600 ring-indigo-200/70',
  },
  settings: {
    subtitle: 'Kompaniya, printer, drayver va chek sozlamalari',
    tone: 'bg-slate-100 text-slate-600 ring-slate-200/80',
  },
}

function targetForGroup(group: NavGroup): string {
  if (group.to) return group.to
  if (group.children?.length) return group.children[0].to
  return '/'
}

export function DashboardPage() {
  const { user } = useAuth()
  const menuGroups = visibleNavGroups(user).filter(
    (g) => g.to !== '/' && g.id !== 'dashboard' && g.id !== 'home',
  )

  return (
    <div className="flex min-h-[calc(100svh-9rem)] min-w-0 items-center justify-center py-4 sm:py-6">
      <section aria-label="Asosiy bo'limlar" className="mx-auto w-full max-w-6xl">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">

          {menuGroups.map((group) => {
            const meta = GROUP_META[group.id] ?? {
              subtitle:
                group.children?.map((c) => c.label).join(' · ') ?? '',
              tone: 'bg-slate-100 text-slate-600 ring-slate-200/80',
            }
            const to = targetForGroup(group)
            const childCount = group.children?.length ?? 0

            return (
              <Link
                key={group.id}
                to={to}
                className="group relative flex flex-col justify-between rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-[0_1px_2px_rgba(1,43,96,0.04),0_4px_12px_rgba(1,43,96,0.03)] transition-all duration-200 active:scale-[0.98] hover:-translate-y-0.5 hover:border-[var(--color-accent)]/50 hover:shadow-[0_10px_24px_rgba(1,43,96,0.08)] sm:p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div
                    className={`flex size-11 items-center justify-center rounded-2xl ring-1 ring-inset transition-transform duration-200 group-hover:scale-105 sm:size-12 ${meta.tone}`}
                  >
                    <NavIcon name={group.icon} size={22} />
                  </div>
                  {childCount > 0 ? (
                    <span className="rounded-full bg-[var(--color-surface-muted)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--color-muted)] ring-1 ring-inset ring-[var(--color-border)]">
                      {childCount}
                      <span className="hidden sm:inline"> bo&apos;lim</span>
                    </span>
                  ) : null}
                </div>

                <div className="mt-4 sm:mt-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-base font-bold tracking-tight text-[var(--color-primary)] transition-colors group-hover:text-[var(--color-accent)] sm:text-lg">
                      {group.label}
                    </h2>
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="shrink-0 text-[var(--color-muted)]/50 transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-[var(--color-accent)]"
                      aria-hidden
                    >
                      <path d="M5 12h14" />
                      <path d="m12 5 7 7-7 7" />
                    </svg>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--color-muted)] sm:text-[13px]">
                    {meta.subtitle}
                  </p>
                </div>
              </Link>
            )
          })}
        </div>
      </section>
    </div>
  )
}
