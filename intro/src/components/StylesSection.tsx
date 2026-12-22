import { motion } from 'framer-motion'
import { ArrowUpRight, Layers, Search, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import Tilt from 'react-parallax-tilt'

const API_BASE = 'https://api.tunikagroup.uz'

export interface PublicStyle {
  id: number
  name: string
  description?: string | null
  image_url?: string | null
  category_name?: string | null
}

function getImageUrl(url?: string | null): string | undefined {
  if (!url) return undefined
  return url.startsWith('/uploads/') ? `${API_BASE}${url}` : url
}

export const FALLBACK_STYLES: PublicStyle[] = [
  {
    id: 101,
    name: 'Monterei Klassik',
    category_name: 'Metallocherepitsa',
    description: 'Zamonaviy uylar uchun chidamli va ko‘rkam to‘lqinli profil.',
  },
  {
    id: 102,
    name: 'Kaskad Premium',
    category_name: 'Metallocherepitsa',
    description: 'Aniq geometrik qirralar va yuqori qattiqlik darajasi.',
  },
  {
    id: 103,
    name: 'Profnastil C-21',
    category_name: 'Profnastil',
    description: 'Tom va to‘siqlar uchun universal, iqtisodiy yechim.',
  },
  {
    id: 104,
    name: 'Klik-Falts Pro',
    category_name: 'Falts',
    description: 'Yashirin mahkamlash va minimalistik Yevropa uslubi.',
  },
  {
    id: 105,
    name: 'Andaluziya Luxe',
    category_name: 'Metallocherepitsa',
    description: 'Chuqur relyefli, hashamatli ko‘rinishga ega premium tunika.',
  },
  {
    id: 106,
    name: 'Profnastil NS-35',
    category_name: 'Profnastil',
    description: 'Katta yuklamali angar va sanoat binolari uchun.',
  },
]

const CARD_BG = [
  'from-orange-50 via-amber-50/70 to-slate-100',
  'from-sky-50 via-blue-50/70 to-slate-100',
  'from-emerald-50 via-teal-50/70 to-slate-100',
  'from-indigo-50 via-slate-50 to-slate-100',
  'from-rose-50 via-orange-50/70 to-slate-100',
  'from-cyan-50 via-slate-50 to-slate-100',
]

export function StylesSection({
  styles,
  loading,
  fromBackend,
  onSelectStyle,
}: {
  styles: PublicStyle[]
  loading: boolean
  fromBackend: boolean
  onSelectStyle: (styleName: string) => void
}) {
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return styles
    return styles.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.description ?? '').toLowerCase().includes(q) ||
        (s.category_name ?? '').toLowerCase().includes(q),
    )
  }, [styles, query])

  return (
    <section id="fasonlar" className="relative py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-700 ring-1 ring-inset ring-orange-200">
              <Layers className="size-3.5" />
              {fromBackend ? 'Jonli katalog' : 'Fasonlar katalogi'}
            </span>
            <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-[#012b60] sm:text-4xl">
              Bizdagi fasonlar
            </h2>
            <p className="mt-2 max-w-xl text-sm text-slate-600 sm:text-base">
              Istalgan fasonni tanlang — o‘lchov olish, ishlab chiqarish va
              professional o‘rnatish xizmati bilan.
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Fason qidirish..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-10 text-sm text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-orange-500 focus:outline-none"
            />
          </div>
        </div>

        {loading ? (
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        ) : (
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((style, idx) => (
              <motion.div
                key={style.id}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.4, delay: (idx % 3) * 0.06 }}
              >
                <Tilt
                  tiltMaxAngleX={5}
                  tiltMaxAngleY={5}
                  className="h-full"
                >
                  <div className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(1,43,96,0.04)] transition hover:border-orange-300 hover:shadow-[0_12px_28px_rgba(1,43,96,0.08)]">
                    <div
                      className={`relative h-48 overflow-hidden bg-gradient-to-br ${CARD_BG[idx % CARD_BG.length]}`}
                    >
                      {getImageUrl(style.image_url) ? (
                        <img
                          src={getImageUrl(style.image_url)}
                          alt={style.name}
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                          loading="lazy"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Sparkles className="size-10 text-slate-300" />
                        </div>
                      )}
                      {style.category_name ? (
                        <span className="absolute top-3 left-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-[#012b60] shadow-xs backdrop-blur-md">
                          {style.category_name}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-5">
                      <div>
                        <h3 className="text-lg font-bold text-[#012b60]">
                          {style.name}
                        </h3>
                        {style.description ? (
                          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600">
                            {style.description}
                          </p>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectStyle(style.name)}
                        className="mt-4 inline-flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-[#012b60] transition hover:border-orange-500 hover:bg-orange-500 hover:text-white"
                      >
                        <span>Shu fasonga ariza berish</span>
                        <ArrowUpRight className="size-4" />
                      </button>
                    </div>
                  </div>
                </Tilt>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
