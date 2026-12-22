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
import { fetchPublicStyle, fetchPublicStyles, generateDesign } from '../api/styles'
import { extractErrorMessage } from '../api/client'
import { IconSearch, IconUpload, IconX } from '../components/icons'
import { Spinner } from '../components/ui/Spinner'
import { styleImageList, type Style } from '../types'

const CARD_INTERVAL_MS = 3200
const DETAIL_INTERVAL_MS = 4000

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

  // Calculator states
  const [roomImage, setRoomImage] = useState<string | null>(null)
  const [roomImageBytes, setRoomImageBytes] = useState<string | null>(null)
  const [roomImageMime, setRoomImageMime] = useState('image/jpeg')
  const [width, setWidth] = useState('')
  const [height, setHeight] = useState('')
  const [isCalculating, setIsCalculating] = useState(false)
  const [calcResult, setCalcResult] = useState<{
    image_b64: string | null
    image_mime: string | null
    text_description: string | null
    error: string | null
    area_sqm: number
    total_price: number | null
    price_per_sqm: number | null
  } | null>(null)
  const [aiLightboxOpen, setAiLightboxOpen] = useState(false)

  useEffect(() => {
    setActive(0)
  }, [styleId, data?.id])

  useEffect(() => {
    if (paused || images.length < 2) return
    const t = window.setInterval(() => {
      setActive((i) => (i + 1) % images.length)
    }, DETAIL_INTERVAL_MS)
    return () => window.clearInterval(t)
  }, [images.length, paused])

  // Body scroll lock for AI lightbox
  useEffect(() => {
    if (!aiLightboxOpen) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    // Keyboard support
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setAiLightboxOpen(false)
    }
    window.addEventListener('keydown', onKey)

    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [aiLightboxOpen])

  async function handleRoomImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 15 * 1024 * 1024) {
      alert('Rasm 15 MB dan katta bo\'lmasin')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setRoomImage(reader.result as string)
      // Also get base64 without data URL prefix for API
      const base64 = (reader.result as string).split(',')[1]
      setRoomImageBytes(base64)
      setRoomImageMime(file.type || 'image/jpeg')
    }
    reader.readAsDataURL(file)
  }

  async function handleCalculate() {
    if (!roomImageBytes || !width || !height || !data) {
      alert('Iltimos, uy rasmini, bo\'yini va enini kiriting')
      return
    }
    setIsCalculating(true)
    setCalcResult(null)

    try {
      const w = parseFloat(width) || 0
      const h = parseFloat(height) || 0
      const result = await generateDesign({
        style_id: data.id,
        house_image_b64: roomImageBytes,
        house_mime: roomImageMime,
        width: w,
        height: h,
      })
      setCalcResult(result)
    } catch (err) {
      alert('Xatolik yuz berdi: ' + extractErrorMessage(err))
    } finally {
      setIsCalculating(false)
    }
  }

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
                <div className="size-full">
                  <ImageCarouselFrame
                    images={images}
                    active={active}
                    alt={data.name}
                    scaleOnHover
                  />
                </div>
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
                  Izoh yo'q
                </p>
              )}
              <p className="mt-6 text-xs text-[var(--color-muted)]">
                {images.length} ta rasm
              </p>

              {/* Calculator Section */}
              <div className="mt-6 space-y-4 border-t border-[var(--color-border)] pt-6">
                <p className="text-sm font-semibold text-[var(--color-ink)]">
                  AI dizayn va hisoblash
                </p>

                {/* Step 1: Room Image */}
                <div>
                  <label className="block mb-2 text-xs font-medium text-[var(--color-muted)]">
                    Uy rasmi
                  </label>
                  <div className="relative">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleRoomImageUpload}
                      className="hidden"
                      id="room-image-input"
                    />
                    <label
                      htmlFor="room-image-input"
                      className={`flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[var(--color-border)] bg-[var(--color-bg)] px-4 py-8 text-center transition cursor-pointer hover:border-[var(--color-accent)] ${roomImage ? 'border-[var(--color-accent)]' : ''}`}
                    >
                      {roomImage ? (
                        <div className="space-y-2">
                          <img
                            src={roomImage}
                            alt="Uy rasmi"
                            className="h-20 w-20 rounded-lg object-cover"
                          />
                          <p className="text-xs text-[var(--color-accent)]">Rasm yuklandi</p>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <IconUpload size={20} className="text-[var(--color-muted)]" />
                          <p className="text-xs text-[var(--color-muted)]">Rasm yuklash</p>
                        </div>
                      )}
                    </label>
                  </div>
                </div>

                {/* Step 2: Width and Height Inputs */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block mb-2 text-xs font-medium text-[var(--color-muted)]">
                      Bo'yi (metr)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={width}
                      onChange={(e) => setWidth(e.target.value)}
                      placeholder="0.00"
                      className="w-full rounded-xl border border-[var(--color-border)] bg-white px-3 py-2.5 text-sm text-[var(--color-ink)] outline-none transition placeholder:text-[var(--color-muted)] focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-soft)]"
                    />
                  </div>
                  <div>
                    <label className="block mb-2 text-xs font-medium text-[var(--color-muted)]">
                      Eni (metr)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={height}
                      onChange={(e) => setHeight(e.target.value)}
                      placeholder="0.00"
                      className="w-full rounded-xl border border-[var(--color-border)] bg-white px-3 py-2.5 text-sm text-[var(--color-ink)] outline-none transition placeholder:text-[var(--color-muted)] focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-soft)]"
                    />
                  </div>
                </div>

                {/* Calculate Button */}
                <button
                  type="button"
                  onClick={handleCalculate}
                  disabled={isCalculating}
                  className="w-full rounded-xl bg-[var(--color-accent)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--color-accent-hover)] disabled:opacity-50"
                >
                  {isCalculating ? 'AI hisoblanmoqda...' : 'AI dizayn yaratish'}
                </button>

                {/* Result */}
                {calcResult && (
                  <div className="space-y-3">
                    {/* Area and Price */}
                    <div className="rounded-xl bg-[var(--color-primary-soft)] p-4">
                      <p className="text-xs text-[var(--color-muted)] mb-1">
                        Maydon:
                      </p>
                      <p className="text-2xl font-bold text-[var(--color-ink)]">
                        {calcResult.area_sqm.toFixed(2)} m²
                      </p>
                      {calcResult.price_per_sqm !== null && (
                        <>
                          <p className="text-xs text-[var(--color-muted)] mt-2 mb-1">
                            1 m² narxi:
                          </p>
                          <p className="text-lg font-semibold text-[var(--color-ink)]">
                            {calcResult.price_per_sqm.toLocaleString('uz-UZ')} so'm
                          </p>
                        </>
                      )}
                      {calcResult.total_price !== null && (
                        <>
                          <p className="text-xs text-[var(--color-muted)] mt-2 mb-1">
                            Taxminiy jami:
                          </p>
                          <p className="text-lg font-semibold text-[var(--color-accent)]">
                            {calcResult.total_price.toLocaleString('uz-UZ')} so'm
                          </p>
                        </>
                      )}
                    </div>

                    {/* Generated Image */}
                    {calcResult.image_b64 && (
                      <div className="rounded-xl border border-[var(--color-border)] overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setAiLightboxOpen(true)}
                          className="block w-full"
                        >
                          <img
                            src={`data:${calcResult.image_mime};base64,${calcResult.image_b64}`}
                            alt="AI generatsiya qilingan dizayn"
                            className="w-full cursor-zoom-in transition hover:scale-[1.02]"
                          />
                        </button>
                      </div>
                    )}

                    {/* Text Description */}
                    {calcResult.text_description && (
                      <div className="rounded-xl bg-[var(--color-bg)] p-4">
                        <p className="text-xs text-[var(--color-muted)] mb-2">
                          AI tavsifi:
                        </p>
                        <p className="text-sm text-[var(--color-ink)] leading-relaxed">
                          {calcResult.text_description}
                        </p>
                      </div>
                    )}

                    {/* Error */}
                    {calcResult.error && (
                      <div className="rounded-xl bg-red-50 border border-red-200 p-4">
                        <p className="text-xs text-red-600 mb-1">
                          Xatolik:
                        </p>
                        <p className="text-sm text-red-700">
                          {calcResult.error}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* AI Result Lightbox */}
      {calcResult?.image_b64 && typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {aiLightboxOpen && (
            <motion.div
              className="fixed inset-0 z-[100] flex flex-col bg-[#012b60]/95"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              role="dialog"
              aria-modal="true"
              aria-label="AI generatsiya qilingan dizayn"
            >
              <div className="flex items-center justify-between gap-3 px-4 py-3 text-white sm:px-6">
                <div className="min-w-0">
                  <p className="truncate font-display text-base font-semibold">
                    AI generatsiya qilingan dizayn
                  </p>
                  <p className="text-xs text-white/60">
                    {data?.name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAiLightboxOpen(false)}
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-[var(--color-accent)]"
                  aria-label="Yopish"
                >
                  <IconX size={16} />
                </button>
              </div>

              <div
                className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-4 sm:px-10"
                onClick={() => setAiLightboxOpen(false)}
              >
                <AnimatePresence mode="wait">
                  <motion.img
                    key={calcResult.image_b64}
                    src={`data:${calcResult.image_mime};base64,${calcResult.image_b64}`}
                    alt="AI generatsiya qilingan dizayn"
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.28 }}
                    className="max-h-[min(82svh,880px)] max-w-full object-contain"
                    onClick={(e) => e.stopPropagation()}
                    draggable={false}
                  />
                </AnimatePresence>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </CatalogShell>
  )
}

function MarketCard({ style, index }: { style: Style; index: number }) {
  const images = styleImageList(style)
  const [active, setActive] = useState(0)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (paused || images.length < 2) return
    const t = window.setInterval(() => {
      setActive((i) => (i + 1) % images.length)
    }, CARD_INTERVAL_MS)
    return () => window.clearInterval(t)
  }, [images.length, paused])

  return (
    <motion.article
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.03, 0.24), duration: 0.28 }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="overflow-hidden rounded-xl border border-[var(--color-border)] bg-white shadow-sm transition hover:border-[var(--color-accent)]/50 hover:shadow-md"
    >
      <Link
        to={`/fasonlar/${style.id}`}
        className="block group relative aspect-square w-full overflow-hidden bg-[var(--color-primary-soft)]"
      >
        <ImageCarouselFrame
          images={images}
          active={active}
          alt={style.name}
          scaleOnHover
        />
        {images.length > 1 && (
          <CarouselDots
            count={images.length}
            active={active}
            onSelect={setActive}
            className="absolute bottom-2 left-1/2 z-10 -translate-x-1/2 scale-90"
            stopPropagation
          />
        )}
      </Link>

      <div className="space-y-0.5 px-2.5 py-2.5 sm:px-3 sm:py-3">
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
      </div>
    </motion.article>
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
    <div className="min-h-svh overflow-x-hidden bg-[var(--color-bg)]">
      {children}
      <footer className="border-t border-[var(--color-border)] px-4 py-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center text-[11px] text-[var(--color-muted)]">
        <span className="font-semibold text-[var(--color-ink)]">
          Tunika Group
        </span>
        {' · '}
        Fasonlar marketplace
      </footer>
    </div>
  )
}
