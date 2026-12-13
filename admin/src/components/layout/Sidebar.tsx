import { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { visibleNavGroups, type NavGroup } from '../../utils/roles'
import { BrandLogo } from '../BrandLogo'
import { NavIcon } from '../icons'

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
      aria-hidden
    >
      <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function groupIsActive(group: NavGroup, pathname: string): boolean {
  if (group.to) {
    if (group.end) return pathname === group.to
    return pathname === group.to || pathname.startsWith(group.to + '/')
  }
  return (group.children ?? []).some(
    (c) => pathname === c.to || pathname.startsWith(c.to + '/'),
  )
}

export function Sidebar({
  collapsed,
  mobileOpen,
  onCloseMobile,
}: {
  collapsed: boolean
  mobileOpen: boolean
  onCloseMobile: () => void
}) {
  const { user } = useAuth()
  const location = useLocation()
  const groups = visibleNavGroups(user)
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({})

  useEffect(() => {
    setOpenIds((prev) => {
      const next = { ...prev }
      for (const g of visibleNavGroups(user)) {
        if (groupIsActive(g, location.pathname) && g.children?.length) {
          next[g.id] = true
        }
      }
      return next
    })
  }, [location.pathname, user])

  function toggle(id: string) {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const nav = (opts: { compact: boolean; onNavigate?: () => void }) => (
    <div className="flex h-full flex-col bg-[var(--color-primary)] text-white">
      <div
        className={`border-b border-white/10 ${
          opts.compact ? 'px-2 py-4' : 'px-4 py-5'
        }`}
      >
        {opts.compact ? (
          <BrandLogo variant="mark" className="h-9" />
        ) : (
          <div className="space-y-2">
            <BrandLogo className="max-w-[168px]" />
            <p className="text-xs font-medium tracking-wide text-[var(--silver)]">
              Boshqaruv paneli
            </p>
          </div>
        )}
      </div>

      <nav
        className={`flex-1 space-y-1 overflow-y-auto ${
          opts.compact ? 'p-2' : 'p-3'
        }`}
      >
        {groups.map((group) => {
          const hasChildren = (group.children?.length ?? 0) > 0
          const active = groupIsActive(group, location.pathname)
          const expanded = Boolean(openIds[group.id]) || active

          if (!hasChildren && group.to) {
            return (
              <NavLink
                key={group.id}
                to={group.to}
                end={group.end}
                onClick={opts.onNavigate}
                title={opts.compact ? group.label : undefined}
                className={({ isActive }) =>
                  `font-menu flex items-center rounded-lg text-sm transition ${
                    opts.compact
                      ? 'justify-center px-2 py-2.5'
                      : 'gap-3 px-3 py-2.5'
                  } ${
                    isActive
                      ? 'bg-[var(--color-accent)] text-white shadow-sm shadow-black/20'
                      : 'text-white/75 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <NavIcon
                      name={group.icon}
                      size={18}
                      className={
                        isActive ? 'text-white' : 'text-[var(--silver)]'
                      }
                    />
                    {!opts.compact && (
                      <span className="truncate">{group.label}</span>
                    )}
                  </>
                )}
              </NavLink>
            )
          }

          if (opts.compact) {
            const first = group.children?.[0]
            if (!first) return null
            return (
              <NavLink
                key={group.id}
                to={first.to}
                onClick={opts.onNavigate}
                title={group.label}
                className={() =>
                  `font-menu flex items-center justify-center rounded-lg px-2 py-2.5 text-sm transition ${
                    active
                      ? 'bg-[var(--color-accent)] text-white'
                      : 'text-white/75 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                <NavIcon
                  name={group.icon}
                  size={18}
                  className={active ? 'text-white' : 'text-[var(--silver)]'}
                />
              </NavLink>
            )
          }

          return (
            <div key={group.id} className="space-y-0.5">
              <button
                type="button"
                onClick={() => toggle(group.id)}
                className={`font-menu flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition ${
                  active
                    ? 'bg-white/10 text-white'
                    : 'text-white/75 hover:bg-white/10 hover:text-white'
                }`}
                aria-expanded={expanded}
              >
                <NavIcon
                  name={group.icon}
                  size={18}
                  className={active ? 'text-white' : 'text-[var(--silver)]'}
                />
                <span className="min-w-0 flex-1 truncate">{group.label}</span>
                <Chevron open={expanded} />
              </button>
              {expanded && (
                <div className="ml-3 space-y-0.5 border-l border-white/15 pl-2">
                  {group.children!.map((child) => (
                    <NavLink
                      key={child.to}
                      to={child.to}
                      end={child.end}
                      onClick={opts.onNavigate}
                      className={({ isActive }) =>
                        `font-menu block rounded-md px-3 py-2 text-sm transition ${
                          isActive
                            ? 'bg-[var(--color-accent)] text-white shadow-sm shadow-black/20'
                            : 'text-white/70 hover:bg-white/10 hover:text-white'
                        }`
                      }
                    >
                      {child.label}
                    </NavLink>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </nav>
    </div>
  )

  return (
    <>
      <aside
        className={`sticky top-0 hidden h-svh shrink-0 border-r border-[var(--color-border)] transition-[width] duration-200 ease-out lg:block ${
          collapsed ? 'w-[4.5rem]' : 'w-64'
        }`}
      >
        {nav({ compact: collapsed })}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Menyuni yopish"
            className="absolute inset-0 bg-[var(--color-primary)]/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <aside className="relative h-full w-72 max-w-[85vw] border-r border-[var(--color-border)] shadow-xl">
            {nav({ compact: false, onNavigate: onCloseMobile })}
          </aside>
        </div>
      )}
    </>
  )
}
