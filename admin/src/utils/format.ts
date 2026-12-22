function toNumber(value: number | string | null | undefined): number {
  if (value == null || value === '') return 0
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : 0
}

/** 10000 → "10 000" (oddaiy bo'shliq bilan) */
export function formatGroupedNumber(
  amount: number | string | null | undefined,
  fractionDigits = 0,
): string {
  const n = toNumber(amount)
  const fixed =
    fractionDigits > 0
      ? n.toFixed(fractionDigits)
      : String(Math.round(n))
  const neg = fixed.startsWith('-')
  const unsigned = neg ? fixed.slice(1) : fixed
  const [intPart, fracPart] = unsigned.split('.')
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  const body =
    fracPart != null && Number(fracPart) !== 0
      ? `${grouped}.${fracPart.replace(/0+$/, '')}`
      : fractionDigits > 0 && fracPart
        ? `${grouped}.${fracPart}`
        : grouped
  return neg ? `-${body}` : body
}

/** "10 000" / "10.5" → number */
export function parseGroupedNumber(raw: string | number | null | undefined): number {
  if (raw == null || raw === '') return 0
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0
  const cleaned = raw
    .replace(/\u00a0/g, '')
    .replace(/\u202f/g, '')
    .replace(/\s/g, '')
    .replace(',', '.')
  const n = Number(cleaned)
  return Number.isFinite(n) ? n : 0
}

export function formatMoney(amount: number | string | null | undefined): string {
  return `${formatGroupedNumber(amount)} so'm`
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  return d.toLocaleDateString('uz-UZ', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  return d.toLocaleString('uz-UZ', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatQty(
  qty: number | string | null | undefined,
  unit?: string,
): string {
  const n = toNumber(qty)
  const text =
    n % 1 === 0
      ? formatGroupedNumber(n)
      : formatGroupedNumber(n, 2)
  return unit ? `${text} ${unit}` : text
}

/**
 * Input maydoni uchun: "16.0000" / 16.0 → "16", "1.5000" → "1.5"
 * (ortiqcha nol UI ni chalkashtirib, tasdiq xatosiga olib kelmasin)
 */
export function qtyInputValue(
  raw: number | string | null | undefined,
): string {
  if (raw == null || raw === '') return ''
  const cleaned = String(raw).replace(/\s/g, '').replace(',', '.')
  const n = Number(cleaned)
  if (!Number.isFinite(n)) return cleaned
  // Numeric(18,4) dan kelgan 16.0000 → 16
  return String(Number(n.toFixed(4)))
}

/** Formadan miqdor o‘qish: "16,5" / "16.0000" → number */
export function parseQtyInput(raw: string | number | null | undefined): number {
  if (raw == null || raw === '') return 0
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0
  const n = Number(String(raw).replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}
