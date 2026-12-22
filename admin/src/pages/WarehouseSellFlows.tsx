import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState, type ReactNode } from 'react'
import { fetchOrders } from '../api/orders'
import { extractErrorMessage } from '../api/client'
import {
  createDirectSale,
  fetchStockMovements,
  fetchWarehouseItems,
} from '../api/warehouse'
import { IconSearch, IconTrash } from '../components/icons'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { IconButton } from '../components/ui/IconButton'
import { Input } from '../components/ui/Input'
import { PhoneInput } from '../components/ui/PhoneInput'
import { MoneyInput } from '../components/ui/MoneyInput'
import { Spinner } from '../components/ui/Spinner'
import {
  formatDateTime,
  formatMoney,
  formatQty,
} from '../utils/format'
import type { NakladnoyData, Order, StockMovement, WarehouseItem } from '../types'

type CartLine = {
  key: string
  item: WarehouseItem
  qty: string
  unit_price: string
}

type HistoryFilter = 'all' | 'walk_in' | 'order'

type HistoryGroup = {
  key: string
  kind: 'walk_in' | 'order'
  title: string
  subtitle: string
  receipt_number: string
  latestAt: string
  total: number
  paid: number
  debt: number
  payment_type: string | null
  client_name: string
  client_phone?: string
  notes?: string
  lines: StockMovement[]
}

const PAYMENTS = [
  { value: 'cash', label: 'Naqd' },
  { value: 'transfer', label: "O'tkazma" },
  { value: 'nasiya', label: 'Nasiya' },
] as const

function paymentLabel(type: string | null | undefined): string {
  return PAYMENTS.find((p) => p.value === type)?.label ?? type ?? '—'
}

function cartTotalOf(cart: CartLine[]): number {
  return cart.reduce((sum, line) => {
    const qty = Number(String(line.qty).replace(',', '.')) || 0
    const price = Number(line.unit_price) || 0
    return sum + Math.round(qty * price)
  }, 0)
}

function addItemToCart(cart: CartLine[], item: WarehouseItem): CartLine[] {
  const existing = cart.find((l) => l.item.id === item.id)
  if (existing) {
    const nextQty =
      (Number(String(existing.qty).replace(',', '.')) || 0) + 1
    return cart.map((l) =>
      l.key === existing.key ? { ...l, qty: String(nextQty) } : l,
    )
  }
  return [
    ...cart,
    {
      key: `${item.id}-${Date.now()}`,
      item,
      qty: '',
      unit_price: String(Math.round(Number(item.sell_price) || 0)),
    },
  ]
}

function PaymentButtons({
  value,
  onChange,
}: {
  value: string
  onChange: (v: string) => void
}) {
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {PAYMENTS.map((p) => {
        const active = value === p.value
        return (
          <button
            key={p.value}
            type="button"
            onClick={() => onChange(p.value)}
            className={`rounded-xl border-2 px-2 py-2 text-xs font-semibold sm:text-sm ${
              active
                ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
                : 'border-[var(--color-border)] bg-white text-[var(--color-ink)]'
            }`}
          >
            {p.label}
          </button>
        )
      })}
    </div>
  )
}

function CompactPaymentBlock({
  paymentType,
  onPaymentType,
  isNasiya,
  paidManual,
  paidRaw,
  total,
  debtAmount,
  onPaidChange,
  onPaidReset,
  notes,
  onNotes,
  showNotes,
  onToggleNotes,
  formError,
  submitLabel,
  submitDisabled,
  submitLoading,
  onSubmit,
  extra,
}: {
  paymentType: string
  onPaymentType: (v: string) => void
  isNasiya: boolean
  paidManual: boolean
  paidRaw: string
  total: number
  debtAmount: number
  onPaidChange: (raw: string) => void
  onPaidReset: () => void
  notes: string
  onNotes: (v: string) => void
  showNotes: boolean
  onToggleNotes: () => void
  formError: string
  submitLabel: string
  submitDisabled: boolean
  submitLoading: boolean
  onSubmit: () => void
  extra?: ReactNode
}) {
  return (
    <div className="space-y-3">
      <div>
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
          To‘lov
        </p>
        <PaymentButtons value={paymentType} onChange={onPaymentType} />
      </div>

      {isNasiya ? (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Nasiya: to‘lov 0 · qarz {formatMoney(total)}
        </p>
      ) : (
        <div className="space-y-1.5">
          <MoneyInput
            label="Qabul qilingan pul"
            value={paidManual ? paidRaw : String(total || '')}
            onValueChange={onPaidChange}
          />
          {paidManual ? (
            <button
              type="button"
              className="text-xs text-[var(--color-accent)]"
              onClick={onPaidReset}
            >
              To‘liq summaga qaytarish
            </button>
          ) : null}
          {debtAmount > 0 ? (
            <p className="text-xs text-amber-800">
              Qarz qoladi: {formatMoney(debtAmount)}
            </p>
          ) : null}
        </div>
      )}

      {extra}

      <button
        type="button"
        className="text-xs text-[var(--color-muted)] underline"
        onClick={onToggleNotes}
      >
        {showNotes ? 'Kamroq' : 'Izoh qo‘shish'}
      </button>
      {showNotes ? (
        <Input
          label="Izoh"
          value={notes}
          onChange={(e) => onNotes(e.target.value)}
        />
      ) : null}

      {formError ? (
        <p className="text-sm text-[var(--color-danger)]">{formError}</p>
      ) : null}

      <Button
        className="w-full"
        loading={submitLoading}
        disabled={submitDisabled}
        onClick={onSubmit}
      >
        {submitLabel}
      </Button>
    </div>
  )
}

export function WalkInFlow({
  onSold,
}: {
  onSold: (data: NakladnoyData) => void
}) {
  const qc = useQueryClient()
  const [cart, setCart] = useState<CartLine[]>([])
  const [q, setQ] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [paymentType, setPaymentType] = useState('cash')
  const [paidRaw, setPaidRaw] = useState('')
  const [paidManual, setPaidManual] = useState(false)
  const [showMore, setShowMore] = useState(false)
  const [notes, setNotes] = useState('')
  const [formError, setFormError] = useState('')

  const isNasiya = paymentType === 'nasiya'
  const customerReady =
    customerName.trim().length > 0 && customerPhone.trim().length > 0
  const nasiyaBlocked = isNasiya && !customerReady
  const total = cartTotalOf(cart)
  const paidAmount = isNasiya
    ? Number(paidRaw) || 0
    : paidManual
      ? Number(paidRaw) || 0
      : total
  const debtAmount = Math.max(0, total - paidAmount)

  const { data: items, isLoading } = useQuery({
    queryKey: ['warehouse', 'items'],
    queryFn: fetchWarehouseItems,
  })
  const activeItems = useMemo(
    () => (items ?? []).filter((i) => i.is_active && Number(i.stock_qty) > 0),
    [items],
  )
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return activeItems
    return activeItems.filter((i) => i.name.toLowerCase().includes(s))
  }, [activeItems, q])

  const mut = useMutation({
    mutationFn: async () => {
      if (cart.length === 0) throw new Error('Mahsulot tanlang')
      if (isNasiya && !customerReady) {
        throw new Error('Nasiya uchun mijoz ismi va telefoni kerak')
      }
      const lines = cart.map((line) => {
        const qty = Number(String(line.qty).replace(',', '.')) || 0
        const unit_price = Number(line.unit_price) || 0
        if (qty <= 0) throw new Error(`${line.item.name}: miqdor noto‘g‘ri`)
        if (qty > Number(line.item.stock_qty)) {
          throw new Error(
            `${line.item.name}: zaxira yetarli emas (bor ${line.item.stock_qty})`,
          )
        }
        return {
          item_id: line.item.id,
          qty,
          unit_price,
          line_total: Math.round(qty * unit_price),
        }
      })
      return createDirectSale({
        lines,
        customer_name: customerName.trim() || undefined,
        customer_phone: customerPhone.trim() || undefined,
        payment_type: paymentType,
        paid_amount: paidAmount,
        notes: notes.trim() || undefined,
      })
    },
    onSuccess: (res) => {
      const soldCart = cart
      onSold({
        receipt_number: res.receipt_number,
        date: new Date().toISOString(),
        client_name:
          res.customer_name?.trim() ||
          customerName.trim() ||
          'Do‘kon mijoz',
        client_phone:
          res.customer_phone?.trim() || customerPhone.trim() || undefined,
        items: res.movements.map((m) => {
          const fromCart = soldCart.find((l) => l.item.id === m.item_id)
          const it =
            fromCart?.item ?? activeItems.find((i) => i.id === m.item_id)
          return {
            name: it?.name ?? `Mahsulot #${m.item_id}`,
            qty: m.total_qty,
            unit: it?.unit ?? 'dona',
            unit_price: m.unit_price,
            total: m.total_amount,
          }
        }),
        total_amount: res.total_amount,
        paid_amount: res.paid_amount,
        debt_amount: res.debt_amount,
        notes: notes.trim() || undefined,
      })
      setCart([])
      setCustomerName('')
      setCustomerPhone('')
      setPaymentType('cash')
      setPaidRaw('')
      setPaidManual(false)
      setNotes('')
      setShowMore(false)
      void qc.invalidateQueries({ queryKey: ['warehouse'] })
      void qc.invalidateQueries({ queryKey: ['debts'] })
      void qc.invalidateQueries({ queryKey: ['clients'] })
    },
    onError: (err) => setFormError(extractErrorMessage(err)),
  })

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,360px)] lg:items-stretch">
      <section className="min-w-0 space-y-3 rounded-2xl border border-[var(--color-border)] bg-white p-3 sm:p-4">
        <div className="relative">
          <IconSearch
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)]"
          />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Mahsulot qidirish..."
            className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-muted)] py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[var(--color-accent)]"
          />
        </div>
        {isLoading ? (
          <Spinner label="Mahsulotlar..." />
        ) : filtered.length === 0 ? (
          <EmptyState title="Mahsulot topilmadi" />
        ) : (
          <ul className="grid max-h-[min(28rem,50dvh)] gap-2 overflow-y-auto sm:grid-cols-2">
            {filtered.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    setCart((prev) => addItemToCart(prev, item))
                    setFormError('')
                  }}
                  className="flex w-full flex-col rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-muted)]/80 px-3 py-2.5 text-left transition hover:border-[var(--color-accent)] hover:bg-[var(--color-accent-soft)]/40"
                >
                  <span className="truncate text-sm font-semibold">
                    {item.name}
                  </span>
                  <span className="mt-0.5 text-xs text-[var(--color-muted)]">
                    {formatQty(item.stock_qty, item.unit)} ·{' '}
                    {formatMoney(item.sell_price)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <aside className="flex min-h-0 flex-col rounded-2xl border border-[var(--color-border)] bg-white">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--color-border)] px-4 py-3">
          <p className="text-sm font-semibold">Savat</p>
          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs font-semibold text-[var(--color-muted)]">
            {cart.length} ta
          </span>
        </div>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3">
          {cart.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--color-muted)]">
              Mahsulot tanlang
            </p>
          ) : (
            cart.map((line) => {
              const qty = Number(String(line.qty).replace(',', '.')) || 0
              const price = Number(line.unit_price) || 0
              return (
                <div
                  key={line.key}
                  className="space-y-2 rounded-xl border border-[var(--color-border)] px-3 py-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 truncate text-sm font-semibold">
                      {line.item.name}
                    </p>
                    <IconButton
                      label="O‘chirish"
                      tone="danger"
                      onClick={() =>
                        setCart((prev) =>
                          prev.filter((l) => l.key !== line.key),
                        )
                      }
                    >
                      <IconTrash size={15} />
                    </IconButton>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      label="Miqdor"
                      type="number"
                      step="0.01"
                      min={0}
                      value={line.qty}
                      onChange={(e) =>
                        setCart((prev) =>
                          prev.map((l) =>
                            l.key === line.key
                              ? { ...l, qty: e.target.value }
                              : l,
                          ),
                        )
                      }
                    />
                    <MoneyInput
                      label="Narx"
                      value={line.unit_price}
                      onValueChange={(raw) =>
                        setCart((prev) =>
                          prev.map((l) =>
                            l.key === line.key
                              ? { ...l, unit_price: raw }
                              : l,
                          ),
                        )
                      }
                    />
                  </div>
                  <p className="text-right text-xs font-medium text-[var(--color-accent)]">
                    {formatMoney(Math.round(qty * price))}
                  </p>
                </div>
              )
            })
          )}
        </div>
        <div className="mt-auto shrink-0 space-y-3 border-t border-[var(--color-border)] bg-[var(--color-surface-muted)]/80 px-4 py-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
              Jami
            </p>
            <p className="font-display text-xl font-bold leading-tight">
              {formatMoney(total)}
            </p>
          </div>
          <CompactPaymentBlock
            paymentType={paymentType}
            onPaymentType={(v) => {
              setPaymentType(v)
              if (v === 'nasiya') {
                setPaidManual(false)
                setPaidRaw('')
              }
            }}
            isNasiya={isNasiya}
            paidManual={paidManual}
            paidRaw={paidRaw}
            total={total}
            debtAmount={debtAmount}
            onPaidChange={(raw) => {
              setPaidManual(true)
              setPaidRaw(raw)
            }}
            onPaidReset={() => {
              setPaidManual(false)
              setPaidRaw('')
            }}
            notes={notes}
            onNotes={setNotes}
            showNotes={showMore}
            onToggleNotes={() => setShowMore((v) => !v)}
            formError={formError}
            submitLabel={`Sotuvni saqlash · ${formatMoney(total)}`}
            submitDisabled={cart.length === 0 || nasiyaBlocked}
            submitLoading={mut.isPending}
            onSubmit={() => {
              setFormError('')
              mut.mutate()
            }}
            extra={
              isNasiya ? (
                <div className="grid gap-2">
                  <Input
                    label="Ism"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="F.I.Sh."
                  />
                  <PhoneInput
                    label="Telefon"
                    value={customerPhone}
                    onChange={setCustomerPhone}
                  />
                  <MoneyInput
                    label="Boshlang'ich to'lov"
                    placeholder="0"
                    value={paidRaw}
                    onValueChange={(raw) => {
                      setPaidManual(true)
                      setPaidRaw(raw)
                    }}
                  />
                </div>
              ) : showMore || customerName || customerPhone ? (
                <div className="grid gap-2">
                  <Input
                    label="Ism"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                  />
                  <Input
                    label="Telefon"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                  />
                </div>
              ) : (
                <button
                  type="button"
                  className="text-left text-xs text-[var(--color-accent)]"
                  onClick={() => setShowMore(true)}
                >
                  + Mijoz (ixtiyoriy)
                </button>
              )
            }
          />
        </div>
      </aside>
    </div>
  )
}

function historyGroupToNakladnoy(
  g: HistoryGroup,
  itemById: Map<number, WarehouseItem>,
): NakladnoyData {
  return {
    receipt_number: g.receipt_number,
    date: g.latestAt,
    client_name: g.client_name,
    client_phone: g.client_phone,
    items: g.lines.map((m) => {
      const it = itemById.get(m.item_id) ?? m.item
      return {
        name: it?.name ?? `Mahsulot #${m.item_id}`,
        qty: m.total_qty,
        unit: it?.unit ?? 'dona',
        unit_price: m.unit_price,
        total: m.total_amount,
      }
    }),
    total_amount: g.total,
    paid_amount: g.paid,
    debt_amount: g.debt,
    notes: g.notes,
  }
}

function groupSales(
  moves: StockMovement[],
  kind: 'walk_in' | 'order',
  orderById: Map<number, Order>,
): HistoryGroup[] {
  const map = new Map<string, HistoryGroup>()
  for (const m of moves) {
    const key = m.receipt_number || `m-${m.id}`
    const existing = map.get(key)
    if (existing) {
      existing.lines.push(m)
      existing.total += Number(m.total_amount) || 0
      existing.paid += Number(m.paid_amount) || 0
      existing.debt += Number(m.debt_amount) || 0
      if (String(m.created_at) > existing.latestAt) {
        existing.latestAt = m.created_at
      }
      continue
    }
    const order = m.order_id != null ? orderById.get(m.order_id) : undefined
    const clientName =
      kind === 'order'
        ? order?.client_name ||
          order?.client?.full_name ||
          m.figure_or_cut_spec ||
          `Buyurtma #${m.order_id}`
        : m.figure_or_cut_spec || 'Do‘kon mijoz'
    map.set(key, {
      key,
      kind,
      title: clientName,
      subtitle:
        kind === 'order'
          ? `Buyurtma #${order?.order_number ?? m.order_id ?? '—'}`
          : paymentLabel(m.payment_type),
      receipt_number: m.receipt_number || key,
      latestAt: m.created_at,
      total: Number(m.total_amount) || 0,
      paid: Number(m.paid_amount) || 0,
      debt: Number(m.debt_amount) || 0,
      payment_type: m.payment_type,
      client_name: clientName,
      client_phone: order?.client_phone ?? order?.client?.phone ?? undefined,
      notes: m.notes ?? undefined,
      lines: [m],
    })
  }
  return [...map.values()].sort((a, b) =>
    String(b.latestAt).localeCompare(String(a.latestAt)),
  )
}

export function HistoryFlow({
  onPrintChek,
}: {
  onPrintChek: (data: NakladnoyData) => void
}) {
  const [filter, setFilter] = useState<HistoryFilter>('all')

  const { data: items } = useQuery({
    queryKey: ['warehouse', 'items'],
    queryFn: fetchWarehouseItems,
  })
  const { data: orders } = useQuery({
    queryKey: ['orders', 'all-brief'],
    queryFn: () => fetchOrders({ limit: 200 }),
  })
  const {
    data: saleMoves,
    isLoading: saleLoading,
    error: saleError,
  } = useQuery({
    queryKey: ['warehouse', 'movements', 'out_direct_sale'],
    queryFn: () =>
      fetchStockMovements({ movement_type: 'out_direct_sale', limit: 150 }),
  })
  const {
    data: orderMoves,
    isLoading: orderLoading,
    error: orderError,
  } = useQuery({
    queryKey: ['warehouse', 'movements', 'out_order'],
    queryFn: () =>
      fetchStockMovements({ movement_type: 'out_order', limit: 150 }),
  })

  const itemById = useMemo(() => {
    const map = new Map<number, WarehouseItem>()
    for (const it of items ?? []) map.set(it.id, it)
    return map
  }, [items])

  const orderById = useMemo(() => {
    const map = new Map<number, Order>()
    for (const o of orders ?? []) map.set(o.id, o)
    return map
  }, [orders])

  const groups = useMemo(() => {
    const walk = groupSales(saleMoves ?? [], 'walk_in', orderById)
    const ord = groupSales(orderMoves ?? [], 'order', orderById)
    const all = [...walk, ...ord].sort((a, b) =>
      String(b.latestAt).localeCompare(String(a.latestAt)),
    )
    if (filter === 'walk_in') return walk
    if (filter === 'order') return ord
    return all
  }, [saleMoves, orderMoves, orderById, filter])

  const loading = saleLoading || orderLoading
  const error = saleError || orderError

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            { id: 'all', label: 'Barchasi' },
            { id: 'walk_in', label: 'Do‘kon' },
            { id: 'order', label: 'Buyurtma' },
          ] as const
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`rounded-xl border-2 px-2 py-2.5 text-sm font-semibold ${
              filter === f.id
                ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
                : 'border-[var(--color-border)] bg-white'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <Spinner />
      ) : error ? (
        <p className="text-[var(--color-danger)]">
          {extractErrorMessage(error)}
        </p>
      ) : groups.length === 0 ? (
        <EmptyState title="Sotuv tarixi bo‘sh" />
      ) : (
        <ul className="space-y-3">
          {groups.map((g) => (
            <li
              key={g.key}
              className="rounded-2xl border border-[var(--color-border)] bg-white p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-display text-base font-bold">{g.title}</p>
                  <p className="text-xs text-[var(--color-muted)]">
                    {g.subtitle} · {formatDateTime(g.latestAt)}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                    Chek: {g.receipt_number}
                  </p>
                </div>
                <p className="font-display text-lg font-bold text-[var(--color-accent)]">
                  {formatMoney(g.total)}
                </p>
              </div>
              <ul className="mt-3 space-y-1.5 border-t border-[var(--color-border)] pt-3">
                {g.lines.map((line) => {
                  const it = itemById.get(line.item_id) ?? line.item
                  return (
                    <li
                      key={line.id}
                      className="flex items-center justify-between gap-2 text-sm"
                    >
                      <span className="min-w-0 truncate">
                        {it?.name ?? `#${line.item_id}`}
                        <span className="text-[var(--color-muted)]">
                          {' '}
                          · {formatQty(line.total_qty, it?.unit ?? 'dona')}
                        </span>
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {formatMoney(line.total_amount)}
                      </span>
                    </li>
                  )
                })}
              </ul>
              <div className="mt-3 flex justify-end border-t border-[var(--color-border)] pt-3">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    onPrintChek(historyGroupToNakladnoy(g, itemById))
                  }
                >
                  Chekni ko‘rish
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
