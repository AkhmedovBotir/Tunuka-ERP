import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { visibleNavGroups, type NavGroup } from '../../utils/roles'
import { OfflineBadge } from '../OfflineBadge'
import { Navbar } from './Navbar'

function findActiveGroupWithTabs(
  groups: NavGroup[],
  pathname: string,
): NavGroup | null {
  for (const g of groups) {
    if (!g.children?.length) continue
    const match = g.children.some(
      (c) => pathname === c.to || pathname.startsWith(c.to + '/'),
    )
    if (match) return g
  }
  return null
}

const MOBILE_SHORT_LABELS: Record<string, string> = {
  '/orders/clients': 'Mijozlar',
  '/orders/list': 'Buyurtma',
  '/orders/external': 'Brigada',
  '/orders/debts': 'Qarzlar',
  '/categories': 'Kategoriya',
  '/products': 'Mahsulot',
  '/styles': 'Fasonlar',
  '/warehouse/stats': 'Statistika',
  '/warehouse/stock-in': 'Kirim',
  '/warehouse/suppliers': "Ta'minot",
  '/warehouse/sell': 'Sotuv',
  '/warehouse/nasiya': 'Nasiya',
  '/warehouse/offline': 'Oflayn',
  '/finance/stats': 'Statistika',
  '/finance/orders-sales': 'Buyurtma',
  '/finance/cashflow': 'Kassa',
  '/finance/settings': 'Sozlama',
  '/brigades': 'Brigadalar',
  '/staff': 'Xodimlar',
  '/leads/site': 'Saytdan',
  '/leads/target': 'Targetdan',
  '/settings/general': 'Umumiy',
  '/settings/landing': 'Landing',
  '/settings/system': 'Printer',
}

function TabIcon({ to }: { to: string }) {
  const props = {
    width: 19,
    height: 19,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  }

  switch (to) {
    case '/orders/clients':
      return (
        <svg {...props}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      )
    case '/orders/list':
    case '/finance/orders-sales':
      return (
        <svg {...props}>
          <rect x="8" y="2" width="8" height="4" rx="1" />
          <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
          <path d="M9 12h6" />
          <path d="M9 16h4" />
        </svg>
      )
    case '/orders/external':
      return (
        <svg {...props}>
          <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
        </svg>
      )
    case '/orders/debts':
    case '/warehouse/nasiya':
      return (
        <svg {...props}>
          <rect x="2" y="5" width="20" height="14" rx="2" />
          <path d="M2 10h20" />
          <path d="M6 15h4" />
        </svg>
      )
    case '/warehouse/stats':
    case '/finance/stats':
      return (
        <svg {...props}>
          <path d="M3 3v18h18" />
          <path d="M18 17V9" />
          <path d="M13 17V5" />
          <path d="M8 17v-3" />
        </svg>
      )
    case '/warehouse/stock-in':
      return (
        <svg {...props}>
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
          <path d="M12 12v9" />
          <path d="m3.3 7 8.7 5 8.7-5" />
        </svg>
      )
    case '/warehouse/suppliers':
      return (
        <svg {...props}>
          <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
          <path d="M15 18H9" />
          <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14" />
          <circle cx="17" cy="18" r="2" />
          <circle cx="7" cy="18" r="2" />
        </svg>
      )
    case '/warehouse/sell':
      return (
        <svg {...props}>
          <circle cx="8" cy="21" r="1" />
          <circle cx="19" cy="21" r="1" />
          <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
        </svg>
      )
    case '/finance/cashflow':
      return (
        <svg {...props}>
          <path d="M12 2v20" />
          <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
        </svg>
      )
    case '/finance/settings':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      )
    case '/categories':
      return (
        <svg {...props}>
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      )
    case '/products':
      return (
        <svg {...props}>
          <path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
          <circle cx="7" cy="7" r="1.5" />
        </svg>
      )
    case '/styles':
      return (
        <svg {...props}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <path d="m21 15-5-5L5 21" />
        </svg>
      )
    default:
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="8" />
        </svg>
      )
  }
}

export function AppShell() {
  const { user } = useAuth()
  const location = useLocation()
  const groups = visibleNavGroups(user)
  const activeGroup = findActiveGroupWithTabs(groups, location.pathname)
  const visibleChildren = activeGroup?.children?.filter(
    (c) => !user || c.roles.includes(user.role),
  )
  const hasTabs = Boolean(visibleChildren && visibleChildren.length > 0)

  return (
    <div className="flex min-h-svh flex-col bg-[var(--color-bg)] text-[var(--color-ink)]">
      <Navbar />
      <OfflineBadge />

      {/* Desktop top sub-navigation */}
      {hasTabs ? (
        <nav
          aria-label={activeGroup?.label}
          className="sticky top-[calc(4rem+env(safe-area-inset-top))] z-20 hidden border-b border-[var(--color-border)] bg-[var(--color-surface)]/92 backdrop-blur-md md:block"
        >
          <div className="no-scrollbar mx-auto flex max-w-7xl items-center gap-1.5 overflow-x-auto px-6 py-2">
            {visibleChildren!.map((child) => (
              <NavLink
                key={child.to}
                to={child.to}
                end={child.end}
                className={({ isActive }) =>
                  `shrink-0 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-semibold transition active:scale-[0.98] ${
                    isActive
                      ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)] ring-1 ring-inset ring-[var(--color-accent)]/30'
                      : 'text-[var(--color-muted)] hover:bg-[var(--color-primary-soft)] hover:text-[var(--color-primary)]'
                  }`
                }
              >
                {child.label}
              </NavLink>
            ))}
          </div>
        </nav>
      ) : null}

      <main
        className={`flex-1 overflow-x-hidden px-3 py-4 sm:px-6 sm:py-6 ${
          hasTabs
            ? 'pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:pb-6'
            : 'pb-[max(1.5rem,env(safe-area-inset-bottom))]'
        }`}
      >
        <div className="mx-auto w-full max-w-7xl min-w-0">
          <Outlet />
        </div>
      </main>

      {/* Mobile fixed bottom navigation with icons (no scroll) */}
      {hasTabs ? (
        <nav
          aria-label={activeGroup?.label}
          className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--color-border)] bg-[var(--color-surface)]/96 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_18px_rgba(1,43,96,0.06)] backdrop-blur-md md:hidden"
        >
          <div
            className="mx-auto grid max-w-lg items-stretch"
            style={{
              gridTemplateColumns: `repeat(${visibleChildren!.length}, minmax(0, 1fr))`,
            }}
          >
            {visibleChildren!.map((child) => (
              <NavLink
                key={child.to}
                to={child.to}
                end={child.end}
                className={({ isActive }) =>
                  `relative flex flex-col items-center justify-center gap-0.5 px-1 py-2 text-[10px] font-semibold leading-tight transition active:scale-95 ${
                    isActive
                      ? 'text-[var(--color-accent)]'
                      : 'text-[var(--color-muted)] hover:text-[var(--color-primary)]'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive ? (
                      <span
                        aria-hidden
                        className="absolute top-0 h-[2.5px] w-8 rounded-full bg-[var(--color-accent)]"
                      />
                    ) : null}
                    <span
                      className={`flex h-7 w-10 items-center justify-center rounded-xl transition ${
                        isActive ? 'bg-[var(--color-accent-soft)]' : ''
                      }`}
                    >
                      <TabIcon to={child.to} />
                    </span>
                    <span className="max-w-full truncate">
                      {MOBILE_SHORT_LABELS[child.to] ?? child.label}
                    </span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </nav>
      ) : null}
    </div>
  )
}
