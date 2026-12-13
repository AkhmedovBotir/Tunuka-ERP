import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import {
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { fetchPublicStyle, fetchPublicStyles } from '../api/styles'
import { extractErrorMessage } from '../api/client'
import { BrandLogo } from '../components/BrandLogo'
import { IconSearch, IconX } from '../components/icons'
import { Spinner } from '../components/ui/Spinner'
import { styleImageList, type Style } from '../types'

const CARD_INTERVAL_MS = 3200
const DETAIL_INTERVAL_MS = 4000
const LIGHTBOX_INTERVAL_MS = 4500

export function StylesCatalogPage() {
  const [q, setQ] = useState('')
  const { data, isLoading, error } = useQuery({
    queryKey: ['styles', 'public'],
    queryFn: fetchPublicStyles,
  })

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    const list = data ?? []
    if (!term) return list
    return list.filter(
      (s) =>
        s.name.toLowerCase().includes(term) ||
        (s.notes ?? '').toLowerCase().includes(term),
    )
  }, [data, q])

  return (
    <CatalogShell>
      <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 sm:pt-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--color-accent)]">
              Tunika Group
            </p>
            <h1 className="font-display mt-1 text-2xl font-bold text-[var(--color-ink)] sm:text-3xl">
              Fasonlar
            </h1>
            <p className="mt-1 text-sm text-[var(--color-muted)]">
              {filtered.length} ta fason
              {q.trim() ? ' · qidiruv' : ''}
            </p>
          </div>
          <div className="relative w-full sm:max-w-xs">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-[var(--color-muted)]">
              <IconSearch size={15} />
            </span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Qidirish..."
              className="w-full rounded-xl border border-[var(--color-border)] bg-white py-2.5 pl-9 pr-3 text-sm text-[var(--color-ink)] outline-none transition placeholder:text-[var(--color-muted)] focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-soft)]"
            />
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {isLoading ? (
          <Spinner label="Fasonlar yuklanmoqda..." />
        ) : error ? (
          <p className="text-[var(--color-danger)]">
            {extractErrorMessage(error)}
          </p>
        ) : filtered.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--color-border)] bg-white px-4 py-14 text-center text-sm text-[var(--color-muted)]">
            {q.trim() ? 'Hech narsa topilmadi' : 'Hali fason yo‘q'}
          </p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
            {filtered.map((style, i) => (
              <li key={style.id}>
                <MarketCard style={style} index={i} />
              </li>
            ))}
          </ul>
        )}
      </main>
    </CatalogShell>
  )
}

export function StyleDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const styleId = Number(id)
  const { data, isLoading, error } = useQuery({
    queryKey: ['styles', 'public', styleId],
    queryFn: () => fetchPublicStyle(styleId),
    enabled: Number.isFinite(styleId) && styleId > 0,
  })
  const images = data ? styleImageList(data) : []
  const [active, setActive] = useState(0)
  const [paused, setPaused] = useState(false)
  const [lightboxOpen, setLightboxOpen] = useState(false)

  useEffect(() => {
    setActive(0)
    setLightboxOpen(false)
  }, [styleId, data?.id])

  useEffect(() => {
    if (lightboxOpen || paused || images.length < 2) return
    const t = window.setInterval(() => {
      setActive((i) => (i + 1) % images.length)
    }, DETAIL_INTERVAL_MS)
    return () => window.clearInterval(t)
  }, [images.length, paused, lightboxOpen])

  return (
    <CatalogShell>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <button
          type="button"
          onClick={() => navigate('/fasonlar')}
          className="mb-5 text-sm font-medium text-[var(--color-muted)] transition hover:text-[var(--color-accent)]"
        >
          ← Katalog
        </button>

        {isLoading ? (
          <Spinner label="Yuklanmoqda..." />
        ) : error || !data ? (
          <p className="text-[var(--color-danger)]">
            {error ? extractErrorMessage(error) : 'Fason topilmadi'}
          </p>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1fr_0.9fr] lg:gap-10 lg:items-start">
            <div className="space-y-2.5">
              <div
                className="group relative aspect-square w-full overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-primary-soft)]"
                onMouseEnter={() => setPaused(true)}
                onMouseLeave={() => setPaused(false)}
              >
                <button
                  type="button"
                  className="block size-full cursor-zoom-in"
                  onClick={() => setLightboxOpen(true)}
                  aria-label="To'liq ekranda ochish"
                >
                  <ImageCarouselFrame
                    images={images}
                    active={active}
                    alt={data.name}
                    scaleOnHover
                  />
                </button>
                {images.length > 1 && (
                  <CarouselDots
                    count={images.length}
                    active={active}
                    onSelect={setActive}
                    className="absolute bottom-2.5 left-1/2 z-10 -translate-x-1/2"
                    stopPropagation
                  />
                )}
              </div>
              {images.length > 1 ? (
                <ul className="flex gap-1.5 overflow-x-auto">
                  {images.map((url, i) => (
                    <li key={url}>
                      <button
                        type="button"
                        onClick={() => setActive(i)}
                        className={`size-12 shrink-0 overflow-hidden rounded-lg border-2 transition sm:size-14 ${
                          i === active
                            ? 'border-[var(--color-accent)]'
                            : 'border-transparent opacity-75 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={url}
                          alt=""
                          className="size-full object-cover"
                        />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            <div className="rounded-2xl border border-[var(--color-border)] bg-white p-5 sm:p-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--color-accent)]">
                Fason
              </p>
              <h1 className="font-display mt-1.5 text-2xl font-bold text-[var(--color-ink)] sm:text-3xl">
                {data.name}
              </h1>
              {data.notes ? (
                <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-[var(--color-muted)]">
                  {data.notes}
                </p>
              ) : (
                <p className="mt-3 text-sm text-[var(--color-muted)]">
                  Izoh yo‘q
                </p>
              )}
              <p className="mt-6 text-xs text-[var(--color-muted)]">
                {images.length} ta rasm
              </p>
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                disabled={!images.length}
                className="mt-4 w-full rounded-xl bg-[var(--color-accent)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--color-accent-hover)] disabled:opacity-40"
              >
                Rasmlarni ko‘rish
              </button>
            </div>
          </div>
        )}
      </div>

      <FullscreenLightbox
        open={lightboxOpen && images.length > 0}
        images={images}
        index={active}
        title={data?.name ?? ''}
        onIndexChange={setActive}
        onClose={() => setLightboxOpen(false)}
      />
    </CatalogShell>
  )
}

function MarketCard({ style, index }: { style: Style; index: number }) {
  const images = styleImageList(style)
  const [active, setActive] = useState(0)
  const [paused, setPaused] = useState(false)
  const [lightboxOpen, setLightboxOpen] = useState(false)

  useEffect(() => {
    if (lightboxOpen || paused || images.length < 2) return
    const t = window.setInterval(() => {
      setActive((i) => (i + 1) % images.length)
    }, CARD_INTERVAL_MS)
    return () => window.clearInterval(t)
  }, [images.length, paused, lightboxOpen])

  return (
    <motion.article
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.03, 0.24), duration: 0.28 }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="overflow-hidden rounded-xl border border-[var(--color-border)] bg-white shadow-sm transition hover:border-[var(--color-accent)]/50 hover:shadow-md"
    >
      <div className="group relative aspect-square w-full overflow-hidden bg-[var(--color-primary-soft)]">
        <button
          type="button"
          className="block size-full cursor-zoom-in"
          onClick={() => images.length && setLightboxOpen(true)}
          aria-label={`${style.name} — to'liq ekran`}
        >
          <ImageCarouselFrame
            images={images}
            active={active}
            alt={style.name}
            scaleOnHover
          />
        </button>
        {images.length > 1 && (
          <CarouselDots
            count={images.length}
            active={active}
            onSelect={setActive}
            className="absolute bottom-2 left-1/2 z-10 -translate-x-1/2 scale-90"
            stopPropagation
          />
        )}
      </div>

      <Link
        to={`/fasonlar/${style.id}`}
        className="block space-y-0.5 px-2.5 py-2.5 sm:px-3 sm:py-3"
      >
        <h2 className="font-display line-clamp-1 text-sm font-semibold text-[var(--color-ink)] sm:text-[15px]">
          {style.name}
        </h2>
        {style.notes ? (
          <p className="line-clamp-1 text-[11px] text-[var(--color-muted)] sm:text-xs">
            {style.notes}
          </p>
        ) : (
          <p className="text-[11px] text-[var(--color-accent)] sm:text-xs">
            Batafsil
          </p>
        )}
      </Link>

      <FullscreenLightbox
        open={lightboxOpen && images.length > 0}
        images={images}
        index={active}
        title={style.name}
        onIndexChange={setActive}
        onClose={() => setLightboxOpen(false)}
      />
    </motion.article>
  )
}

function FullscreenLightbox({
  open,
  images,
  index,
  title,
  onIndexChange,
  onClose,
}: {
  open: boolean
  images: string[]
  index: number
  title: string
  onIndexChange: (index: number) => void
  onClose: () => void
}) {
  const [paused, setPaused] = useState(false)
  const safeIndex = images.length
    ? ((index % images.length) + images.length) % images.length
    : 0

  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight' && images.length > 1) {
        onIndexChange((safeIndex + 1) % images.length)
      }
      if (e.key === 'ArrowLeft' && images.length > 1) {
        onIndexChange((safeIndex - 1 + images.length) % images.length)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, images.length, safeIndex, onClose, onIndexChange])

  useEffect(() => {
    if (!open || paused || images.length < 2) return
    const t = window.setInterval(() => {
      onIndexChange((safeIndex + 1) % images.length)
    }, LIGHTBOX_INTERVAL_MS)
    return () => window.clearInterval(t)
  }, [open, paused, images.length, safeIndex, onIndexChange])

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[100] flex flex-col bg-[#012b60]/95"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="dialog"
          aria-modal="true"
          aria-label={title || 'Rasmlar'}
        >
          <div className="flex items-center justify-between gap-3 px-4 py-3 text-white sm:px-6">
            <div className="min-w-0">
              <p className="truncate font-display text-base font-semibold">
                {title}
              </p>
              <p className="text-xs text-white/60">
                {safeIndex + 1} / {images.length}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-[var(--color-accent)]"
              aria-label="Yopish"
            >
              <IconX size={16} />
            </button>
          </div>

          <div
            className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-4 sm:px-10"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onClick={onClose}
          >
            {images.length > 1 && (
              <button
                type="button"
                aria-label="Oldingi"
                className="absolute left-2 z-10 flex size-10 items-center justify-center rounded-full bg-white/15 text-xl text-white transition hover:bg-[var(--color-accent)] sm:left-4"
                onClick={(e) => {
                  e.stopPropagation()
                  onIndexChange(
                    (safeIndex - 1 + images.length) % images.length,
                  )
                }}
              >
                ‹
              </button>
            )}

            <AnimatePresence mode="wait">
              <motion.img
                key={images[safeIndex]}
                src={images[safeIndex]}
                alt={title}
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.28 }}
                className="max-h-[min(82svh,880px)] max-w-full object-contain"
                onClick={(e) => e.stopPropagation()}
                draggable={false}
              />
            </AnimatePresence>

            {images.length > 1 && (
              <button
                type="button"
                aria-label="Keyingi"
                className="absolute right-2 z-10 flex size-10 items-center justify-center rounded-full bg-white/15 text-xl text-white transition hover:bg-[var(--color-accent)] sm:right-4"
                onClick={(e) => {
                  e.stopPropagation()
                  onIndexChange((safeIndex + 1) % images.length)
                }}
              >
                ›
              </button>
            )}
          </div>

          {images.length > 1 && (
            <div
              className="flex justify-center gap-1.5 overflow-x-auto px-4 pb-4"
              onClick={(e) => e.stopPropagation()}
            >
              {images.map((url, i) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => onIndexChange(i)}
                  className={`size-12 shrink-0 overflow-hidden rounded-md border-2 transition ${
                    i === safeIndex
                      ? 'border-[var(--color-accent)]'
                      : 'border-transparent opacity-55 hover:opacity-100'
                  }`}
                >
                  <img
                    src={url}
                    alt=""
                    className="size-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

function ImageCarouselFrame({
  images,
  active,
  alt,
  scaleOnHover = false,
}: {
  images: string[]
  active: number
  alt: string
  scaleOnHover?: boolean
}) {
  if (!images.length) {
    return (
      <div className="flex size-full items-center justify-center text-xs text-[var(--color-muted)]">
        Rasm yo‘q
      </div>
    )
  }

  return (
    <AnimatePresence mode="wait">
      <motion.img
        key={images[active]}
        src={images[active]}
        alt={alt}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.3 }}
        className={`absolute inset-0 size-full object-cover ${
          scaleOnHover
            ? 'transition duration-400 group-hover:scale-[1.04]'
            : ''
        }`}
      />
    </AnimatePresence>
  )
}

function CarouselDots({
  count,
  active,
  onSelect,
  className = '',
  stopPropagation = false,
}: {
  count: number
  active: number
  onSelect: (index: number) => void
  className?: string
  stopPropagation?: boolean
}) {
  return (
    <div
      className={`flex items-center gap-1 rounded-full bg-[#012b60]/55 px-1.5 py-1 backdrop-blur-sm ${className}`}
      role="tablist"
      aria-label="Rasmlar"
    >
      {Array.from({ length: count }, (_, i) => (
        <button
          key={i}
          type="button"
          role="tab"
          aria-selected={i === active}
          aria-label={`Rasm ${i + 1}`}
          className={`h-1 rounded-full transition-all ${
            i === active
              ? 'w-3 bg-[var(--color-accent)]'
              : 'w-1 bg-white/55 hover:bg-white/85'
          }`}
          onClick={(e) => {
            if (stopPropagation) {
              e.preventDefault()
              e.stopPropagation()
            }
            onSelect(i)
          }}
        />
      ))}
    </div>
  )
}

function CatalogShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-svh bg-[var(--color-bg)]">
      <header className="sticky top-0 z-40 border-b border-[var(--color-border)] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <Link to="/fasonlar" className="flex items-center gap-2">
            <BrandLogo variant="catalog" className="max-w-[140px]" />
          </Link>
          <Link
            to="/login"
            className="rounded-lg px-2.5 py-1 text-xs font-semibold text-[var(--color-primary)] transition hover:bg-[var(--color-primary-soft)] hover:text-[var(--color-accent)]"
          >
            Admin
          </Link>
        </div>
      </header>
      {children}
      <footer className="border-t border-[var(--color-border)] py-5 text-center text-[11px] text-[var(--color-muted)]">
        <span className="font-semibold text-[var(--color-ink)]">
          Tunika Group
        </span>
        {' · '}
        Fasonlar marketplace
      </footer>
    </div>
  )
}
