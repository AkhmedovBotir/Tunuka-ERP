/** Termal chek eni (mm). Brauzer print CSS va preview uchun. */

const PRESETS = [58, 78, 80] as const

export const RECEIPT_WIDTH_PRESETS = PRESETS

export function parseReceiptWidthMm(
  raw: string | null | undefined,
  fallback = 58,
): number {
  const n = Number(String(raw ?? '').trim().replace(',', '.'))
  if (!Number.isFinite(n) || n < 30 || n > 120) return fallback
  return Math.round(n)
}

export function isPresetReceiptWidth(mm: number): boolean {
  return (PRESETS as readonly number[]).includes(mm)
}

/** Preview/container uchun px taxminiy (96dpi ≈ 3.78 px/mm) */
export function receiptWidthPx(mm: number): number {
  return Math.round(mm * 3.78)
}
