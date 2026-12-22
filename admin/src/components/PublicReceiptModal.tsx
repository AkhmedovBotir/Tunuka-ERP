import { useQuery } from '@tanstack/react-query'
import { apiRequest, extractErrorMessage } from '../api/client'
import { Badge } from './ui/Badge'
import { Button } from './ui/Button'
import { Spinner } from './ui/Spinner'
import { formatDate, formatDateTime, formatMoney, formatQty } from '../utils/format'
import { Modal } from './ui/Modal'

interface PublicReceiptLine {
  name: string
  qty: number
  unit: string
  unit_price: number
  total: number
}

interface PublicReceiptDebt {
  id: number
  order_id: number | null
  order_number: string | null
  original_amount: number
  remaining_amount: number
  due_date: string | null
  notes: string | null
  created_at: string
  is_current: boolean
}

interface PublicReceipt {
  kind: 'warehouse' | 'order'
  code: string
  created_at: string
  company_name: string
  company_address: string
  company_phone: string
  footer_note: string
  client_name: string | null
  client_phone: string | null
  brigade_name: string | null
  status: string | null
  style_name: string | null
  measurements: string | null
  payment_type: string | null
  total_amount: number
  advance_amount: number
  paid_amount: number
  debt_amount: number
  total_client_debt: number
  notes: string | null
  items: PublicReceiptLine[]
  payments: Array<{
    id: number
    amount: number
    payment_method: string
    payment_kind: string
    notes: string | null
    created_at: string
  }>
  open_debts: PublicReceiptDebt[]
}

const PAYMENT_LABELS: Record<string, string> = {
  cash: 'Naqd',
  transfer: "O'tkazma",
  card: 'Karta',
  click: 'Click',
  payme: 'Payme',
  nasiya: 'Nasiya',
}

const PAYMENT_KIND_LABELS: Record<string, string> = {
  advance: 'Avans',
  payment: "To'lov",
  debt_repay: "Qarz to'lovi",
  debt_repayment: "Qarz to'lovi",
}

interface PublicReceiptModalProps {
  open: boolean
  onClose: () => void
  receiptCode: string | null
}

export function PublicReceiptModal({
  open,
  onClose,
  receiptCode,
}: PublicReceiptModalProps) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['public-receipt', receiptCode],
    queryFn: () =>
      apiRequest<PublicReceipt>(
        `/public/receipt/${encodeURIComponent(receiptCode || '')}`,
        { skipAuth: true },
      ),
    enabled: open && Boolean(receiptCode),
    retry: false,
  })

  const receiptUrl = receiptCode
    ? `${window.location.origin}/chek/${encodeURIComponent(receiptCode)}`
    : ''

  function handleShare() {
    if (!receiptUrl) return
    const text = `Chek #${data?.code} · Jami: ${formatMoney(data?.total_amount || 0)}\nElektron chek: ${receiptUrl}`
    try {
      if (navigator.share) {
        navigator.share({
          title: `Chek #${data?.code}`,
          text,
          url: receiptUrl,
        })
        return
      }
      navigator.clipboard.writeText(receiptUrl)
      alert('Chek havolasi nusxalandi!')
    } catch {
      // User cancelled
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Elektron chek"
      size="md"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <div className="flex-1" />
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="secondary" onClick={onClose}>
              Yopish
            </Button>
            <Button onClick={handleShare}>
              Chek havolasini jo'natish
            </Button>
          </div>
        </div>
      }
    >
      {isLoading ? (
        <div className="flex justify-center py-8">
          <Spinner label="Chek yuklanmoqda..." />
        </div>
      ) : error || !data ? (
        <div className="text-center py-8">
          <p className="text-sm text-[var(--color-danger)]">
            {error ? extractErrorMessage(error) : 'Chek topilmadi'}
          </p>
        </div>
      ) : (
        <div className="max-h-[70vh] overflow-y-auto space-y-4">
          {/* Header */}
          <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-primary-soft)] px-4 py-4 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--color-accent)]">
              Elektron chek
            </p>
            <h2 className="font-display mt-1 text-xl font-bold text-[var(--color-ink)]">
              {data.company_name}
            </h2>
            {data.company_address ? (
              <p className="mt-1 text-xs text-[var(--color-muted)]">
                {data.company_address}
              </p>
            ) : null}
            {data.company_phone ? (
              <p className="text-xs text-[var(--color-muted)]">
                {data.company_phone}
              </p>
            ) : null}
          </div>

          {/* Meta */}
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--color-muted)]">Raqam</span>
              <span className="font-semibold text-[var(--color-ink)]">
                #{data.code}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--color-muted)]">Sana</span>
              <span>{formatDateTime(data.created_at)}</span>
            </div>
            {data.client_name ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--color-muted)]">Mijoz</span>
                <span className="font-medium">{data.client_name}</span>
              </div>
            ) : null}
            {data.client_phone ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--color-muted)]">Telefon</span>
                <span className="font-medium">{data.client_phone}</span>
              </div>
            ) : null}
            {data.brigade_name ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--color-muted)]">Brigada</span>
                <span className="font-medium">{data.brigade_name}</span>
              </div>
            ) : null}
            {data.status ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--color-muted)]">Holat</span>
                <Badge tone="info">{data.status}</Badge>
              </div>
            ) : null}
            {data.style_name ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--color-muted)]">Fason</span>
                <span>{data.style_name}</span>
              </div>
            ) : null}
            {data.measurements ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--color-muted)]">O&apos;lchov</span>
                <span>{data.measurements} m</span>
              </div>
            ) : null}
            {data.payment_type ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--color-muted)]">To&apos;lov usuli</span>
                <Badge tone={data.payment_type === 'nasiya' ? 'warning' : 'info'}>
                  {PAYMENT_LABELS[data.payment_type] ?? data.payment_type}
                </Badge>
              </div>
            ) : null}
          </div>

          {/* Items */}
          {data.items.length > 0 ? (
            <div className="border-t border-dashed border-[var(--color-border)] pt-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                Mahsulotlar
              </p>
              <ul className="space-y-2">
                {data.items.map((item, idx) => (
                  <li
                    key={`${item.name}-${idx}`}
                    className="flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--color-ink)]">
                        {item.name}
                      </p>
                      <p className="text-xs text-[var(--color-muted)]">
                        {formatQty(item.qty, item.unit)} ×{' '}
                        {formatMoney(item.unit_price)}
                      </p>
                    </div>
                    <span className="shrink-0 font-medium">
                      {formatMoney(item.total)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Payments */}
          {data.payments.length > 0 ? (
            <div className="border-t border-dashed border-[var(--color-border)] pt-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                To&apos;lovlar
              </p>
              <ul className="space-y-2">
                {data.payments.map((payment) => (
                  <li
                    key={payment.id}
                    className="flex items-start justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--color-ink)]">
                        {PAYMENT_KIND_LABELS[payment.payment_kind] ?? payment.payment_kind}
                      </p>
                      <p className="text-xs text-[var(--color-muted)]">
                        {PAYMENT_LABELS[payment.payment_method] ?? payment.payment_method}
                        {payment.notes ? ` · ${payment.notes}` : ''}
                      </p>
                    </div>
                    <span className="shrink-0 font-medium text-emerald-700">
                      {formatMoney(payment.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Totals */}
          <div className="space-y-1.5 border-t border-dashed border-[var(--color-border)] pt-3">
            <div className="flex items-center justify-between text-base font-bold text-[var(--color-ink)]">
              <span>Jami</span>
              <span>{formatMoney(data.total_amount)}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-[var(--color-muted)]">Avans</span>
              <span className="font-medium">{formatMoney(data.advance_amount)}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-[var(--color-muted)]">To&apos;landi</span>
              <span className="font-medium text-emerald-700">
                {formatMoney(data.paid_amount)}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-[var(--color-muted)]">Qoldiq qarz</span>
              <Badge tone={data.debt_amount > 0 ? 'warning' : 'success'}>
                {formatMoney(data.debt_amount)}
              </Badge>
            </div>
            {data.total_client_debt > data.debt_amount ? (
              <div className="flex items-center justify-between text-sm">
                <span className="text-[var(--color-muted)]">Jami qarz (boshqa buyurtmalar)</span>
                <Badge tone="danger">
                  {formatMoney(data.total_client_debt)}
                </Badge>
              </div>
            ) : null}
          </div>

          {/* Open Debts */}
          {data.open_debts.length > 0 ? (
            <div className="border-t border-dashed border-[var(--color-border)] pt-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                Qarzlar ro&apos;yxati
              </p>
              <ul className="space-y-2">
                {data.open_debts.map((debt) => (
                  <li
                    key={debt.id}
                    className={`rounded-lg border px-3 py-2 text-sm ${
                      debt.is_current
                        ? 'border-[var(--color-accent)] bg-[var(--color-primary-soft)]'
                        : 'border-[var(--color-border)] bg-[var(--color-surface-muted)]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-[var(--color-ink)]">
                          {debt.order_number ? `#${debt.order_number}` : 'Boshqa qarz'}
                          {debt.is_current && (
                            <Badge tone="info">
                              Hozirgi
                            </Badge>
                          )}
                        </p>
                        {debt.due_date ? (
                          <p className="text-xs text-[var(--color-muted)]">
                            Muddat: {formatDate(debt.due_date)}
                          </p>
                        ) : null}
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-[var(--color-ink)]">
                          {formatMoney(debt.remaining_amount)}
                        </p>
                        <p className="text-xs text-[var(--color-muted)]">
                          Jami: {formatMoney(debt.original_amount)}
                        </p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Notes */}
          {data.notes ? (
            <div className="border-t border-dashed border-[var(--color-border)] pt-3">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                Izoh
              </p>
              <p className="text-sm text-[var(--color-muted)]">{data.notes}</p>
            </div>
          ) : null}

          {/* Footer */}
          {data.footer_note ? (
            <p className="border-t border-dashed border-[var(--color-border)] pt-3 text-center text-xs text-[var(--color-muted)]">
              {data.footer_note}
            </p>
          ) : null}

          {/* Receipt Link */}
          <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-muted)]/50 px-3 py-2">
            <p className="text-xs font-semibold text-[var(--color-muted)]">
              Elektron chek havolasi:
            </p>
            <a
              href={receiptUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="block truncate text-sm font-medium text-[var(--color-accent)] hover:underline"
            >
              {receiptUrl}
            </a>
          </div>
        </div>
      )}
    </Modal>
  )
}
