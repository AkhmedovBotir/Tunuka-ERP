import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  fetchReceiptSettingsSilent,
  fetchSystemPrintersSilent,
} from '../../api/settings'
import { useAuth } from '../../auth/AuthContext'
import { usePwaInstall } from '../../hooks/usePwaInstall'
import { useOfflineQueue } from '../../offline/useOffline'
import { pageTitleForPath, ROLE_LABELS } from '../../utils/roles'
import { IconLogout } from '../icons'
import { PwaInstallModal } from '../PwaInstallModal'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'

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

function IconArrowLeft({ size = 16 }: { size?: number }) {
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
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </svg>
  )
}

function IconPrinter({ size = 15 }: { size?: number }) {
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
      <path d="M6 9V2h12v7" />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <rect width="12" height="8" x="6" y="14" />
    </svg>
  )
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'U'
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase()
  return (parts[0][0] + parts[1][0]).toUpperCase()
}

export function Navbar() {
  const { user, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const { online, count, syncing, sync } = useOfflineQueue()
  const { isInstalled, isIos, canPromptNative, installing, triggerInstall } =
    usePwaInstall()
  const [installOpen, setInstallOpen] = useState(false)
  const [statusModal, setStatusModal] = useState<'printer' | 'online' | null>(
    null,
  )

  const receiptSettingsQ = useQuery({
    queryKey: ['receipt-settings'],
    queryFn: fetchReceiptSettingsSilent,
    enabled: Boolean(user) && online,
    staleTime: 60_000,
    retry: false,
  })

  const printersQ = useQuery({
    queryKey: ['system-printers'],
    queryFn: fetchSystemPrintersSilent,
    enabled: Boolean(user) && online,
    refetchInterval: 30_000,
    retry: false,
  })

  const configuredPrinter = receiptSettingsQ.data?.printer_name?.trim() || ''
  const matchedPrinter = configuredPrinter
    ? printersQ.data?.find(
        (p) => p.name.toLowerCase() === configuredPrinter.toLowerCase(),
      )
    : undefined
  const printerStatusLower = (matchedPrinter?.status ?? '').toLowerCase()
  const printerConnected = Boolean(
    online &&
      matchedPrinter &&
      !printerStatusLower.includes('offline') &&
      !printerStatusLower.includes('error'),
  )
  const printerTooltip = !online
    ? 'Oflayn — printer holati noma’lum'
    : !configuredPrinter
      ? 'Printer tanlanmagan — sozlamalarda tanlang'
      : printerConnected
        ? `Printer ulangan: ${matchedPrinter?.name}`
        : `Printer ulanmagan: ${configuredPrinter}`

  const isHome = location.pathname === '/'
  const title = pageTitleForPath(location.pathname)

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-[var(--color-border)] bg-[var(--color-surface)]/92 pt-[env(safe-area-inset-top)] shadow-[0_1px_2px_rgba(1,43,96,0.04)] backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-3 sm:h-16 sm:gap-3 sm:px-6">
          {isHome ? (
            <Link to="/" className="flex min-w-0 items-center gap-2 sm:gap-2.5">
              <img
                src="/brand/tunika-logo-catalog.jpg"
                alt="Tunika Group"
                className="h-8 w-auto rounded-lg object-contain sm:h-10"
              />
              <div className="min-w-0">
                <span className="block truncate font-display text-base font-bold tracking-tight text-[var(--color-primary)] sm:text-lg">
                  Tunika ERP
                </span>
              </div>
            </Link>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
              <Link
                to="/"
                title="Bosh sahifa"
                aria-label="Bosh sahifa"
                className="inline-flex size-8 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--color-border)] bg-white text-xs font-semibold text-[var(--color-ink)] shadow-[0_1px_2px_rgba(1,43,96,0.04)] transition active:scale-95 hover:border-[var(--color-accent)]/60 hover:bg-[var(--color-accent-soft)] hover:text-[var(--color-accent)] sm:h-9 sm:w-auto sm:px-3.5 sm:text-sm"
              >
                <IconArrowLeft size={15} />
                <span className="hidden sm:inline">Bosh sahifa</span>
              </Link>
              <span
                aria-hidden
                className="hidden h-5 w-px bg-[var(--color-border)] sm:block"
              />
              <p className="min-w-0 truncate font-display text-sm font-bold tracking-tight text-[var(--color-primary)] sm:text-base">
                {title}
              </p>
            </div>
          )}

          <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setStatusModal('printer')}
              title={printerTooltip}
              aria-label={printerTooltip}
              className={`inline-flex h-8 items-center gap-1.5 rounded-xl px-2 text-xs font-semibold ring-1 ring-inset transition active:scale-95 hover:opacity-90 sm:h-9 sm:px-2.5 ${
                printerConnected
                  ? 'bg-emerald-50 text-emerald-700 ring-emerald-200/80'
                  : 'bg-red-50 text-red-700 ring-red-200/80'
              }`}
            >
              <IconPrinter size={15} />
              <span className="relative flex size-2.5 items-center justify-center">
                {printerConnected ? (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                ) : null}
                <span
                  className={`relative inline-flex size-2 rounded-full ${
                    printerConnected ? 'bg-emerald-500' : 'bg-red-500'
                  }`}
                />
              </span>
            </button>

            <button
              type="button"
              onClick={() => setStatusModal('online')}
              title={online ? 'Onlayn — tafsilotlar' : 'Oflayn — tafsilotlar'}
              aria-label={online ? 'Onlayn' : 'Oflayn'}
              className={`inline-flex h-8 items-center gap-1.5 rounded-xl px-2 text-xs font-semibold ring-1 ring-inset transition active:scale-95 hover:opacity-90 sm:h-9 sm:px-2.5 ${
                online
                  ? 'bg-emerald-50 text-emerald-700 ring-emerald-200/80'
                  : 'bg-amber-50 text-amber-800 ring-amber-200/80'
              }`}
            >
              <span className="relative flex size-2.5 items-center justify-center">
                {online ? (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                ) : null}
                <span
                  className={`relative inline-flex size-2 rounded-full ${
                    online ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
              </span>
              {count > 0 ? <span>{count}</span> : null}
            </button>

            {!isInstalled ? (
              <button
                type="button"
                onClick={() => setInstallOpen(true)}
                title="Ilovani o'rnatish"
                aria-label="Ilovani o'rnatish"
                className="inline-flex size-8 items-center justify-center rounded-xl border border-[var(--color-border)] bg-white text-[var(--color-primary)] shadow-[0_1px_2px_rgba(1,43,96,0.04)] transition active:scale-95 hover:border-[var(--color-accent)]/60 hover:bg-[var(--color-accent-soft)] hover:text-[var(--color-accent)] sm:size-9"
              >
                <IconDownloadApp size={16} />
              </button>
            ) : null}

            {user && (
              <div className="hidden items-center gap-2.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-muted)]/70 py-1 pr-3 pl-1.5 md:flex">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[var(--color-primary)] text-xs font-bold text-white">
                  {initialsOf(user.full_name)}
                </span>
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-xs font-semibold text-[var(--color-ink)]">
                    {user.full_name}
                  </p>
                  <p className="truncate text-[11px] text-[var(--color-muted)]">
                    {ROLE_LABELS[user.role]}
                  </p>
                </div>
              </div>
            )}

            <Button
              variant="secondary"
              size="sm"
              onClick={logout}
              title="Chiqish"
              aria-label="Chiqish"
              className="!h-8 !w-8 !px-0 sm:!h-9 sm:!w-auto sm:!px-3"
            >
              <IconLogout size={15} />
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

      <Modal
        open={statusModal === 'printer'}
        onClose={() => setStatusModal(null)}
        title="Printer holati"
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              loading={printersQ.isFetching || receiptSettingsQ.isFetching}
              onClick={() => {
                void receiptSettingsQ.refetch()
                void printersQ.refetch()
              }}
            >
              Qayta tekshirish
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setStatusModal(null)
                navigate('/settings')
              }}
            >
              Sozlamalar
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-muted)] px-3.5 py-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                Tanlangan printer
              </p>
              <p className="mt-0.5 truncate text-sm font-semibold text-[var(--color-ink)]">
                {configuredPrinter || 'Tanlanmagan'}
              </p>
              {matchedPrinter?.port ? (
                <p className="text-xs text-[var(--color-muted)]">
                  Port: {matchedPrinter.port}
                </p>
              ) : null}
            </div>
            <Badge tone={printerConnected ? 'success' : 'danger'}>
              {printerConnected ? 'Ulangan' : 'Ulanmagan'}
            </Badge>
          </div>

          <div className="space-y-2 text-sm leading-relaxed text-[var(--color-muted)]">
            {printerConnected ? (
              <p>
                Printer tizimga muvaffaqiyatli ulangan va chek chop etishga
                tayyor. Sotuv yoki buyurtma cheklari to‘g‘ridan-to‘g‘ri shu
                printerga yuboriladi.
              </p>
            ) : !configuredPrinter ? (
              <p>
                Hali chek printeri tanlanmagan.{' '}
                <span className="font-medium text-[var(--color-ink)]">
                  Sozlamalar
                </span>{' '}
                bo‘limidan printer nomini tanlab saqlang.
              </p>
            ) : (
              <p>
                Tanlangan printer hozircha topilmadi yoki o‘chirilgan. USB
                kabeli ulanganini, printer yoqilganini va Windows drayveri
                o‘rnatilganini tekshiring.
              </p>
            )}
            <p className="text-xs">
              Holat har 30 soniyada avtomatik yangilanib turadi.
            </p>
          </div>
        </div>
      </Modal>

      <Modal
        open={statusModal === 'online'}
        onClose={() => setStatusModal(null)}
        title="Aloqa va sinxronizatsiya"
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setStatusModal(null)}
            >
              Yopish
            </Button>
            {count > 0 && online ? (
              <Button
                size="sm"
                loading={syncing}
                onClick={() => void sync()}
              >
                Hozir sinxronlash
              </Button>
            ) : null}
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-muted)] px-3.5 py-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                Tarmoq holati
              </p>
              <p className="mt-0.5 text-sm font-semibold text-[var(--color-ink)]">
                {online ? 'Serverga ulangan' : 'Internet aloqasi yo‘q'}
              </p>
            </div>
            <Badge tone={online ? 'success' : 'warning'}>
              {online ? 'Onlayn' : 'Oflayn'}
            </Badge>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[var(--color-border)] bg-white px-3.5 py-2.5 text-sm">
            <span className="text-[var(--color-muted)]">
              Sinxronlash navbatida
            </span>
            <span className="font-semibold text-[var(--color-ink)]">
              {count} ta yozuv
            </span>
          </div>

          <p className="text-sm leading-relaxed text-[var(--color-muted)]">
            {online
              ? 'Aloqa barqaror. Kiritilgan barcha ma’lumotlar to‘g‘ridan-to‘g‘ri serverga saqlanadi va boshqa qurilmalarda darhol ko‘rinadi.'
              : 'Hozir oflayn rejimdasiz. Kiritilgan amallar qurilmada vaqtincha saqlanadi va internet tiklanishi bilan avtomatik serverga yuboriladi.'}
          </p>
        </div>
      </Modal>
    </>
  )
}
