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

export function AppShell() {
  const { user } = useAuth()
  const location = useLocation()
  const groups = visibleNavGroups(user)
  const activeGroup = findActiveGroupWithTabs(groups, location.pathname)
  const visibleChildren = activeGroup?.children?.filter(
    (c) => !user || c.roles.includes(user.role),
  )

  return (
    <div className="flex min-h-svh flex-col bg-[var(--color-bg)] text-[var(--color-ink)]">
      <Navbar />
      <OfflineBadge />

      {visibleChildren && visibleChildren.length > 0 ? (
        <nav
          aria-label={activeGroup?.label}
          className="border-b border-[var(--color-border)] bg-[var(--color-surface)]/95 backdrop-blur"
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-1.5 px-3 py-2.5 sm:gap-2 sm:px-6">
            {visibleChildren.map((child) => (
              <NavLink
                key={child.to}
                to={child.to}
                end={child.end}
                className={({ isActive }) =>
                  `rounded-xl border px-3 py-1.5 text-xs font-semibold transition active:scale-95 sm:px-3.5 sm:py-2 sm:text-sm ${
                    isActive
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
                      : 'border-[var(--color-border)] bg-white text-[var(--color-ink)] hover:border-[var(--color-primary)]/40 hover:bg-stone-50'
                  }`
                }
              >
                {child.label}
              </NavLink>
            ))}
          </div>
        </nav>
      ) : null}

      <main className="flex-1 overflow-x-hidden px-3 py-4 sm:p-6">
        <div className="mx-auto max-w-7xl">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
