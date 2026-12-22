import { printReceiptToPrinter } from '../api/settings'
import type { NakladnoyData, ReceiptSettings } from '../types'
import { formatDateTime } from './format'
import { parseReceiptWidthMm } from './receiptPrint'

/** Sozlamadagi printerga termal chek yuboradi. */
export async function printThermalReceipt(
  data: NakladnoyData,
  settings?: ReceiptSettings | null,
): Promise<{ ok: boolean; message: string }> {
  const printer = (settings?.printer_name ?? '').trim()
  if (!printer) {
    return {
      ok: false,
      message: 'Printer tanlanmagan — Sozlamalardan tanlang',
    }
  }

  const itemsSum = data.items.reduce((s, it) => s + (Number(it.total) || 0), 0)
  const totalAmount =
    Number(data.total_amount) > 0 ? Number(data.total_amount) : itemsSum
  const paidAmount = Number(data.paid_amount) || 0
  const debtAmount =
    Number(data.debt_amount) > 0
      ? Number(data.debt_amount)
      : Math.max(0, totalAmount - paidAmount)

  const res = await printReceiptToPrinter({
    printer_name: printer,
    receipt_width_mm: parseReceiptWidthMm(settings?.receipt_width_mm),
    receipt: {
      company: settings?.company_name || 'TUNIKA GROUP',
      address: settings?.company_address || '',
      phone: settings?.company_phone || '',
      receipt_number: String(data.receipt_number || ''),
      date: formatDateTime(data.date) || '',
      client_name: data.client_name || '',
      client_phone: data.client_phone || '',
      brigade_name: data.brigade_name || '',
      footer: settings?.footer_note || 'Xaridingiz uchun rahmat!',
      items: (data.items || []).map((it) => ({
        name: String(it.name || 'Mahsulot'),
        qty: Number(it.qty) || 0,
        unit: String(it.unit || 'dona'),
        unit_price: Number(it.unit_price) || 0,
        total: Number(it.total) || 0,
      })),
      total_amount: Number(totalAmount) || 0,
      paid_amount: Number(paidAmount) || 0,
      debt_amount: Number(debtAmount) || 0,
    },
  })

  return {
    ok: Boolean(res.ok),
    message: res.message || `Yuborildi: ${res.printer_name}`,
  }
}
