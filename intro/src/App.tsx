import { ArrowRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Helmet } from 'react-helmet-async'
import { ApplicationSection } from './components/ApplicationSection'
import {
  HeroCarousel,
  type LandingHeroSlide,
} from './components/HeroCarousel'
import {
  StylesSection,
  type PublicStyle,
} from './components/StylesSection'
import {
  TeamSection,
  type LandingStatItem,
  type LandingTeamMember,
} from './components/TeamSection'

interface LandingConfig {
  company_name: string
  phone: string
  address: string
  instagram: string
  telegram: string
  hero_badge: string
  hero_title: string
  hero_subtitle: string
  hero_slides: LandingHeroSlide[]
  stats: LandingStatItem[]
  team: LandingTeamMember[]
}

const EMPTY_CONFIG: LandingConfig = {
  company_name: '',
  phone: '',
  address: '',
  instagram: '',
  telegram: '',
  hero_badge: '',
  hero_title: '',
  hero_subtitle: '',
  hero_slides: [],
  stats: [],
  team: [],
}

export default function App() {
  const [config, setConfig] = useState<LandingConfig>(EMPTY_CONFIG)
  const [styles, setStyles] = useState<PublicStyle[]>([])
  const [loadingStyles, setLoadingStyles] = useState(true)
  const [fromBackend, setFromBackend] = useState(false)
  const [selectedStyle, setSelectedStyle] = useState('')

  useEffect(() => {
    let active = true
    fetch('/api/v1/settings/landing/public')
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data: LandingConfig) => {
        if (active && data) setConfig(data)
      })
      .catch(() => {})

    fetch('/api/v1/styles/public')
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data: PublicStyle[]) => {
        if (!active) return
        if (Array.isArray(data)) {
          setStyles(data)
          setFromBackend(true)
        }
      })
      .catch(() => {
        if (active) setStyles([])
      })
      .finally(() => {
        if (active) setLoadingStyles(false)
      })

    return () => {
      active = false
    }
  }, [])

  const handleSelectStyle = (name: string) => {
    setSelectedStyle(name)
    document.getElementById('ariza')?.scrollIntoView({ behavior: 'smooth' })
  }

  return (
    <div className="min-h-svh bg-[#f6f8fb] text-slate-900">
      <Helmet>
        <title>{config.company_name} — Zamonaviy tom yopish va tunika fasonlari</title>
        <meta
          name="description"
          content="Zamonaviy tom yopish va tunika fasonlari — o‘lchov, ishlab chiqarish va o‘rnatish."
        />
      </Helmet>

      {/* Sticky Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <a href="#" className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-[#012b60] text-sm font-black text-white shadow-sm">
              {config.company_name.slice(0, 1).toUpperCase()}
            </span>
            <div>
              <p className="text-sm font-bold tracking-tight text-[#012b60]">
                {config.company_name}
              </p>
              <p className="text-[11px] text-slate-500">Tom yopish tizimlari</p>
            </div>
          </a>

          <nav className="hidden items-center gap-6 text-sm font-semibold text-slate-600 md:flex">
            <a href="#fasonlar" className="transition hover:text-[#012b60]">
              Fasonlar
            </a>
            <a href="#jamoa" className="transition hover:text-[#012b60]">
              Jamoa haqida
            </a>
            <a href="#ariza" className="transition hover:text-[#012b60]">
              Ariza yuborish
            </a>
          </nav>

          <a
            href="#ariza"
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-orange-600 sm:px-4 sm:text-sm"
          >
            Ariza berish
            <ArrowRight className="size-4" />
          </a>
        </div>
      </header>

      {config.hero_slides?.length > 0 ? (
        <HeroCarousel
          slides={config.hero_slides}
          fallbackBadge=""
          fallbackTitle=""
          fallbackSubtitle=""
          phone={config.phone}
        />
      ) : null}

      <StylesSection
        styles={styles}
        loading={loadingStyles}
        fromBackend={fromBackend}
        onSelectStyle={handleSelectStyle}
      />
      <TeamSection
        companyName={config.company_name}
        stats={config.stats}
        team={config.team}
      />
      <ApplicationSection
        styles={styles}
        selectedStyle={selectedStyle}
        phone={config.phone}
        address={config.address}
        instagram={config.instagram}
        telegram={config.telegram}
      />

      <footer className="border-t border-slate-200 bg-white py-8 text-center text-xs text-slate-500">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          © {new Date().getFullYear()} {config.company_name}. Barcha huquqlar
          himoyalangan.
        </div>
      </footer>
    </div>
  )
}
