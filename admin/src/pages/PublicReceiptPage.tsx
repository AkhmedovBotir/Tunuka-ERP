import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { apiRequest, extractErrorMessage } from '../api/client'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Spinner } from '../components/ui/Spinner'
import { formatDate, formatDateTime, formatMoney, formatQty } from '../utils/format'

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
  style_name: string | null
  measurements: string | null
  payment_type: string | null
  total_amount: number
  paid_amount: number
  debt_amount: number
  total_client_debt: number
  notes: string | null
  items: PublicReceiptLine[]
  open_debts: PublicReceiptDebt[]
}

const PAYMENT_LABELS: Record<string, string> = {
  cash: 'Naqd',
  transfer: "O'tkazma",
  nasiya: 'Nasiya',
}

export function PublicReceiptPage() {
  const { code = '' } = useParams()

  const { data, isLoading, error } = useQuery({
    queryKey: ['public-receipt', code],
    queryFn: () =>
      apiRequest<PublicReceipt>(
        `/public/receipt/${encodeURIComponent(code)}`,
        { skipAuth: true },
      ),
    enabled: Boolean(code),
    retry: false,
  })

  return (
    <div className="min-h-svh bg-stone-100 px-3 py-6 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-md">
        {isLoading ? (
          <div className="rounded-2xl bg-white p-8 shadow-sm">
            <Spinner label="Elektron chek yuklanmoqda..." />
          </div>
        ) : error || !data ? (
          <div className="rounded-2xl bg-white p-8 text-center shadow-sm">
            <p className="font-display text-lg font-bold text-[var(--color-ink)]">
              Chek topilmadi
            </p>
            <p className="mt-1 text-sm text-[var(--color-muted)]">
              {error ? extractErrorMessage(error) : `Raqam: ${code}`}
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-[var(--color-border)] bg-white shadow-sm">
            <div className="border-b border-dashed border-[var(--color-border)] bg-[var(--color-primary-soft)] px-5 py-5 text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--color-accent)]">
                Elektron chek
              </p>
              <h1 className="font-display mt-1 text-xl font-bold text-[var(--color-ink)]">
                {data.company_name}
              </h1>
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

            <div className="space-y-4 px-5 py-5 text-sm">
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

              <div className="space-y-1.5 border-t border-dashed border-[var(--color-border)] pt-3">
                <div className="flex items-center justify-between text-base font-bold text-[var(--color-ink)]">
                  <span>Jami</span>
                  <span>{formatMoney(data.total_amount)}</span>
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

              {data.footer_note ? (
                <p className="border-t border-dashed border-[var(--color-border)] pt-3 text-center text-xs text-[var(--color-muted)]">
                  {data.footer_note}
                </p>
              ) : null}

              <div className="pt-2 print:hidden">
                <Button
                  variant="secondary"
                  className="w-full"
                  onClick={() => window.print()}
                >
                  Chop etish / PDF saqlash
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
