import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { usePwaInstall } from '../../hooks/usePwaInstall'
import { useOfflineQueue } from '../../offline/useOffline'
import { pageTitleForPath, ROLE_LABELS } from '../../utils/roles'
import { IconLogout } from '../icons'
import { PwaInstallModal } from '../PwaInstallModal'
import { Button } from '../ui/Button'

function IconDownloadApp({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 20h14" />
    </svg>
  )
}

export function Navbar() {
  const { user, logout } = useAuth()
  const location = useLocation()
  const { online, count } = useOfflineQueue()
  const { isInstalled, isIos, canPromptNative, installing, triggerInstall } =
    usePwaInstall()
  const [installOpen, setInstallOpen] = useState(false)

  const isHome = location.pathname === '/'
  const title = pageTitleForPath(location.pathname)

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-[var(--color-border)] bg-[var(--color-surface)]/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-2.5 px-3 sm:h-16 sm:gap-3 sm:px-6">
          {isHome ? (
            <Link to="/" className="flex min-w-0 items-center gap-2.5">
              <img
                src="/brand/tunika-logo-catalog.jpg"
                alt="Tunika Group"
                className="h-9 w-auto rounded-lg object-contain sm:h-10"
              />
              <span className="truncate font-display text-base font-bold tracking-tight text-[var(--color-primary)] sm:text-lg">
                Tunika ERP
              </span>
            </Link>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
              <Link
                to="/"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs font-semibold text-[var(--color-ink)] shadow-xs transition active:scale-95 hover:border-[var(--color-accent)] hover:bg-[var(--color-primary-soft)] hover:text-[var(--color-accent)] sm:px-3.5 sm:py-2 sm:text-sm"
              >
                <span aria-hidden>←</span>
                <span className="hidden sm:inline">Bosh sahifa</span>
                <span className="sm:hidden">Orqaga</span>
              </Link>
              <p className="truncate font-display text-sm font-bold tracking-tight text-[var(--color-primary)] sm:text-lg">
                {title}
              </p>
            </div>
          )}

          <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-medium sm:px-2.5 sm:text-xs ${
                online
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-amber-50 text-amber-800'
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${
                  online ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              <span className="hidden sm:inline">
                {online ? 'Onlayn' : 'Oflayn'}
              </span>
              {count > 0 ? ` · ${count}` : ''}
            </span>

            {!isInstalled ? (
              <button
                type="button"
                onClick={() => setInstallOpen(true)}
                title="Ilovani o'rnatish"
                aria-label="Ilovani o'rnatish"
                className="inline-flex size-9 items-center justify-center rounded-xl border border-[var(--color-border)] bg-white text-[var(--color-primary)] shadow-xs transition active:scale-95 hover:border-[var(--color-accent)] hover:bg-[var(--color-primary-soft)] hover:text-[var(--color-accent)]"
              >
                <IconDownloadApp size={18} />
              </button>
            ) : null}

            {user && (
              <div className="hidden min-w-0 text-right md:block">
                <p className="truncate text-sm font-semibold text-[var(--color-ink)]">
                  {user.full_name}
                </p>
                <p className="truncate text-xs text-[var(--color-muted)]">
                  {ROLE_LABELS[user.role]}
                </p>
              </div>
            )}

            <Button variant="secondary" size="sm" onClick={logout}>
              <IconLogout size={16} />
              <span className="hidden sm:inline">Chiqish</span>
            </Button>
          </div>
        </div>
      </header>

      <PwaInstallModal
        open={installOpen}
        onClose={() => setInstallOpen(false)}
        canPromptNative={canPromptNative}
        isIos={isIos}
        installing={installing}
        onInstall={triggerInstall}
      />
    </>
  )
}
