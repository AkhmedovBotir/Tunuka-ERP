type BrandLogoProps = {
  /** catalog = oq o‘rniga ko‘k (#012b60) variant — faqat fasonlar katalogi */
  variant?: 'full' | 'mark' | 'catalog'
  className?: string
}

const LOGO_SRC: Record<NonNullable<BrandLogoProps['variant']>, string> = {
  full: '/brand/tunika-logo.png',
  mark: '/brand/tunika-logo.png',
  catalog: '/brand/tunika-logo-catalog.jpg',
}

export function BrandLogo({ variant = 'full', className = '' }: BrandLogoProps) {
  const src = LOGO_SRC[variant]

  if (variant === 'mark') {
    return (
      <img
        src={src}
        alt="Tunika Group"
        className={`mx-auto h-10 w-auto object-contain ${className}`}
      />
    )
  }

  return (
    <img
      src={src}
      alt="Tunika Group"
      className={`h-auto w-full max-w-[180px] object-contain ${className}`}
    />
  )
}
