import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Phone,
} from 'lucide-react'
import { useEffect, useState } from 'react'

const API_BASE = 'https://api.tunikagroup.uz'

export interface LandingHeroSlide {
  image_url: string
  badge: string
  title: string
  subtitle: string
}

function getImageUrl(url: string): string {
  return url.startsWith('/uploads/') ? `${API_BASE}${url}` : url
}

export function HeroCarousel({
  slides,
  fallbackBadge,
  fallbackTitle,
  fallbackSubtitle,
  phone,
}: {
  slides: LandingHeroSlide[]
  fallbackBadge: string
  fallbackTitle: string
  fallbackSubtitle: string
  phone: string
}) {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (index >= slides.length) setIndex(0)
  }, [index, slides.length])

  useEffect(() => {
    if (slides.length <= 1 || paused) return
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % slides.length)
    }, 5000)
    return () => window.clearInterval(timer)
  }, [slides.length, paused])

  const current = slides[index] ?? slides[0]
  const badge = current.badge || fallbackBadge
  const title = current.title || fallbackTitle
  const subtitle = current.subtitle || fallbackSubtitle

  const prev = () => setIndex((i) => (i - 1 + slides.length) % slides.length)
  const next = () => setIndex((i) => (i + 1) % slides.length)

  return (
    <section
      className="relative min-h-[460px] w-full overflow-hidden bg-[#012b60] sm:min-h-[540px] lg:min-h-[600px]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* Background Slide Image */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`${index}-${current.image_url}`}
          initial={{ opacity: 0.2, scale: 1.04 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0.2 }}
          transition={{ duration: 0.55, ease: 'easeOut' }}
          className="absolute inset-0"
        >
          {current.image_url ? (
            <img
              src={getImageUrl(current.image_url)}
              alt={title || `Slayd ${index + 1}`}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-[#012b60] via-[#02387c] to-slate-900" />
          )}
        </motion.div>
      </AnimatePresence>

      {/* Dark readable gradient overlay */}
      <div
        aria-hidden
        className="absolute inset-0 bg-gradient-to-r from-[#011c3f]/90 via-[#012b60]/65 to-[#011c3f]/25"
      />
      <div
        aria-hidden
        className="absolute inset-0 bg-gradient-to-t from-[#011c3f]/75 via-transparent to-transparent"
      />

      {/* Content */}
      <div className="relative z-10 mx-auto flex min-h-[460px] max-w-6xl items-center px-5 py-16 sm:min-h-[540px] sm:px-8 lg:min-h-[600px]">
        <div className="max-w-2xl">
          <AnimatePresence mode="wait">
            <motion.div
              key={`text-${index}`}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.35 }}
            >
              {badge ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-500/20 px-3.5 py-1 text-xs font-semibold text-orange-200 ring-1 ring-inset ring-orange-400/40 backdrop-blur-sm">
                  <CheckCircle2 className="size-3.5 text-orange-400" />
                  {badge}
                </span>
              ) : null}

              {title ? (
                <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-white sm:text-5xl sm:leading-[1.08]">
                  {title}
                </h1>
              ) : null}

              {subtitle ? (
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-200 sm:text-base">
                  {subtitle}
                </p>
              ) : null}
            </motion.div>
          </AnimatePresence>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <a
              href="#ariza"
              className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-orange-500/25 transition hover:bg-orange-600"
            >
              Bepul o‘lchovga ariza
              <ArrowRight className="size-4" />
            </a>
            <a
              href="#fasonlar"
              className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-5 py-3 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/20"
            >
              Fasonlarni ko‘rish
            </a>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-slate-200/90">
            {phone ? (
              <a
                href={`tel:${phone.replace(/[^\d+]/g, '')}`}
                className="inline-flex items-center gap-1.5 font-semibold text-white hover:text-orange-300"
              >
                <Phone className="size-3.5 text-orange-400" />
                {phone}
              </a>
            ) : null}
            <span>0.40 – 0.55 mm original po‘lat</span>
            <span>Rasmiy kafolat</span>
          </div>
        </div>
      </div>

      {/* Controls */}
      {slides.length > 1 ? (
        <>
          <button
            type="button"
            onClick={prev}
            aria-label="Oldingi slayd"
            className="absolute top-1/2 left-3 z-20 flex size-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/30 text-white backdrop-blur-sm transition hover:bg-black/50 sm:left-5"
          >
            <ChevronLeft className="size-5" />
          </button>
          <button
            type="button"
            onClick={next}
            aria-label="Keyingi slayd"
            className="absolute top-1/2 right-3 z-20 flex size-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/30 text-white backdrop-blur-sm transition hover:bg-black/50 sm:right-5"
          >
            <ChevronRight className="size-5" />
          </button>

          <div className="absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Slayd ${i + 1}`}
                className={`h-2.5 rounded-full transition-all ${
                  i === index
                    ? 'w-7 bg-orange-500'
                    : 'w-2.5 bg-white/50 hover:bg-white/80'
                }`}
              />
            ))}
          </div>
        </>
      ) : null}
    </section>
  )
}
