import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { IconTrash } from './icons'
import {
  createOrderExpense,
  deleteFinanceTransaction,
  fetchOrderFinance,
} from '../api/finance'
import { createPayment } from '../api/orders'
import { extractErrorMessage } from '../api/client'
import { Badge } from './ui/Badge'
import { Button } from './ui/Button'
import { Input } from './ui/Input'
import { MoneyInput } from './ui/MoneyInput'
import { Select } from './ui/Select'
import { Modal } from './ui/Modal'
import { Spinner } from './ui/Spinner'
import { Tabs } from './ui/Tabs'
import {
  formatDateTime,
  formatMoney,
  formatQty,
  parseGroupedNumber,
} from '../utils/format'

const EXPENSE_CATEGORIES = [
  { value: 'brigada', label: 'Brigada / usta haqi' },
  { value: 'material', label: 'Tashqi material' },
  { value: 'transport', label: 'Transport / yetkazish' },
  { value: 'ovqat', label: 'Ovqat / kunlik' },
  { value: 'boshqa', label: 'Boshqa harajat' },
]

const EXPENSE_LABELS: Record<string, string> = Object.fromEntries(
  EXPENSE_CATEGORIES.map((c) => [c.value, c.label]),
)

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: 'Naqd',
  transfer: "O'tkazma",
  card: 'Karta',
}

interface OrderFinanceModalProps {
  orderId: number | null
  orderNumber?: string
  onClose: () => void
}

export function OrderFinanceModal({
  orderId,
  orderNumber,
  onClose,
}: OrderFinanceModalProps) {
  const qc = useQueryClient()
  const [tab, setTab] = useState<'payments' | 'expenses'>('payments')

  // Payment form
  const [payAmountRaw, setPayAmountRaw] = useState('')
  const [payMethod, setPayMethod] = useState<'cash' | 'transfer'>('cash')
  const [payNotes, setPayNotes] = useState('')
  const [payErr, setPayErr] = useState('')

  // Expense form
  const [expAmountRaw, setExpAmountRaw] = useState('')
  const [expCategory, setExpCategory] = useState('brigada')
  const [expDesc, setExpDesc] = useState('')
  const [expErr, setExpErr] = useState('')

  const { data, isLoading, error } = useQuery({
    queryKey: ['finance', 'order', orderId],
    queryFn: () => fetchOrderFinance(orderId!),
    enabled: orderId != null,
  })

  function invalidateAll() {
    qc.invalidateQueries({ queryKey: ['finance'] })
    qc.invalidateQueries({ queryKey: ['orders'] })
    qc.invalidateQueries({ queryKey: ['debts'] })
  }

  const payMutation = useMutation({
    mutationFn: () => {
      if (!data) throw new Error('Buyurtma topilmadi')
      const amount = parseGroupedNumber(payAmountRaw)
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error("To'lov summasini to'g'ri kiriting")
      }
      return createPayment({
        order_id: data.order.id,
        client_id: data.order.client_id ?? undefined,
        amount,
        payment_method: payMethod,
        payment_kind: 'debt_payment',
        notes: payNotes.trim() || undefined,
      })
    },
    onSuccess: () => {
      setPayAmountRaw('')
      setPayNotes('')
      setPayErr('')
      invalidateAll()
    },
    onError: (e) => setPayErr(extractErrorMessage(e)),
  })

  const expMutation = useMutation({
    mutationFn: () => {
      if (!orderId) throw new Error('Buyurtma topilmadi')
      const amount = parseGroupedNumber(expAmountRaw)
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error("Harajat summasini to'g'ri kiriting")
      }
      if (expCategory === 'boshqa' && !expDesc.trim()) {
        throw new Error("Boshqa harajat uchun izoh yozish majburiy")
      }
      return createOrderExpense(orderId, {
        amount,
        category_key: expCategory,
        description: expDesc.trim() || undefined,
      })
    },
    onSuccess: () => {
      setExpAmountRaw('')
      setExpDesc('')
      setExpErr('')
      invalidateAll()
    },
    onError: (e) => setExpErr(extractErrorMessage(e)),
  })

  const deleteExpMutation = useMutation({
    mutationFn: (txId: number) => deleteFinanceTransaction(txId),
    onSuccess: () => invalidateAll(),
  })

  return (
    <Modal
      open={orderId != null}
      onClose={onClose}
      title={`Buyurtma moliyasi ${orderNumber ? `#${orderNumber}` : ''}`}
      size="xl"
      footer={
        <div className="flex w-full justify-end">
          <Button variant="secondary" onClick={onClose}>
            Yopish
          </Button>
        </div>
      }
    >
      {isLoading ? (
        <Spinner label="Moliya ma'lumotlari yuklanmoqda..." />
      ) : error || !data ? (
        <p className="text-sm text-[var(--color-danger)]">
          {error ? extractErrorMessage(error) : "Ma'lumot topilmadi"}
        </p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--color-surface-muted)] px-3.5 py-2.5 text-sm">
            <div>
              <span className="font-semibold text-[var(--color-ink)]">
                #{data.order.order_number}
              </span>
              {data.order.client_name ? (
                <span className="ml-2 text-[var(--color-muted)]">
                  · {data.order.client_name}
                  {data.order.client_phone ? ` (${data.order.client_phone})` : ''}
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[var(--color-muted)]">
                Balansga o&apos;tadigan (foyda):
              </span>
              <Badge tone={data.net_surplus >= 0 ? 'success' : 'danger'}>
                {formatMoney(data.net_surplus)}
              </Badge>
            </div>
          </div>

          <Tabs
            active={tab}
            onChange={(v) => setTab(v as 'payments' | 'expenses')}
            tabs={[
              {
                id: 'payments',
                label: `Mijoz to'lovlari va qarz (${data.payments.length})`,
              },
              {
                id: 'expenses',
                label: `Harajatlar (${data.warehouse_items.length + data.expenses.length})`,
              },
            ]}
          />

          {tab === 'payments' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-2.5 min-[400px]:grid-cols-2 sm:grid-cols-3">
                <div className="rounded-xl border border-[var(--color-border)] bg-white p-3">
                  <p className="text-xs text-[var(--color-muted)]">Umumiy summa</p>
                  <p className="mt-1 font-bold text-[var(--color-ink)]">
                    {formatMoney(data.order.total_amount)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--color-border)] bg-white p-3">
                  <p className="text-xs text-[var(--color-muted)]">Avans</p>
                  <p className="mt-1 font-bold text-[var(--color-ink)]">
                    {formatMoney(data.order.advance_amount)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--color-border)] bg-white p-3">
                  <p className="text-xs text-[var(--color-muted)]">Jami to&apos;langan</p>
                  <p className="mt-1 font-bold text-emerald-700">
                    {formatMoney(data.order.paid_amount)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--color-border)] bg-white p-3">
                  <p className="text-xs text-[var(--color-muted)]">Qoldiq qarz</p>
                  <p
                    className={`mt-1 font-bold ${
                      data.order.debt_amount > 0
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    {formatMoney(data.order.debt_amount)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--color-border)] bg-white p-3">
                  <p className="text-xs text-[var(--color-muted)]">Ombordagi harajat</p>
                  <p className="mt-1 font-bold text-rose-700">
                    {formatMoney(data.warehouse_total)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--color-border)] bg-white p-3">
                  <p className="text-xs text-[var(--color-muted)]">Qancha qoldi (foyda)</p>
                  <p
                    className={`mt-1 font-bold ${
                      data.net_surplus >= 0
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {formatMoney(data.net_surplus)}
                  </p>
                </div>
              </div>

              {data.order.debt_amount > 0 ? (
                <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-3.5">
                  <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                    Mijozdan to&apos;lov qabul qilish
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                    <MoneyInput
                      label="Summa (so'm)"
                      value={payAmountRaw}
                      onValueChange={setPayAmountRaw}
                      placeholder={String(data.order.debt_amount)}
                    />
                    <Select
                      label="Usul"
                      value={payMethod}
                      onChange={(e) =>
                        setPayMethod(e.target.value as 'cash' | 'transfer')
                      }
                    >
                      <option value="cash">Naqd</option>
                      <option value="transfer">O&apos;tkazma</option>
                    </Select>
                    <Input
                      label="Izoh"
                      value={payNotes}
                      onChange={(e) => setPayNotes(e.target.value)}
                      placeholder="Ixtiyoriy"
                    />
                    <div className="flex items-end">
                      <Button
                        className="w-full"
                        loading={payMutation.isPending}
                        onClick={() => payMutation.mutate()}
                      >
                        Qabul qilish
                      </Button>
                    </div>
                  </div>
                  {payErr ? (
                    <p className="mt-2 text-xs text-[var(--color-danger)]">
                      {payErr}
                    </p>
                  ) : null}
                </div>
              ) : null}

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                  To&apos;lovlar tarixi
                </p>
                {data.payments.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[var(--color-border)] p-4 text-center text-sm text-[var(--color-muted)]">
                    Hali to&apos;lovlar kiritilmagan
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-[var(--color-border)] [-webkit-overflow-scrolling:touch]">
                    <table className="w-full min-w-[420px] text-left text-xs sm:text-sm">
                      <thead className="bg-[var(--color-surface-muted)] text-xs uppercase text-[var(--color-muted)]">
                        <tr>
                          <th className="px-3 py-2">Sana</th>
                          <th className="px-3 py-2">Summa</th>
                          <th className="px-3 py-2">Usul</th>
                          <th className="px-3 py-2">Izoh</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-border)]">
                        {data.payments.map((p) => (
                          <tr key={p.id}>
                            <td className="px-3 py-2 text-xs text-[var(--color-muted)]">
                              {formatDateTime(p.created_at)}
                            </td>
                            <td className="px-3 py-2 font-semibold text-emerald-700">
                              +{formatMoney(p.amount)}
                            </td>
                            <td className="px-3 py-2">
                              <Badge tone="info">
                                {PAYMENT_METHOD_LABELS[p.payment_method] ??
                                  p.payment_method}
                              </Badge>
                            </td>
                            <td className="px-3 py-2 text-xs text-[var(--color-muted)]">
                              {p.notes || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-2.5 min-[400px]:grid-cols-2 sm:grid-cols-4">
                <div className="rounded-xl border border-[var(--color-border)] bg-white p-3">
                  <p className="text-xs text-[var(--color-muted)]">Ombor harajati</p>
                  <p className="mt-1 font-bold text-[var(--color-ink)]">
                    {formatMoney(data.warehouse_total)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--color-border)] bg-white p-3">
                  <p className="text-xs text-[var(--color-muted)]">
                    Qo&apos;shimcha harajat
                  </p>
                  <p className="mt-1 font-bold text-[var(--color-ink)]">
                    {formatMoney(data.expenses_total)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--color-border)] bg-white p-3">
                  <p className="text-xs text-[var(--color-muted)]">Jami harajat</p>
                  <p className="mt-1 font-bold text-rose-700">
                    {formatMoney(data.total_cost)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--color-border)] bg-white p-3">
                  <p className="text-xs text-[var(--color-muted)]">
                    Oshib qolgan (tushumdan)
                  </p>
                  <p
                    className={`mt-1 font-bold ${
                      data.net_surplus >= 0
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {formatMoney(data.net_surplus)}
                  </p>
                </div>
              </div>

              {/* Warehouse materials section */}
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                  Ombordan olingan materiallar
                </p>
                {data.warehouse_items.length === 0 ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm text-amber-900">
                    Hali ombordan bu buyurtma uchun material olinmagan.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-[var(--color-border)] [-webkit-overflow-scrolling:touch]">
                    <table className="w-full min-w-[420px] text-left text-xs sm:text-sm">
                      <thead className="bg-[var(--color-surface-muted)] text-xs uppercase text-[var(--color-muted)]">
                        <tr>
                          <th className="px-3 py-2">Mahsulot</th>
                          <th className="px-3 py-2">Miqdor</th>
                          <th className="px-3 py-2">Narx</th>
                          <th className="px-3 py-2">Jami</th>
                          <th className="px-3 py-2">Sana</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-border)]">
                        {data.warehouse_items.map((w) => (
                          <tr key={w.id}>
                            <td className="px-3 py-2 font-medium">
                              {w.item_name}
                            </td>
                            <td className="px-3 py-2">
                              {formatQty(w.total_qty, w.unit)}
                            </td>
                            <td className="px-3 py-2">
                              {formatMoney(w.unit_price)}
                            </td>
                            <td className="px-3 py-2 font-semibold">
                              {formatMoney(w.total_amount)}
                            </td>
                            <td className="px-3 py-2 text-xs text-[var(--color-muted)]">
                              {formatDateTime(w.created_at)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Add extra expense form */}
              <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-3.5">
                <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                  Buyurtmaga harajat yozish
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                  <Select
                    label="Kategoriya"
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value)}
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                  <MoneyInput
                    label="Summa (so'm)"
                    value={expAmountRaw}
                    onValueChange={setExpAmountRaw}
                    placeholder="250 000"
                  />
                  <Input
                    label={
                      expCategory === 'boshqa' ? 'Nima uchun? *' : 'Izoh'
                    }
                    value={expDesc}
                    onChange={(e) => setExpDesc(e.target.value)}
                    placeholder={
                      expCategory === 'boshqa'
                        ? 'Harajat nomini yozing (majburiy)'
                        : 'Masalan: usta haqi'
                    }
                    required={expCategory === 'boshqa'}
                  />
                  <div className="flex items-end">
                    <Button
                      className="w-full"
                      loading={expMutation.isPending}
                      onClick={() => expMutation.mutate()}
                    >
                      Harajat qo&apos;shish
                    </Button>
                  </div>
                </div>
                {expErr ? (
                  <p className="mt-2 text-xs text-[var(--color-danger)]">
                    {expErr}
                  </p>
                ) : null}
              </div>

              {/* Manual expenses list */}
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                  Qo&apos;shimcha harajatlar
                </p>
                {data.expenses.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[var(--color-border)] p-4 text-center text-sm text-[var(--color-muted)]">
                    Qo&apos;shimcha harajatlar kiritilmagan
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-[var(--color-border)] [-webkit-overflow-scrolling:touch]">
                    <table className="w-full min-w-[420px] text-left text-xs sm:text-sm">
                      <thead className="bg-[var(--color-surface-muted)] text-xs uppercase text-[var(--color-muted)]">
                        <tr>
                          <th className="px-3 py-2">Sana</th>
                          <th className="px-3 py-2">Kategoriya</th>
                          <th className="px-3 py-2">Summa</th>
                          <th className="px-3 py-2">Izoh</th>
                          <th className="px-3 py-2 text-right">Amal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-border)]">
                        {data.expenses.map((e) => (
                          <tr key={e.id}>
                            <td className="px-3 py-2 text-xs text-[var(--color-muted)]">
                              {formatDateTime(e.created_at)}
                            </td>
                            <td className="px-3 py-2">
                              <Badge tone="default">
                                {EXPENSE_LABELS[e.category_key] ?? e.category_key}
                              </Badge>
                            </td>
                            <td className="px-3 py-2 font-semibold text-rose-700">
                              -{formatMoney(e.amount)}
                            </td>
                            <td className="px-3 py-2 text-xs text-[var(--color-muted)]">
                              {e.description || '—'}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <button
                                type="button"
                                title="O'chirish"
                                onClick={() => deleteExpMutation.mutate(e.id)}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--color-muted)] hover:bg-red-50 hover:text-[var(--color-danger)]"
                              >
                                <IconTrash size={15} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
