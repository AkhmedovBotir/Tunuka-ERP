import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import {
  createDirectSale,
  fetchStockMovements,
  fetchWarehouseItems,
} from '../api/warehouse'
import { extractErrorMessage } from '../api/client'
import { IconSearch, IconTrash } from '../components/icons'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { IconButton } from '../components/ui/IconButton'
import { Input } from '../components/ui/Input'
import { MoneyInput } from '../components/ui/MoneyInput'
import { Select } from '../components/ui/Select'
import { Spinner } from '../components/ui/Spinner'
import { Tabs } from '../components/ui/Tabs'
import { formatDateTime, formatMoney, formatQty } from '../utils/format'
import type { StockMovement, WarehouseItem } from '../types'

type CartLine = {
  key: string
  item: WarehouseItem
  qty: string
  unit_price: string
}

const PAYMENT_OPTIONS = [
  { value: 'cash', label: 'Naqd' },
  { value: 'transfer', label: "O'tkazma" },
  { value: 'nasiya', label: 'Nasiya' },
]

function paymentLabel(type: string | null | undefined): string {
  return PAYMENT_OPTIONS.find((p) => p.value === type)?.label ?? type ?? '—'
}

export function WarehousePosPage() {
  const [tab, setTab] = useState<'pos' | 'history'>('pos')

  return (
    <div className="-mx-1 space-y-4 sm:-mx-0">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--color-accent)]">
            Ombor · Kassa
          </p>
          <h1 className="font-display text-2xl font-bold text-[var(--color-ink)]">
            Sotuv
          </h1>
        </div>
        <Tabs
          tabs={[
            { id: 'pos', label: 'Kassa' },
            { id: 'history', label: 'Tarix' },
          ]}
          active={tab}
          onChange={(id) => setTab(id as 'pos' | 'history')}
        />
      </div>
      {tab === 'pos' ? <PosTerminal /> : <PosHistory />}
    </div>
  )
}

function PosTerminal() {
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState<CartLine[]>([])
  const [withCustomer, setWithCustomer] = useState(false)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [paymentType, setPaymentType] = useState('cash')
  const [paidRaw, setPaidRaw] = useState('')
  const [paidManual, setPaidManual] = useState(false)
  const [notes, setNotes] = useState('')
  const [formError, setFormError] = useState('')
  const [lastReceipt, setLastReceipt] = useState<string | null>(null)

  const isNasiya = paymentType === 'nasiya'
  const showCustomer = withCustomer || isNasiya
  const customerReady =
    customerName.trim().length > 0 && customerPhone.trim().length > 0
  const nasiyaBlocked = isNasiya && !customerReady

  const { data: items, isLoading } = useQuery({
    queryKey: ['warehouse', 'items'],
    queryFn: fetchWarehouseItems,
  })

  const activeItems = useMemo(
    () => (items ?? []).filter((i) => i.is_active && Number(i.stock_qty) > 0),
    [items],
  )

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    if (!term) return activeItems
    return activeItems.filter(
      (i) =>
        i.name.toLowerCase().includes(term) ||
        i.category.toLowerCase().includes(term),
    )
  }, [activeItems, search])

  const cartTotal = useMemo(() => {
    return cart.reduce((sum, line) => {
      const qty = Number(String(line.qty).replace(',', '.')) || 0
      const price = Number(line.unit_price) || 0
      return sum + Math.round(qty * price)
    }, 0)
  }, [cart])

  const cartCount = cart.reduce(
    (n, line) => n + (Number(String(line.qty).replace(',', '.')) || 0),
    0,
  )

  const paidAmount = isNasiya
    ? 0
    : paidManual
      ? Number(paidRaw) || 0
      : cartTotal
  const debtAmount = Math.max(0, cartTotal - paidAmount)

  function addToCart(item: WarehouseItem) {
    setCart((prev) => {
      const existing = prev.find((l) => l.item.id === item.id)
      if (existing) {
        const nextQty =
          (Number(String(existing.qty).replace(',', '.')) || 0) + 1
        const max = Number(item.stock_qty) || 0
        return prev.map((l) =>
          l.key === existing.key
            ? { ...l, qty: String(Math.min(nextQty, max || nextQty)) }
            : l,
        )
      }
      return [
        ...prev,
        {
          key: `${item.id}-${Date.now()}`,
          item,
          qty: '1',
          unit_price: String(Math.round(Number(item.sell_price) || 0)),
        },
      ]
    })
    setFormError('')
    setLastReceipt(null)
  }

  function updateLine(key: string, patch: Partial<CartLine>) {
    setCart((prev) =>
      prev.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    )
  }

  function removeLine(key: string) {
    setCart((prev) => prev.filter((l) => l.key !== key))
  }

  function resetSale() {
    setCart([])
    setWithCustomer(false)
    setCustomerName('')
    setCustomerPhone('')
    setPaymentType('cash')
    setPaidRaw('')
    setPaidManual(false)
    setNotes('')
    setFormError('')
  }

  const mut = useMutation({
    mutationFn: async () => {
      if (cart.length === 0) throw new Error('Savatchaga mahsulot qo‘shing')
      if (isNasiya && !customerName.trim()) {
        throw new Error('Nasiya uchun mijoz ismini kiriting')
      }
      if (isNasiya && !customerPhone.trim()) {
        throw new Error('Nasiya uchun mijoz telefonini kiriting')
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
        customer_name: showCustomer
          ? customerName.trim() || undefined
          : undefined,
        customer_phone: showCustomer
          ? customerPhone.trim() || undefined
          : undefined,
        payment_type: paymentType,
        paid_amount: paidAmount,
        notes: notes.trim() || undefined,
      })
    },
    onSuccess: (res) => {
      setLastReceipt(res.receipt_number)
      resetSale()
      void qc.invalidateQueries({ queryKey: ['warehouse'] })
      void qc.invalidateQueries({ queryKey: ['debts'] })
      void qc.invalidateQueries({ queryKey: ['clients'] })
    },
    onError: (err) => setFormError(extractErrorMessage(err)),
  })

  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--color-border)] bg-white shadow-sm lg:grid lg:min-h-[72vh] lg:grid-cols-[1fr_360px]">
      {/* Katalog */}
      <section className="flex min-h-0 flex-col border-b border-[var(--color-border)] lg:border-b-0 lg:border-r">
        <div className="flex flex-wrap items-center gap-3 border-b border-[var(--color-border)] bg-[var(--color-primary-soft)]/35 px-4 py-3">
          <div className="relative w-full sm:min-w-[200px] sm:flex-1">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-[var(--color-muted)]">
              <IconSearch size={15} />
            </span>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Mahsulot qidirish..."
              className="w-full rounded-lg border border-[var(--color-border)] bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-soft)]"
            />
          </div>
          <Badge tone="info">{filtered.length} ta</Badge>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
          {isLoading ? (
            <Spinner label="Yuklanmoqda..." />
          ) : filtered.length === 0 ? (
            <EmptyState title="Mahsulot topilmadi" />
          ) : (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
              {filtered.map((item) => {
                const inCart = cart.some((l) => l.item.id === item.id)
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => addToCart(item)}
                      className={`flex h-full w-full flex-col rounded-xl border p-3 text-left transition ${
                        inCart
                          ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
                          : 'border-[var(--color-border)] bg-stone-50/80 hover:border-[var(--color-accent)] hover:bg-white'
                      }`}
                    >
                      <span className="line-clamp-2 text-[13px] font-semibold leading-snug text-[var(--color-ink)]">
                        {item.name}
                      </span>
                      <span className="mt-1 text-[10px] uppercase tracking-wide text-[var(--color-muted)]">
                        {item.category} · {item.unit}
                      </span>
                      <span className="mt-auto pt-2 text-sm font-bold text-[var(--color-accent)]">
                        {formatMoney(item.sell_price)}
                      </span>
                      <span className="text-[11px] text-[var(--color-muted)]">
                        {formatQty(item.stock_qty, item.unit)}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </section>

      {/* Kassa paneli */}
      <aside className="flex min-h-0 flex-col bg-[var(--color-bg)]">
        <div className="bg-[var(--color-primary)] px-4 py-3 text-white">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-white/70">
                Savatcha
              </p>
              <p className="font-display text-2xl font-bold tabular-nums">
                {formatMoney(cartTotal)}
              </p>
            </div>
            <span className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-medium">
              {cart.length} qator · {Math.round(cartCount)}
            </span>
          </div>
          {lastReceipt ? (
            <p className="mt-2 rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-xs text-emerald-100">
              Saqlandi · chek {lastReceipt}
            </p>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
          {cart.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--color-border)] bg-white px-3 py-10 text-center text-sm text-[var(--color-muted)]">
              Mahsulotni bosing — savatchaga tushadi
            </p>
          ) : (
            <ul className="space-y-1.5">
              {cart.map((line) => {
                const qty = Number(String(line.qty).replace(',', '.')) || 0
                const price = Number(line.unit_price) || 0
                const lineTotal = Math.round(qty * price)
                return (
                  <li
                    key={line.key}
                    className="rounded-xl border border-[var(--color-border)] bg-white px-2.5 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-[var(--color-ink)]">
                          {line.item.name}
                        </p>
                        <p className="text-[11px] text-[var(--color-muted)]">
                          {formatMoney(lineTotal)}
                        </p>
                      </div>
                      <IconButton
                        label="O'chirish"
                        tone="danger"
                        onClick={() => removeLine(line.key)}
                      >
                        <IconTrash size={14} />
                      </IconButton>
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      <Input
                        label={`Miqdor (${line.item.unit})`}
                        type="number"
                        step="0.01"
                        min={0}
                        value={line.qty}
                        onChange={(e) =>
                          updateLine(line.key, { qty: e.target.value })
                        }
                      />
                      <MoneyInput
                        label="Narx"
                        value={line.unit_price}
                        onValueChange={(raw) =>
                          updateLine(line.key, { unit_price: raw })
                        }
                      />
                    </div>
                  </li>
                )
              })}
            </ul>
          )}

          <div className="space-y-2 rounded-xl border border-[var(--color-border)] bg-white p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
              To‘lov
            </p>
            <div className="grid gap-2">
              <Select
                label="Usul"
                value={paymentType}
                onChange={(e) => {
                  const next = e.target.value
                  setPaymentType(next)
                  if (next === 'nasiya') {
                    setWithCustomer(true)
                    setPaidManual(false)
                    setPaidRaw('')
                  }
                }}
              >
                {PAYMENT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>

              {showCustomer ? (
                <div
                  className={`space-y-2 rounded-lg border p-2.5 ${
                    nasiyaBlocked
                      ? 'border-amber-300 bg-amber-50/70'
                      : 'border-[var(--color-border)] bg-stone-50/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[var(--color-ink)]">
                      Mijoz{isNasiya ? ' (majburiy)' : ''}
                    </p>
                    {!isNasiya ? (
                      <button
                        type="button"
                        className="text-xs text-[var(--color-accent)]"
                        onClick={() => {
                          setWithCustomer(false)
                          setCustomerName('')
                          setCustomerPhone('')
                        }}
                      >
                        Olib tashlash
                      </button>
                    ) : null}
                  </div>
                  {isNasiya ? (
                    <p className="text-[11px] text-amber-900">
                      Nasiya berish uchun mijoz ismi va telefoni to‘ldirilishi
                      shart.
                    </p>
                  ) : null}
                  <Input
                    label="Ism"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="F.I.Sh."
                    required={isNasiya}
                  />
                  <Input
                    label="Telefon"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+998..."
                    required={isNasiya}
                  />
                </div>
              ) : (
                <button
                  type="button"
                  className="rounded-lg border border-dashed border-[var(--color-border)] px-3 py-2 text-left text-sm text-[var(--color-accent)] hover:border-[var(--color-accent)]"
                  onClick={() => setWithCustomer(true)}
                >
                  + Mijoz qo‘shish
                </button>
              )}

              {isNasiya ? (
                <p className="rounded-lg bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
                  Nasiya: to‘lov 0, qarz {formatMoney(cartTotal)}. Mijoz qarz
                  daftariga yoziladi.
                </p>
              ) : (
                <>
                  <MoneyInput
                    label="Qabul qilingan"
                    value={paidManual ? paidRaw : String(cartTotal || '')}
                    onValueChange={(raw) => {
                      setPaidManual(true)
                      setPaidRaw(raw)
                    }}
                  />
                  {paidManual ? (
                    <button
                      type="button"
                      className="text-left text-xs text-[var(--color-accent)]"
                      onClick={() => {
                        setPaidManual(false)
                        setPaidRaw('')
                      }}
                    >
                      To‘liq summaga qaytarish
                    </button>
                  ) : null}
                  {debtAmount > 0 ? (
                    <p className="text-xs text-amber-800">
                      Qarz: {formatMoney(debtAmount)}
                    </p>
                  ) : null}
                </>
              )}

              <Input
                label="Izoh"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ixtiyoriy"
              />
            </div>
          </div>

          {formError ? (
            <p className="text-sm text-[var(--color-danger)]">{formError}</p>
          ) : null}
        </div>

        <div className="sticky bottom-0 space-y-2 border-t border-[var(--color-border)] bg-white p-3">
          <Button
            className="w-full"
            loading={mut.isPending}
            disabled={cart.length === 0 || nasiyaBlocked}
            onClick={() => {
              setFormError('')
              if (nasiyaBlocked) {
                setFormError(
                  'Nasiya uchun mijoz ismi va telefonini kiriting',
                )
                return
              }
              mut.mutate()
            }}
          >
            Sotuvni yakunlash · {formatMoney(cartTotal)}
          </Button>
          {nasiyaBlocked ? (
            <p className="text-center text-xs text-amber-800">
              Avval mijoz ma’lumotlarini to‘ldiring
            </p>
          ) : null}
          <Button
            variant="secondary"
            className="w-full"
            disabled={cart.length === 0 && !customerName && !notes}
            onClick={resetSale}
          >
            Tozalash
          </Button>
        </div>
      </aside>
    </div>
  )
}

function PosHistory() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['warehouse', 'movements', 'out_direct_sale'],
    queryFn: () =>
      fetchStockMovements({ movement_type: 'out_direct_sale', limit: 200 }),
  })
  const { data: items } = useQuery({
    queryKey: ['warehouse', 'items'],
    queryFn: fetchWarehouseItems,
  })
  const itemName = useMemo(() => {
    const map = new Map<number, string>()
    for (const i of items ?? []) map.set(i.id, i.name)
    return map
  }, [items])

  const groups = useMemo(() => {
    const map = new Map<
      string,
      {
        receipt: string
        latestAt: string
        total: number
        paid: number
        payment_type: string | null
        notes: string | null
        lines: StockMovement[]
      }
    >()
    for (const m of data ?? []) {
      const key = m.receipt_number
      const g = map.get(key)
      if (!g) {
        map.set(key, {
          receipt: key,
          latestAt: m.created_at,
          total: Number(m.total_amount) || 0,
          paid: Number(m.paid_amount) || 0,
          payment_type: m.payment_type,
          notes: m.notes,
          lines: [m],
        })
      } else {
        g.total += Number(m.total_amount) || 0
        g.paid += Number(m.paid_amount) || 0
        g.lines.push(m)
        if (m.created_at > g.latestAt) g.latestAt = m.created_at
      }
    }
    return [...map.values()].sort((a, b) =>
      b.latestAt.localeCompare(a.latestAt),
    )
  }, [data])

  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--color-border)] bg-white">
      <div className="border-b border-[var(--color-border)] bg-[var(--color-primary-soft)]/40 px-4 py-3">
        <p className="font-display text-sm font-semibold text-[var(--color-ink)]">
          Sotuvlar tarixi
        </p>
      </div>
      <div className="p-4">
        {isLoading ? (
          <Spinner />
        ) : error ? (
          <p className="text-[var(--color-danger)]">
            {extractErrorMessage(error)}
          </p>
        ) : groups.length === 0 ? (
          <EmptyState title="Hali POS sotuv yo'q" />
        ) : (
          <ul className="space-y-2.5">
            {groups.map((g) => (
              <li
                key={g.receipt}
                className="rounded-xl border border-[var(--color-border)] bg-stone-50/60 p-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[var(--color-ink)]">
                      {g.receipt}
                    </p>
                    <p className="text-xs text-[var(--color-muted)]">
                      {formatDateTime(g.latestAt)} ·{' '}
                      {paymentLabel(g.payment_type)}
                    </p>
                    {g.notes ? (
                      <p className="mt-1 text-sm text-[var(--color-muted)]">
                        {g.notes}
                      </p>
                    ) : null}
                  </div>
                  <div className="text-right">
                    <Badge tone="info">{formatMoney(g.total)}</Badge>
                    <p className="mt-1 text-xs text-[var(--color-muted)]">
                      To‘langan {formatMoney(g.paid)}
                    </p>
                  </div>
                </div>
                <ul className="mt-2.5 divide-y divide-[var(--color-border)] overflow-hidden rounded-lg border border-[var(--color-border)] bg-white">
                  {g.lines.map((line) => (
                    <li
                      key={line.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                    >
                      <span className="min-w-0 truncate">
                        {itemName.get(line.item_id) ??
                          `Mahsulot #${line.item_id}`}{' '}
                        · {formatQty(line.total_qty)} ×{' '}
                        {formatMoney(line.unit_price)}
                      </span>
                      <span className="shrink-0 font-medium">
                        {formatMoney(line.total_amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
