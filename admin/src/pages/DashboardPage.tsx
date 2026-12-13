import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { NavIcon } from '../components/icons'
import { visibleNavGroups, type NavGroup } from '../utils/roles'

const GROUP_META: Record<string, { subtitle: string; tone: string }> = {
  orders: {
    subtitle: "Mijozlar, buyurtmalar, tashqi brigada va qarzlar",
    tone: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  warehouse: {
    subtitle: 'Statistika, kirim, chiqim, sotuv POS va nasiya',
    tone: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  catalog: {
    subtitle: 'Kategoriyalar, mahsulotlar va fasonlar',
    tone: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  brigades: {
    subtitle: 'Ustalar guruhlari va ishlar',
    tone: 'bg-teal-50 text-teal-700 border-teal-200',
  },
  finance: {
    subtitle: 'Balans, buyurtma foydasi va kirim-chiqim',
    tone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  stats: {
    subtitle: "To'laqonli tahlil, filterlar va Excel eksport",
    tone: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  staff: {
    subtitle: 'Omborchi va xodimlar hisoblari',
    tone: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  settings: {
    subtitle: 'Kompaniya, nakladnoy, tunika narxi',
    tone: 'bg-stone-100 text-stone-700 border-stone-300',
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
    <div className="flex min-h-[calc(100svh-10rem)] items-center justify-center py-2 sm:py-4">
      <section aria-label="Asosiy bo'limlar" className="w-full">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
          {menuGroups.map((group) => {
            const meta = GROUP_META[group.id] ?? {
              subtitle:
                group.children?.map((c) => c.label).join(' · ') ?? '',
              tone: 'bg-stone-100 text-stone-700 border-stone-200',
            }
            const to = targetForGroup(group)
            const childCount = group.children?.length ?? 0

            return (
              <Link
                key={group.id}
                to={to}
                className="group flex flex-col justify-between rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3.5 shadow-xs transition active:scale-[0.98] hover:-translate-y-0.5 hover:border-[var(--color-accent)] hover:shadow-md sm:border-2 sm:p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div
                    className={`flex size-11 items-center justify-center rounded-2xl border sm:size-13 ${meta.tone}`}
                  >
                    <NavIcon name={group.icon} size={22} />
                  </div>
                  {childCount > 0 ? (
                    <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-[var(--color-muted)] sm:px-2.5 sm:py-1 sm:text-xs">
                      {childCount}
                      <span className="hidden sm:inline"> bo&apos;lim</span>
                    </span>
                  ) : null}
                </div>

                <div className="mt-3 sm:mt-4">
                  <h2 className="font-display text-base font-bold text-[var(--color-ink)] group-hover:text-[var(--color-accent)] sm:text-xl">
                    {group.label}
                  </h2>
                  <p className="mt-0.5 line-clamp-2 text-xs text-[var(--color-muted)] sm:mt-1 sm:text-sm">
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
