import { useEffect, useRef, useState } from 'react'
import { extractErrorMessage } from '../api/client'
import type { NakladnoyData, ReceiptSettings } from '../types'
import { formatDateTime, formatMoney, formatQty } from '../utils/format'
import { printThermalReceipt } from '../utils/printThermalReceipt'
import {
  parseReceiptWidthMm,
  receiptWidthPx,
} from '../utils/receiptPrint'
import { Modal } from './ui/Modal'
import { Button } from './ui/Button'

interface NakladnoyPrintModalProps {
  open: boolean
  onClose: () => void
  data: NakladnoyData | null
  settings?: ReceiptSettings | null
  /** Ochilganda printerga avtomatik yuborish */
  autoPrint?: boolean
}


export function NakladnoyPrintModal({
  open,
  onClose,
  data,
  settings,
  autoPrint = false,
}: NakladnoyPrintModalProps) {
  const printRef = useRef<HTMLDivElement>(null)
  const [shareMsg, setShareMsg] = useState('')
  const [printing, setPrinting] = useState(false)
  const autoPrintedRef = useRef<string | null>(null)
  const widthMm = parseReceiptWidthMm(settings?.receipt_width_mm)
  const widthPx = receiptWidthPx(widthMm)
  const printerHint = (settings?.printer_name ?? '').trim()

  useEffect(() => {
    if (!open) {
      setShareMsg('')
      setPrinting(false)
      autoPrintedRef.current = null
      return
    }
    const style = document.createElement('style')
    style.id = 'nakladnoy-print-style'
    style.textContent = `
      @media print {
        @page {
          size: ${widthMm}mm auto;
          margin: 0;
        }
        html, body {
          width: ${widthMm}mm !important;
          margin: 0 !important;
          padding: 0 !important;
          background: white !important;
        }
        body * { visibility: hidden !important; }
        #nakladnoy-print-root, #nakladnoy-print-root * { visibility: visible !important; }
        #nakladnoy-print-root {
          position: absolute; left: 0; top: 0;
          width: ${widthMm}mm !important;
          max-width: ${widthMm}mm !important;
          background: white !important; color: black !important;
          padding: 2mm 3mm !important;
          box-shadow: none !important;
          border-radius: 0 !important;
        }
        .no-print { display: none !important; }
      }
    `
    document.head.appendChild(style)
    return () => style.remove()
  }, [open, widthMm])

  useEffect(() => {
    if (!open || !data || !autoPrint) return
    if (autoPrintedRef.current === data.receipt_number) return
    autoPrintedRef.current = data.receipt_number
    let cancelled = false
    void (async () => {
      setPrinting(true)
      setShareMsg('')
      try {
        const res = await printThermalReceipt(data, settings)
        if (!cancelled) {
          setShareMsg(res.message)
          setTimeout(() => setShareMsg(''), 3500)
        }
      } catch (err) {
        if (!cancelled) setShareMsg(extractErrorMessage(err))
      } finally {
        if (!cancelled) setPrinting(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [open, data, autoPrint, settings])

  if (!data) return null

  const itemsSum = data.items.reduce((s, it) => s + (Number(it.total) || 0), 0)
  const totalAmount =
    Number(data.total_amount) > 0 ? Number(data.total_amount) : itemsSum
  const paidAmount = Number(data.paid_amount) || 0
  const debtAmount =
    Number(data.debt_amount) > 0
      ? Number(data.debt_amount)
      : Math.max(0, totalAmount - paidAmount)

  const company = settings?.company_name ?? 'TUNIKA GROUP'
  const address = settings?.company_address ?? ''
  const phone = settings?.company_phone ?? ''
  const footerNote = settings?.footer_note || 'Xaridingiz uchun rahmat!'

  async function handlePrint() {
    if (!data) return
    setPrinting(true)
    setShareMsg('')
    try {
      const res = await printThermalReceipt(data, settings)
      setShareMsg(res.message)
      setTimeout(() => setShareMsg(''), 3500)
    } catch (err) {
      setShareMsg(extractErrorMessage(err))
    } finally {
      setPrinting(false)
    }
  }

  function handleDownload() {
    if (!data || !printRef.current) return
    const html = `<!doctype html>
<html lang="uz">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Chek ${data.receipt_number}</title>
<style>
  body { font-family: "Courier New", Courier, monospace; background: #f1f5f9; padding: 20px; color: #111; }
  .receipt { width: ${widthMm}mm; max-width: 100%; margin: 0 auto; background: #fffdf7; padding: 12px 10px; box-sizing: border-box; }
</style>
</head>
<body><div class="receipt">${printRef.current.innerHTML}</div></body>
</html>`
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `chek-${data.receipt_number}.html`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  async function handleShare() {
    if (!data) return
    const link = `${window.location.origin}/chek/${encodeURIComponent(data.receipt_number)}`
    const text = `Chek #${data.receipt_number} · Jami: ${formatMoney(totalAmount)}\nElektron chek: ${link}`
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Chek #${data.receipt_number}`,
          text,
          url: link,
        })
        return
      }
      await navigator.clipboard.writeText(link)
      setShareMsg('Chek havolasi nusxalandi!')
      setTimeout(() => setShareMsg(''), 2500)
    } catch {
      // User cancelled share
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Chek"
      size="sm"
      footer={
        <div className="no-print flex w-full items-center justify-between gap-2">
          <span className="truncate text-xs font-semibold text-emerald-700">
            {shareMsg}
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              title="Yopish"
              aria-label="Yopish"
              className="inline-flex h-9 items-center justify-center rounded-xl border border-[var(--color-border)] bg-white px-3 text-xs font-semibold text-[var(--color-ink)] hover:bg-stone-50"
            >
              ✕
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              title="Jo'natish"
              aria-label="Jo'natish"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--color-border)] bg-white px-3 text-xs font-semibold text-[var(--color-ink)] hover:bg-stone-50"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <circle cx="18" cy="5" r="3" />
                <circle cx="6" cy="12" r="3" />
                <circle cx="18" cy="19" r="3" />
                <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
              </svg>
              <span>Jo&apos;natish</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              title="Yuklab olish"
              aria-label="Yuklab olish"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--color-border)] bg-white px-3 text-xs font-semibold text-[var(--color-ink)] hover:bg-stone-50"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 3v12" />
                <path d="m7 10 5 5 5-5" />
                <path d="M5 20h14" />
              </svg>
              <span>Yuklash</span>
            </button>
            <Button
              size="sm"
              loading={printing}
              onClick={() => void handlePrint()}
              className="h-9 gap-1.5 px-3 text-xs"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <polyline points="6 9 6 2 18 2 18 9" />
                <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                <rect x="6" y="14" width="12" height="8" />
              </svg>
              <span>Chop etish</span>
            </Button>
          </div>
        </div>
      }
    >
      {printerHint ? (
        <p className="no-print mb-2 text-center text-xs text-[var(--color-muted)]">
          Printer: <strong>{printerHint}</strong> · eni {widthMm} mm
        </p>
      ) : (
        <p className="no-print mb-2 text-center text-xs text-amber-800">
          Printer tanlanmagan — Sozlamalardan tanlang. Hozircha brauzer chop
          etish ishlatiladi · eni {widthMm} mm
        </p>
      )}
      <div
        className="mx-auto drop-shadow-md"
        style={{ width: `min(100%, ${widthPx}px)` }}
      >
        <div
          id="nakladnoy-print-root"
          ref={printRef}
          style={{ fontFamily: '"Courier New", Courier, monospace' }}
          className="rounded-t-lg bg-[#fffdf7] px-3 py-4 text-[12px] leading-relaxed text-stone-900 sm:px-4 sm:py-5 sm:text-[13px]"
        >
          {/* Header */}
          <div className="text-center">
            <p className="text-lg font-black tracking-wider uppercase">
              {company}
            </p>
            {address ? (
              <p className="mt-0.5 text-[11px] text-stone-600">{address}</p>
            ) : null}
            {phone ? (
              <p className="text-[11px] text-stone-600">Tel: {phone}</p>
            ) : null}
            <p className="mt-2 text-xs font-bold tracking-widest uppercase">
              *** CHEK ***
            </p>
          </div>

          <hr className="my-3 border-0 border-t-2 border-dashed border-stone-400" />

          {/* Meta */}
          <div className="space-y-1 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-stone-600">Raqam:</span>
              <span className="font-bold">{data.receipt_number}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-stone-600">Sana:</span>
              <span className="font-bold">{formatDateTime(data.date)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-stone-600">Mijoz:</span>
              <span className="text-right font-bold">{data.client_name}</span>
            </div>
            {data.client_phone ? (
              <div className="flex justify-between gap-2">
                <span className="text-stone-600">Tel:</span>
                <span className="font-bold">{data.client_phone}</span>
              </div>
            ) : null}
            {data.brigade_name ? (
              <div className="flex justify-between gap-2">
                <span className="text-stone-600">Brigada:</span>
                <span className="text-right font-bold">
                  {data.brigade_name}
                </span>
              </div>
            ) : null}
          </div>

          <hr className="my-3 border-0 border-t-2 border-dashed border-stone-400" />

          {/* Items */}
          <div className="space-y-2.5">
            {data.items.map((item, idx) => (
              <div key={`${item.name}-${idx}`}>
                <p className="font-bold text-stone-900">{item.name}</p>
                <div className="flex justify-between text-xs text-stone-700">
                  <span>
                    {formatQty(item.qty, item.unit)} ×{' '}
                    {formatMoney(item.unit_price)}
                  </span>
                  <span className="font-bold text-stone-900">
                    {formatMoney(item.total)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <hr className="my-3 border-0 border-t-2 border-dashed border-stone-400" />

          {/* Totals */}
          <div className="space-y-1">
            <div className="flex justify-between text-base font-black">
              <span>JAMI:</span>
              <span>{formatMoney(totalAmount)}</span>
            </div>
            <div className="flex justify-between text-xs">
              <span>TO&apos;LANDI:</span>
              <span className="font-bold">{formatMoney(paidAmount)}</span>
            </div>
            <div className="flex justify-between text-xs">
              <span>QOLDIQ QARZ:</span>
              <span className="font-bold">{formatMoney(debtAmount)}</span>
            </div>
          </div>

          <hr className="my-3 border-0 border-t-2 border-dashed border-stone-400" />

          {/* Footer stamp */}
          <div className="text-center">
            <span className="inline-block rounded border-2 border-emerald-700 px-3 py-0.5 text-[11px] font-black tracking-widest text-emerald-800">
              TASDIQLANGAN CHEK
            </span>
            <p className="mt-2 text-[11px] text-stone-600">{footerNote}</p>
          </div>
        </div>

        {/* Serrated paper bottom edge */}
        <div
          aria-hidden
          className="no-print h-3 w-full"
          style={{
            background:
              'linear-gradient(-45deg, transparent 6px, #fffdf7 6px) 0 0 / 12px 12px repeat-x, linear-gradient(45deg, transparent 6px, #fffdf7 6px) 0 0 / 12px 12px repeat-x',
          }}
        />
      </div>
    </Modal>
  )
}
