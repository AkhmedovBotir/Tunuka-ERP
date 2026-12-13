import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { fetchCategories } from '../api/categories'
import { fetchOrders } from '../api/orders'
import { NakladnoyPrintModal } from '../components/NakladnoyPrintModal'
import {
  createOrderStockOut,
  createStockMovement,
  createWarehouseItem,
  deleteWarehouseItem,
  fetchStockMovements,
  fetchWarehouseItems,
  updateWarehouseItem,
} from '../api/warehouse'
import { fetchReceiptSettings } from '../api/settings'
import { useAuth } from '../auth/AuthContext'
import { DebtsTab } from './OrdersPage'
import { Card } from '../components/ui/Card'
import { Spinner } from '../components/ui/Spinner'
import {
  IconEdit,
  IconPlus,
  IconSearch,
  IconTrash,
} from '../components/icons'
import { ConfirmModal } from '../components/ui/ConfirmModal'
import { Button } from '../components/ui/Button'
import { IconButton, RowActions } from '../components/ui/IconButton'
import { Input } from '../components/ui/Input'
import { Select } from '../components/ui/Select'
import { Badge } from '../components/ui/Badge'
import { EmptyState } from '../components/ui/EmptyState'
import { Modal } from '../components/ui/Modal'
import { PageHeader } from '../components/ui/PageHeader'
import { Tabs } from '../components/ui/Tabs'
import { DataTable, DataTableBody, DataTableHead } from '../components/ui/DataTable'
import { extractErrorMessage } from '../api/client'
import { withOfflineQueue, useOfflineQueue } from '../offline/useOffline'
import { MoneyInput } from '../components/ui/MoneyInput'
import { formatDate, formatDateTime, formatMoney, formatQty } from '../utils/format'
import {
  canSeeCostPrices,
  canSeeDebtLedger,
  ORDER_STATUS_LABELS,
} from '../utils/roles'
import { normalizeWarehouseUnit, type WarehouseUnit } from '../utils/brigade'
import type {
  NakladnoyData,
  Order,
  StockMovement,
  WarehouseItem,
} from '../types'

const WAREHOUSE_UNITS: WarehouseUnit[] = ['metr', 'kg', 'dona']

type ItemForm = {
  name: string
  category: string
  unit: WarehouseUnit
  cost_price: string
  sell_price: string
  stock_qty: string
}

function emptyItemForm(): ItemForm {
  return {
    name: '',
    category: 'tonika',
    unit: 'metr',
    cost_price: '',
    sell_price: '',
    stock_qty: '',
  }
}

function itemToForm(item: WarehouseItem): ItemForm {
  return {
    name: item.name,
    category: item.category,
    unit: normalizeWarehouseUnit(item.unit),
    cost_price: String(item.cost_price),
    sell_price: String(item.sell_price),
    stock_qty: String(item.stock_qty),
  }
}

export function WarehouseItemsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Narx va zaxira"
        subtitle="Mahsulotlarning kirim/sotuv narxi va ombor zaxirasi. Yangi mahsulot — Katalog → Mahsulotlar."
      />
      <ItemsTab />
    </div>
  )
}

const MOVEMENT_TYPE_LABELS: Record<string, string> = {
  in_factory: 'Kirim',
  out_direct_sale: 'Sotildi',
  out_order: 'Buyurtmaga berildi',
  adjustment: 'Tuzatish',
}

function movementTypeLabel(type: string): string {
  return MOVEMENT_TYPE_LABELS[type] ?? type
}

export function WarehouseStockInPage() {
  const qc = useQueryClient()
  const { data: items, isLoading: itemsLoading } = useQuery({
    queryKey: ['warehouse', 'items'],
    queryFn: fetchWarehouseItems,
  })
  const {
    data: movements,
    isLoading: movementsLoading,
    error: movementsError,
    refetch: refetchMovements,
  } = useQuery({
    queryKey: ['warehouse', 'movements', 'in_factory'],
    queryFn: () =>
      fetchStockMovements({ movement_type: 'in_factory', limit: 100 }),
  })
  const [modalOpen, setModalOpen] = useState(false)

  const activeItems = (items ?? []).filter((i) => i.is_active)
  const itemById = useMemo(() => {
    const map = new Map<number, WarehouseItem>()
    for (const item of items ?? []) map.set(item.id, item)
    return map
  }, [items])

  const rows = movements ?? []
  const loadError = movementsError

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kirim"
        subtitle="Kelgan mahsulotni ombor zaxirasiga yozing."
        actions={
          <Button onClick={() => setModalOpen(true)}>Yangi kirim</Button>
        }
      />

      <Card title="Kirimlar">
        {movementsLoading || itemsLoading ? (
          <Spinner />
        ) : loadError ? (
          <div className="space-y-3">
            <p className="text-[var(--color-danger)]">
              {extractErrorMessage(loadError)}
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void refetchMovements()}
            >
              Qayta yuklash
            </Button>
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            title="Hali kirim yo'q"
            description="Yangi kirim tugmasi orqali birinchi yozuvni qo'shing."
            action={
              <Button onClick={() => setModalOpen(true)}>Yangi kirim</Button>
            }
          />
        ) : (
          <DataTable>
            <DataTableHead>
              <tr>
                <th className="px-4 py-3">Vaqt</th>
                <th className="px-4 py-3">Mahsulot</th>
                <th className="px-4 py-3">Miqdor</th>
                <th className="px-4 py-3">Nakladnoy</th>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {rows.map((r) => {
                const item = itemById.get(r.item_id)
                return (
                  <tr key={r.id}>
                    <td className="px-4 py-3">
                      {formatDateTime(r.created_at)}
                    </td>
                    <td className="px-4 py-3 font-medium">
                      {item?.name ?? `#${r.item_id}`}
                    </td>
                    <td className="px-4 py-3">
                      {formatQty(r.total_qty, item?.unit)}
                    </td>
                    <td className="px-4 py-3 text-[var(--color-muted)]">
                      {r.receipt_number}
                    </td>
                  </tr>
                )
              })}
            </DataTableBody>
          </DataTable>
        )}
      </Card>

      <StockInModal
        open={modalOpen}
        items={activeItems}
        loadingItems={itemsLoading}
        onClose={() => setModalOpen(false)}
        onSuccess={() => {
          setModalOpen(false)
          void qc.invalidateQueries({ queryKey: ['warehouse'] })
        }}
      />
    </div>
  )
}

type OutLine = {
  key: string
  item_id: string
  qty: string
  unit_price: string
  line_total: string
  line_manual: boolean
}

function emptyOutLine(): OutLine {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    item_id: '',
    qty: '',
    unit_price: '',
    line_total: '',
    line_manual: false,
  }
}

function lineCalcTotal(qtyRaw: string, priceRaw: string): number {
  const qty = Number(String(qtyRaw).replace(',', '.')) || 0
  const price = Number(priceRaw) || 0
  return Math.round(qty * price)
}

export function WarehouseOrderOutPage() {
  const [tab, setTab] = useState<'out' | 'history'>('out')

  return (
    <div className="space-y-6">
      <PageHeader
        title="Buyurtma chiqimi"
        subtitle="Telefon orqali buyurtmani toping va kerakli mahsulotlarni ombordan chiqaring."
      />
      <Tabs
        tabs={[
          { id: 'out', label: 'Chiqim' },
          { id: 'history', label: 'Tarix' },
        ]}
        active={tab}
        onChange={(id) => setTab(id as 'out' | 'history')}
      />
      {tab === 'out' ? <OrderOutFormTab /> : <OrderOutHistoryTab />}
    </div>
  )
}

type OutHistoryGroup = {
  key: string
  orderId: number | null
  receipts: string[]
  latestAt: string
  totalAmount: number
  lines: StockMovement[]
}

function OrderOutHistoryTab() {
  const [openKey, setOpenKey] = useState<string | null>(null)

  const { data: items } = useQuery({
    queryKey: ['warehouse', 'items'],
    queryFn: fetchWarehouseItems,
  })
  const { data: orders } = useQuery({
    queryKey: ['orders', 'all-brief'],
    queryFn: () => fetchOrders(),
  })
  const {
    data: movements,
    isLoading: movementsLoading,
    error: movementsError,
  } = useQuery({
    queryKey: ['warehouse', 'movements', 'out_order'],
    queryFn: () =>
      fetchStockMovements({ movement_type: 'out_order', limit: 200 }),
  })

  const itemById = useMemo(() => {
    const map = new Map<number, WarehouseItem>()
    for (const item of items ?? []) map.set(item.id, item)
    return map
  }, [items])

  const orderById = useMemo(() => {
    const map = new Map<number, Order>()
    for (const o of orders ?? []) map.set(o.id, o)
    return map
  }, [orders])

  const groups = useMemo(() => {
    const map = new Map<string, OutHistoryGroup>()
    for (const m of movements ?? []) {
      const key = m.order_id != null ? `order-${m.order_id}` : `receipt-${m.receipt_number}`
      const existing = map.get(key)
      if (!existing) {
        map.set(key, {
          key,
          orderId: m.order_id,
          receipts: [m.receipt_number],
          latestAt: m.created_at,
          totalAmount: Number(m.total_amount) || 0,
          lines: [m],
        })
      } else {
        existing.lines.push(m)
        existing.totalAmount += Number(m.total_amount) || 0
        if (!existing.receipts.includes(m.receipt_number)) {
          existing.receipts.push(m.receipt_number)
        }
        if (m.created_at > existing.latestAt) existing.latestAt = m.created_at
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.latestAt < b.latestAt ? 1 : -1,
    )
  }, [movements])

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-display text-xl font-bold text-[var(--color-primary)]">
          Chiqimlar tarixi
        </h2>
        <p className="mt-1 text-sm text-[var(--color-muted)]">
          Buyurtmani ochib, berilgan mahsulotlarni ko&apos;ring.
        </p>
      </div>
      {movementsLoading ? (
        <Spinner />
      ) : movementsError ? (
        <Card>
          <p className="text-[var(--color-danger)]">
            {extractErrorMessage(movementsError)}
          </p>
        </Card>
      ) : groups.length === 0 ? (
        <EmptyState title="Hali chiqim yo'q" />
      ) : (
        <div className="grid gap-4">
          {groups.map((g) => {
            const order = g.orderId != null ? orderById.get(g.orderId) : null
            const open = openKey === g.key
            const orderNo =
              order?.order_number ??
              (g.orderId != null ? String(g.orderId) : null)

            return (
              <article
                key={g.key}
                className={`overflow-hidden rounded-2xl border bg-white shadow-sm transition ${
                  open
                    ? 'border-[var(--color-accent)]/40 shadow-[0_8px_24px_-12px_color-mix(in_srgb,var(--primary)_35%,transparent)]'
                    : 'border-[var(--color-border)]'
                }`}
              >
                <button
                  type="button"
                  className="grid w-full gap-4 p-4 text-left sm:grid-cols-[auto_1fr_auto] sm:items-center sm:gap-5 sm:p-5"
                  onClick={() => setOpenKey(open ? null : g.key)}
                  aria-expanded={open}
                >
                  <div className="flex size-14 shrink-0 flex-col items-center justify-center rounded-2xl bg-[var(--color-primary)] text-white">
                    <span className="text-[10px] font-medium uppercase tracking-wide opacity-80">
                      №
                    </span>
                    <span className="font-display text-lg font-bold leading-none">
                      {orderNo ?? '—'}
                    </span>
                  </div>

                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base font-bold text-[var(--color-ink)]">
                        {orderNo ? `Buyurtma #${orderNo}` : 'Buyurtmasiz chiqim'}
                      </h3>
                      <Badge tone="info">{g.lines.length} mahsulot</Badge>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                      {order?.client_name ? (
                        <span className="text-[var(--color-ink)]">
                          <span className="text-[var(--color-muted)]">Mijoz: </span>
                          {order.client_name}
                        </span>
                      ) : null}
                      {order?.client_phone ? (
                        <span className="text-[var(--color-ink)]">
                          <span className="text-[var(--color-muted)]">Tel: </span>
                          {order.client_phone}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--color-muted)]">
                      <span>{formatDateTime(g.latestAt)}</span>
                      {g.receipts.map((r) => (
                        <span
                          key={r}
                          className="rounded-md bg-[var(--color-primary-soft)] px-1.5 py-0.5 font-medium text-[var(--color-primary)]"
                        >
                          {r}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end sm:justify-center">
                    <div className="text-left sm:text-right">
                      <p className="text-[11px] uppercase tracking-wide text-[var(--color-muted)]">
                        Jami
                      </p>
                      <p className="font-display text-lg font-bold text-[var(--color-accent)]">
                        {formatMoney(g.totalAmount)}
                      </p>
                    </div>
                    <span
                      className={`flex size-8 items-center justify-center rounded-full bg-stone-100 text-sm text-[var(--color-muted)] transition ${
                        open ? 'rotate-180 bg-[var(--color-accent-soft)] text-[var(--color-accent)]' : ''
                      }`}
                    >
                      ▾
                    </span>
                  </div>
                </button>

                <AnimatePresence initial={false}>
                  {open ? (
                    <motion.div
                      key="body"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.22, ease: 'easeOut' }}
                      className="overflow-hidden"
                    >
                      <div className="border-t border-[var(--color-border)] bg-gradient-to-b from-[var(--color-primary-soft)]/40 to-white px-4 py-4 sm:px-5">
                        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.08em] text-[var(--color-primary)]">
                          Berilgan mahsulotlar
                        </p>
                        <div className="overflow-hidden rounded-xl border border-[var(--color-border)] bg-white">
                          <div className="hidden grid-cols-[1.4fr_0.7fr_0.9fr] gap-2 border-b border-[var(--color-border)] bg-stone-50 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-muted)] sm:grid">
                            <span>Mahsulot</span>
                            <span>Miqdor</span>
                            <span className="text-right">Summa</span>
                          </div>
                          <ul className="divide-y divide-[var(--color-border)]">
                            {g.lines.map((r) => {
                              const item = itemById.get(r.item_id)
                              return (
                                <li
                                  key={r.id}
                                  className="grid gap-1 px-3 py-3 text-sm sm:grid-cols-[1.4fr_0.7fr_0.9fr] sm:items-center sm:gap-2"
                                >
                                  <span className="font-medium text-[var(--color-ink)]">
                                    {item?.name ?? `#${r.item_id}`}
                                  </span>
                                  <span className="text-[var(--color-muted)]">
                                    <span className="sm:hidden">Miqdor: </span>
                                    {formatQty(r.total_qty, item?.unit)}
                                  </span>
                                  <span className="font-semibold text-[var(--color-ink)] sm:text-right">
                                    <span className="font-normal text-[var(--color-muted)] sm:hidden">
                                      Summa:{' '}
                                    </span>
                                    {formatMoney(r.total_amount)}
                                  </span>
                                </li>
                              )
                            })}
                          </ul>
                          <div className="flex items-center justify-between border-t border-[var(--color-border)] bg-stone-50 px-3 py-2.5 text-sm">
                            <span className="text-[var(--color-muted)]">
                              Jami berilgan
                            </span>
                            <span className="font-display font-bold text-[var(--color-accent)]">
                              {formatMoney(g.totalAmount)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}

const ORDER_OUT_PAYMENTS = [
  { value: 'cash', label: 'Naqd' },
  { value: 'transfer', label: "O'tkazma" },
  { value: 'nasiya', label: 'Nasiya' },
]

function OrderOutFormTab() {
  const qc = useQueryClient()
  const [phone, setPhone] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null)
  const [lines, setLines] = useState<OutLine[]>([emptyOutLine()])
  const [totalOverride, setTotalOverride] = useState('')
  const [totalManual, setTotalManual] = useState(false)
  const [paymentType, setPaymentType] = useState('cash')
  const [paidRaw, setPaidRaw] = useState('')
  const [paidManual, setPaidManual] = useState(false)
  const [notes, setNotes] = useState('')
  const [formError, setFormError] = useState('')
  const [nakladnoy, setNakladnoy] = useState<NakladnoyData | null>(null)

  const { data: receiptSettings } = useQuery({
    queryKey: ['settings', 'receipt'],
    queryFn: fetchReceiptSettings,
  })

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(phone.trim()), 300)
    return () => clearTimeout(t)
  }, [phone])

  const { data: items, isLoading: itemsLoading } = useQuery({
    queryKey: ['warehouse', 'items'],
    queryFn: fetchWarehouseItems,
  })

  const {
    data: orderOptions,
    isLoading: ordersLoading,
    isFetching: searchLoading,
    error: searchError,
  } = useQuery({
    queryKey: ['orders', 'warehouse-out', debouncedSearch],
    queryFn: () =>
      fetchOrders(
        debouncedSearch
          ? { status: 'new_measurement', search: debouncedSearch, limit: 100 }
          : { status: 'new_measurement', limit: 100 },
      ),
  })

  const activeItems = useMemo(
    () => (items ?? []).filter((i) => i.is_active),
    [items],
  )

  function resetOutForm() {
    setLines([emptyOutLine()])
    setTotalManual(false)
    setTotalOverride('')
    setPaymentType('cash')
    setPaidRaw('')
    setPaidManual(false)
    setNotes('')
    setFormError('')
  }

  function pickOrder(order: Order) {
    resetOutForm()
    setSelectedOrder(order)
  }

  function closeOutModal() {
    setSelectedOrder(null)
    resetOutForm()
  }

  const computedTotal = useMemo(() => {
    return lines.reduce((sum, line) => {
      if (line.line_manual) {
        return sum + (Number(line.line_total) || 0)
      }
      return sum + lineCalcTotal(line.qty, line.unit_price)
    }, 0)
  }, [lines])

  const displayTotal = totalManual
    ? Number(totalOverride) || 0
    : computedTotal

  const isNasiya = paymentType === 'nasiya'
  const paidAmount = isNasiya
    ? 0
    : paidManual
      ? Number(paidRaw) || 0
      : displayTotal
  const debtAmount = Math.max(0, displayTotal - paidAmount)

  useEffect(() => {
    if (!totalManual) {
      setTotalOverride(computedTotal > 0 ? String(Math.round(computedTotal)) : '')
    }
  }, [computedTotal, totalManual])

  const mut = useMutation({
    mutationFn: async () => {
      if (!selectedOrder) throw new Error('Buyurtmani tanlang')
      const payloadLines = lines
        .map((line) => {
          const itemId = Number(line.item_id)
          const qty = Number(String(line.qty).replace(',', '.'))
          const unitPrice = Number(line.unit_price) || 0
          const lineTotal = line.line_manual
            ? Number(line.line_total) || 0
            : lineCalcTotal(line.qty, line.unit_price)
          return {
            item_id: itemId,
            qty,
            unit_price: unitPrice,
            line_total: lineTotal,
          }
        })
        .filter((l) => l.item_id && l.qty > 0)
      if (payloadLines.length === 0) {
        throw new Error("Kamida bitta mahsulot va miqdor kiriting")
      }
      for (const line of payloadLines) {
        if (!Number.isFinite(line.qty) || line.qty <= 0) {
          throw new Error("Miqdor 0 dan katta bo'lishi kerak (masalan 0.5)")
        }
      }
      return createOrderStockOut({
        order_id: selectedOrder.id,
        lines: payloadLines,
        total_amount: totalManual ? displayTotal : null,
        payment_type: paymentType,
        paid_amount: paidAmount,
        notes: notes.trim() || undefined,
      })
    },
    onSuccess: (res) => {
      const ord = selectedOrder
      const itemMap = new Map(activeItems.map((i) => [i.id, i]))
      setNakladnoy({
        receipt_number: res.receipt_number,
        date: new Date().toISOString(),
        client_name:
          ord?.client_name ?? ord?.client?.full_name ?? `Buyurtma #${ord?.order_number ?? ''}`,
        client_phone: ord?.client_phone ?? ord?.client?.phone ?? undefined,
        brigade_name:
          ord?.brigade_name ??
          ord?.assigned_brigade?.name ??
          ord?.external_brigade_leader ??
          ord?.external_brigade_name ??
          undefined,
        items: res.movements.map((m) => {
          const it = itemMap.get(m.item_id)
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
      })
      closeOutModal()
      void qc.invalidateQueries({ queryKey: ['warehouse'] })
      void qc.invalidateQueries({ queryKey: ['orders'] })
      void qc.invalidateQueries({ queryKey: ['debts'] })
    },
    onError: (err) => setFormError(extractErrorMessage(err)),
  })

  function updateLine(key: string, patch: Partial<OutLine>) {
    setLines((prev) =>
      prev.map((line) => {
        if (line.key !== key) return line
        const next = { ...line, ...patch }
        const qtyOrPriceChanged =
          ('qty' in patch || 'unit_price' in patch) && !('line_total' in patch)
        if (qtyOrPriceChanged && !next.line_manual) {
          const total = lineCalcTotal(next.qty, next.unit_price)
          next.line_total = total > 0 ? String(total) : ''
        }
        return next
      }),
    )
  }

  function onPickItem(key: string, itemId: string) {
    const item = activeItems.find((i) => String(i.id) === itemId)
    const unitPrice = item
      ? String(Math.round(Number(item.sell_price) || 0))
      : ''
    setLines((prev) =>
      prev.map((line) => {
        if (line.key !== key) return line
        const next: OutLine = {
          ...line,
          item_id: itemId,
          unit_price: unitPrice,
          line_manual: false,
        }
        const total = lineCalcTotal(next.qty, next.unit_price)
        next.line_total = total > 0 ? String(total) : ''
        return next
      }),
    )
  }

  return (
    <div className="space-y-6">
      <Card title="Buyurtmalar">
        <div className="space-y-3">
          <div className="relative max-w-md">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-[var(--color-muted)]">
              <IconSearch size={16} />
            </span>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Telefon, ism yoki buyurtma raqami"
              className="w-full rounded-xl border border-[var(--color-border)] bg-white py-2.5 pl-10 pr-3 text-sm outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-soft)]"
            />
          </div>

          {searchError ? (
            <p className="text-sm text-[var(--color-danger)]">
              {extractErrorMessage(searchError)}
            </p>
          ) : null}

          {ordersLoading ? (
            <Spinner label="Buyurtmalar yuklanmoqda..." />
          ) : (orderOptions?.length ?? 0) === 0 ? (
            <EmptyState
              title={
                debouncedSearch ? 'Buyurtma topilmadi' : "Hali buyurtma yo'q"
              }
            />
          ) : (
            <OrderPickList
              orders={orderOptions!}
              selectedId={selectedOrder?.id ?? null}
              loading={searchLoading}
              onPick={pickOrder}
            />
          )}
        </div>
      </Card>

      <Modal
        open={selectedOrder != null}
        onClose={closeOutModal}
        title={
          selectedOrder
            ? `Chiqim · #${selectedOrder.order_number}`
            : 'Mahsulotlar chiqimi'
        }
        size="xl"
        footer={
          <>
            <p className="mr-auto text-sm font-medium">
              Jami: {formatMoney(displayTotal)}
              {isNasiya ? (
                <span className="ml-2 text-amber-800">· Nasiya</span>
              ) : null}
            </p>
            <Button variant="secondary" onClick={closeOutModal}>
              Yopish
            </Button>
            <Button
              loading={mut.isPending}
              disabled={itemsLoading || !selectedOrder}
              onClick={() => {
                setFormError('')
                mut.mutate()
              }}
            >
              Chiqimni saqlash
            </Button>
          </>
        }
      >
        {selectedOrder ? (
          <div className="space-y-5">
            <div className="rounded-2xl border border-[var(--color-border)] bg-gradient-to-b from-white to-[var(--color-primary-soft)] p-4">
              <p className="text-sm font-semibold">
                Buyurtma #{selectedOrder.order_number}
              </p>
              <p className="text-sm text-[var(--color-ink)]">
                {selectedOrder.client_name ?? `Mijoz #${selectedOrder.client_id}`}
              </p>
              <p className="text-sm text-[var(--color-muted)]">
                {selectedOrder.client_phone ?? '—'}
                {selectedOrder.client_address
                  ? ` · ${selectedOrder.client_address}`
                  : ''}
              </p>
              <p className="mt-1 text-xs text-[var(--color-muted)]">
                {selectedOrder.style_name
                  ? `Fason: ${selectedOrder.style_name}`
                  : 'Fason: —'}
                {selectedOrder.measurements_summary
                  ? ` · O'lchov: ${selectedOrder.measurements_summary}`
                  : ''}
                {` · ${formatDate(selectedOrder.scheduled_start_date)} — ${formatDate(selectedOrder.target_completion_date)}`}
              </p>
            </div>

            <div className="space-y-3">
              <p className="text-sm font-medium text-[var(--color-ink)]">
                Mahsulotlar
              </p>
              {lines.map((line, idx) => {
                const item = activeItems.find((i) => String(i.id) === line.item_id)
                return (
                  <div
                    key={line.key}
                    className="grid grid-cols-2 gap-2.5 rounded-xl border border-[var(--color-border)] bg-white p-3 lg:grid-cols-[1.4fr_0.75fr_0.9fr_0.95fr_auto] lg:gap-3"
                  >
                    <div className="col-span-2 flex items-end gap-2 lg:col-span-1">
                      <div className="min-w-0 flex-1">
                        <Select
                          label={`Mahsulot #${idx + 1}`}
                          value={line.item_id}
                          onChange={(e) => onPickItem(line.key, e.target.value)}
                        >
                          <option value="">Tanlang</option>
                          {activeItems.map((i) => (
                            <option key={i.id} value={i.id}>
                              {i.name} ({formatQty(i.stock_qty, i.unit)})
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div className="lg:hidden">
                        <IconButton
                          label="O'chirish"
                          tone="danger"
                          disabled={lines.length <= 1}
                          onClick={() =>
                            setLines((prev) =>
                              prev.filter((l) => l.key !== line.key),
                            )
                          }
                        >
                          <IconTrash size={16} />
                        </IconButton>
                      </div>
                    </div>
                    <Input
                      label={item ? `Miqdor (${item.unit})` : 'Miqdor'}
                      type="number"
                      step="0.01"
                      min={0}
                      value={line.qty}
                      onChange={(e) =>
                        updateLine(line.key, {
                          qty: e.target.value,
                          line_manual: false,
                        })
                      }
                      placeholder="0.5"
                    />
                    <MoneyInput
                      label={
                        item?.unit === 'dona'
                          ? 'Narx (dona)'
                          : item?.unit === 'metr'
                            ? "Narx (o'lchov)"
                            : 'Narx'
                      }
                      value={line.unit_price}
                      onValueChange={(raw) =>
                        updateLine(line.key, {
                          unit_price: raw,
                          line_manual: false,
                        })
                      }
                    />
                    <div className="col-span-2 lg:col-span-1">
                      <MoneyInput
                        label="Umumiy narx"
                        value={line.line_total}
                        onValueChange={(raw) => {
                          const qty =
                            Number(String(line.qty).replace(',', '.')) || 0
                          const total = Number(raw) || 0
                          const nextPrice =
                            qty > 0
                              ? String(Math.round(total / qty))
                              : line.unit_price
                          updateLine(line.key, {
                            line_total: raw,
                            line_manual: true,
                            unit_price: nextPrice,
                          })
                        }}
                      />
                    </div>
                    <div className="hidden items-end lg:flex">
                      <IconButton
                        label="O'chirish"
                        tone="danger"
                        disabled={lines.length <= 1}
                        onClick={() =>
                          setLines((prev) =>
                            prev.filter((l) => l.key !== line.key),
                          )
                        }
                      >
                        <IconTrash size={16} />
                      </IconButton>
                    </div>
                  </div>
                )
              })}

              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setLines((prev) => [...prev, emptyOutLine()])}
              >
                <span className="inline-flex items-center gap-1">
                  <IconPlus size={14} /> Mahsulot qo&apos;shish
                </span>
              </Button>

              <div className="grid gap-3 rounded-xl border border-[var(--color-border)] bg-stone-50/80 p-3 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-[var(--color-muted)]">
                    Hisoblangan jami
                  </p>
                  <p className="text-lg font-semibold">
                    {formatMoney(computedTotal)}
                  </p>
                </div>
                <MoneyInput
                  label="Umumiy summa (ixtiyoriy o'zgartirish)"
                  value={totalOverride}
                  onValueChange={(raw) => {
                    setTotalManual(true)
                    setTotalOverride(raw)
                  }}
                />
                {totalManual ? (
                  <button
                    type="button"
                    className="text-left text-xs text-[var(--color-accent)] sm:col-span-2"
                    onClick={() => {
                      setTotalManual(false)
                      setTotalOverride(
                        computedTotal > 0
                          ? String(Math.round(computedTotal))
                          : '',
                      )
                    }}
                  >
                    Hisoblangan summaga qaytarish
                  </button>
                ) : null}
              </div>

              <div className="grid gap-3 rounded-xl border border-[var(--color-border)] bg-white p-3 sm:grid-cols-2">
                <Select
                  label="To'lov usuli"
                  value={paymentType}
                  onChange={(e) => {
                    const next = e.target.value
                    setPaymentType(next)
                    if (next === 'nasiya') {
                      setPaidManual(false)
                      setPaidRaw('')
                    }
                  }}
                >
                  {ORDER_OUT_PAYMENTS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
                {isNasiya ? (
                  <div className="flex items-end">
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      Nasiya: to‘lov 0 · qarz {formatMoney(displayTotal)}.
                      Mijoz qarz daftariga yoziladi.
                    </p>
                  </div>
                ) : (
                  <MoneyInput
                    label="Qabul qilingan to'lov"
                    value={paidManual ? paidRaw : String(displayTotal || '')}
                    onValueChange={(raw) => {
                      setPaidManual(true)
                      setPaidRaw(raw)
                    }}
                  />
                )}
                {!isNasiya && paidManual ? (
                  <button
                    type="button"
                    className="text-left text-xs text-[var(--color-accent)] sm:col-span-2"
                    onClick={() => {
                      setPaidManual(false)
                      setPaidRaw('')
                    }}
                  >
                    To‘liq summaga qaytarish
                  </button>
                ) : null}
                {debtAmount > 0 ? (
                  <p className="text-xs text-amber-800 sm:col-span-2">
                    Qarz qoladi: {formatMoney(debtAmount)}
                  </p>
                ) : null}
              </div>

              <Input
                label="Izoh"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ixtiyoriy"
              />

              {(formError || mut.isError) && (
                <p className="text-sm text-[var(--color-danger)]">
                  {formError || extractErrorMessage(mut.error)}
                </p>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      <NakladnoyPrintModal
        open={nakladnoy != null}
        onClose={() => setNakladnoy(null)}
        data={nakladnoy}
        settings={receiptSettings}
      />
    </div>
  )
}

function OrderPickList({
  orders,
  selectedId,
  loading,
  onPick,
}: {
  orders: Order[]
  selectedId: number | null
  loading?: boolean
  onPick: (order: Order) => void
}) {
  return (
    <div className="relative">
      {loading ? (
        <p className="mb-2 text-xs text-[var(--color-muted)]">Yangilanmoqda...</p>
      ) : null}
      <ul className="max-h-[28rem] space-y-1.5 overflow-y-auto rounded-2xl border border-[var(--color-border)] bg-stone-50/60 p-2">
        {orders.map((o) => {
          const active = selectedId === o.id
          return (
            <li key={o.id}>
              <button
                type="button"
                className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                  active
                    ? 'border border-[var(--color-accent)] bg-white shadow-sm'
                    : 'border border-transparent bg-white/80 hover:border-[var(--color-border)] hover:bg-white'
                }`}
                onClick={() => onPick(o)}
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    #{o.order_number} · {o.client_name ?? `Mijoz #${o.client_id}`}
                  </span>
                  <span className="block truncate text-xs text-[var(--color-muted)]">
                    {o.client_phone ?? '—'}
                    {o.style_name ? ` · ${o.style_name}` : ''}
                    {o.brigade_name ? ` · ${o.brigade_name}` : ''}
                  </span>
                </span>
                <Badge tone="info">{ORDER_STATUS_LABELS[o.status]}</Badge>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function StockInModal({
  open,
  items,
  loadingItems,
  onClose,
  onSuccess,
}: {
  open: boolean
  items: WarehouseItem[]
  loadingItems: boolean
  onClose: () => void
  onSuccess: () => void
}) {
  const [itemId, setItemId] = useState('')
  const [qty, setQty] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const selected = items.find((i) => String(i.id) === itemId)

  useEffect(() => {
    if (!open) return
    setItemId('')
    setQty('')
    setError('')
    setSaving(false)
  }, [open])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    const item = items.find((i) => String(i.id) === itemId)
    if (!item) {
      setError('Mahsulotni tanlang')
      return
    }
    const totalQty = Number(qty)
    if (!Number.isFinite(totalQty) || totalQty <= 0) {
      setError("Miqdor 0 dan katta bo'lishi kerak")
      return
    }

    setSaving(true)
    const body = {
      movement_type: 'in_factory',
      item_id: item.id,
      input_qty: totalQty,
      waste_qty: 0,
      total_qty: totalQty,
      unit_price: 0,
      total_amount: 0,
      paid_amount: 0,
      debt_amount: 0,
      payment_type: 'cash',
    }

    try {
      await withOfflineQueue(
        'Kirim',
        '/warehouse/movements',
        'POST',
        body,
        (clientRequestId) =>
          createStockMovement({ ...body, client_request_id: clientRequestId }),
      )
      onSuccess()
    } catch (err) {
      setError(extractErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Yangi kirim"
      footer={
        <>
          <Button variant="secondary" type="button" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" form="stock-in-form" loading={saving}>
            Kirim qilish
          </Button>
        </>
      }
    >
      {loadingItems ? (
        <Spinner />
      ) : (
        <form
          id="stock-in-form"
          className="space-y-3"
          onSubmit={(e) => void submit(e)}
        >
          <Select
            label="Mahsulot"
            value={itemId}
            onChange={(e) => setItemId(e.target.value)}
            required
          >
            <option value="">Tanlang</option>
            {items.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </Select>
          <Input
            label={selected ? `Miqdor (${selected.unit})` : 'Miqdor'}
            type="number"
            step="0.01"
            min={0}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            required
          />
          {items.length === 0 && (
            <p className="text-sm text-amber-800">
              Avval Katalog → Mahsulotlar bo&apos;limida mahsulot yarating.
            </p>
          )}
          {error && (
            <p className="text-sm text-[var(--color-danger)]">{error}</p>
          )}
        </form>
      )}
    </Modal>
  )
}

export function WarehouseNasiyaPage() {
  const { user } = useAuth()
  if (!canSeeDebtLedger(user)) {
    return <Navigate to="/" replace />
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Nasiya"
        subtitle="Ombor chiqimi va sotuvdagi mijoz qarzlari, to'lovlarni qayd etish."
      />
      <DebtsTab title="Nasiya daftari" />
    </div>
  )
}

export function WarehouseJournalPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Kunlik harakat jurnali"
        subtitle="Bugungi ombor harakatlari va nakladnoylar."
      />
      <JournalTab />
    </div>
  )
}

export function WarehouseOfflinePage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Offline holati"
        subtitle="Tarmoq, navbat va qo'lda sinxronlash."
      />
      <OfflineTab />
    </div>
  )
}

function ItemsTab() {
  const { user } = useAuth()
  const showCost = canSeeCostPrices(user)
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({
    queryKey: ['warehouse', 'items'],
    queryFn: fetchWarehouseItems,
  })
  const { data: receiptSettings } = useQuery({
    queryKey: ['settings', 'receipt'],
    queryFn: fetchReceiptSettings,
  })
  const { data: categories } = useQuery({
    queryKey: ['categories', 'active'],
    queryFn: () => fetchCategories(true),
  })
  const categoryName = (key: string) =>
    categories?.find((c) => c.key === key)?.name ?? key
  const tunikaMeter = Number(receiptSettings?.tunika_meter_m || 1.25) || 1.25
  const [createOpen, setCreateOpen] = useState(false)
  const [editItem, setEditItem] = useState<WarehouseItem | null>(null)
  const [deleteItem, setDeleteItem] = useState<WarehouseItem | null>(null)
  const deleteMut = useMutation({
    mutationFn: (id: number) => deleteWarehouseItem(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['warehouse', 'items'] })
      setDeleteItem(null)
    },
  })

  if (isLoading) return <Spinner label="Tovarlar yuklanmoqda..." />
  if (error) {
    return (
      <Card>
        <p className="text-[var(--color-danger)]">{extractErrorMessage(error)}</p>
      </Card>
    )
  }

  const items = data ?? []

  return (
    <div className="space-y-4 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[var(--color-muted)]">
          Tunika metri (eni):{' '}
          <span className="font-medium text-[var(--color-primary)]">
            {tunikaMeter} m
          </span>{' '}
          — Sozlamalardan o‘zgartiriladi
        </p>
        <Button onClick={() => setCreateOpen(true)}>Yangi tovar</Button>
      </div>

      <Card title="Ombor ro'yxati">
        {items.length === 0 ? (
          <EmptyState
            title="Tovarlar topilmadi"
            description="Backend ulanishi yoki seed ma'lumotlarini tekshiring."
            action={
              <Button onClick={() => setCreateOpen(true)}>Yangi tovar</Button>
            }
          />
        ) : (
          <DataTable>
            <DataTableHead>
              <tr>
                <th className="px-4 py-3">Nomi</th>
                <th className="px-4 py-3">Kategoriya</th>
                <th className="px-4 py-3">Eni</th>
                <th className="px-4 py-3">Zaxira</th>
                {showCost && <th className="px-4 py-3">Kirim</th>}
                <th className="px-4 py-3">Sotuv</th>
                <th className="px-4 py-3 text-right">Amallar</th>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {items.map((item) => (
                <tr key={item.id} className="bg-white">
                  <td className="px-4 py-3 font-medium">
                    {item.name}
                    {item.stock_qty <= item.min_stock_alert && (
                      <Badge tone="warning"> Kam</Badge>
                    )}
                  </td>
                  <td className="px-4 py-3">{categoryName(item.category)}</td>
                  <td className="px-4 py-3">
                    {formatQty(item.default_width_m ?? tunikaMeter, 'm')}
                  </td>
                  <td className="px-4 py-3">
                    {formatQty(item.stock_qty, item.unit)}
                  </td>
                  {showCost && (
                    <td className="px-4 py-3">{formatMoney(item.cost_price)}</td>
                  )}
                  <td className="px-4 py-3">{formatMoney(item.sell_price)}</td>
                  <td className="px-4 py-3 text-right">
                    <RowActions>
                      <IconButton
                        label="Tahrirlash"
                        onClick={() => setEditItem(item)}
                      >
                        <IconEdit size={16} />
                      </IconButton>
                      <IconButton
                        label="O'chirish"
                        tone="danger"
                        onClick={() => setDeleteItem(item)}
                      >
                        <IconTrash size={16} />
                      </IconButton>
                    </RowActions>
                  </td>
                </tr>
              ))}
            </DataTableBody>
          </DataTable>
        )}
      </Card>

      <ItemFormModal
        open={createOpen}
        title="Yangi tovar"
        showCost={showCost}
        onClose={() => setCreateOpen(false)}
        onSave={async (form) => {
          await createWarehouseItem({
            name: form.name,
            category: form.category as WarehouseItem['category'],
            unit: form.unit,
            cost_price: Number(form.cost_price) || 0,
            sell_price: Number(form.sell_price) || 0,
            stock_qty: Number(form.stock_qty) || 0,
            default_width_m: tunikaMeter,
            purchase_type: 'cash',
            is_active: true,
            tonika_type: null,
            thickness_mm: null,
            color: null,
            factory_name: null,
            min_stock_alert: 0,
          })
          void qc.invalidateQueries({ queryKey: ['warehouse', 'items'] })
          setCreateOpen(false)
        }}
      />

      <ItemFormModal
        open={editItem != null}
        title="Tovarni tahrirlash"
        showCost={showCost}
        initial={editItem ? itemToForm(editItem) : undefined}
        onClose={() => setEditItem(null)}
        onSave={async (form) => {
          if (!editItem) return
          await updateWarehouseItem(editItem.id, {
            name: form.name,
            category: form.category as WarehouseItem['category'],
            unit: form.unit,
            cost_price: Number(form.cost_price) || 0,
            sell_price: Number(form.sell_price) || 0,
            stock_qty: Number(form.stock_qty) || 0,
          })
          void qc.invalidateQueries({ queryKey: ['warehouse', 'items'] })
          setEditItem(null)
        }}
      />

      <ConfirmModal
        open={deleteItem != null}
        onClose={() => setDeleteItem(null)}
        title="Tovarni o'chirish"
        message={
          deleteItem
            ? `${deleteItem.name} ombor ro'yxatidan o'chirilsinmi? (yumshoq o'chirish)`
            : ''
        }
        confirmLabel="O'chirish"
        loading={deleteMut.isPending}
        onConfirm={() => deleteItem && deleteMut.mutate(deleteItem.id)}
      />
    </div>
  )
}

function ItemFormModal({
  open,
  title,
  showCost,
  initial,
  onClose,
  onSave,
}: {
  open: boolean
  title: string
  showCost: boolean
  initial?: ItemForm
  onClose: () => void
  onSave: (form: ItemForm) => Promise<void>
}) {
  const [form, setForm] = useState<ItemForm>(emptyItemForm())
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const { data: categories } = useQuery({
    queryKey: ['categories', 'active'],
    queryFn: () => fetchCategories(true),
    enabled: open,
  })

  useEffect(() => {
    if (open) {
      const next = initial ?? emptyItemForm()
      setForm(next)
      setError('')
    }
  }, [open, initial])

  useEffect(() => {
    if (!open || initial || !categories?.length) return
    if (!form.category || !categories.some((c) => c.key === form.category)) {
      setForm((prev) => ({ ...prev, category: categories[0].key }))
    }
  }, [open, initial, categories, form.category])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      await onSave(form)
    } catch (err) {
      setError(extractErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="lg"
      footer={
        <>
          <Button variant="secondary" type="button" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" form="item-form" loading={saving}>
            Saqlash
          </Button>
        </>
      }
    >
      <form id="item-form" className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => void submit(e)}>
        <Input
          label="Nomi"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          required
        />
        <Select
          label="Kategoriya"
          value={form.category}
          onChange={(e) => setForm({ ...form, category: e.target.value })}
          required
        >
          <option value="">Tanlang</option>
          {(categories ?? []).map((c) => (
            <option key={c.id} value={c.key}>
              {c.name}
            </option>
          ))}
        </Select>
        <Select
          label="Birlik"
          value={form.unit}
          onChange={(e) =>
            setForm({
              ...form,
              unit: e.target.value as WarehouseUnit,
            })
          }
        >
          {WAREHOUSE_UNITS.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </Select>
        {showCost && (
          <MoneyInput
            label="Kirim narxi"
            value={form.cost_price}
            onValueChange={(raw) => setForm({ ...form, cost_price: raw })}
          />
        )}
        <MoneyInput
          label="Sotuv narxi"
          value={form.sell_price}
          onValueChange={(raw) => setForm({ ...form, sell_price: raw })}
        />
        <Input
          label="Zaxira"
          type="number"
          value={form.stock_qty}
          onChange={(e) => setForm({ ...form, stock_qty: e.target.value })}
        />
        {error && (
          <p className="sm:col-span-2 text-sm text-[var(--color-danger)]">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}

function JournalTab() {
  const today = useMemo(() => new Date().toISOString().slice(0, 10), [])
  const { data, isLoading, error } = useQuery({
    queryKey: ['warehouse', 'movements', today],
    queryFn: () => fetchStockMovements({ date_from: today }),
  })

  if (isLoading) return <Spinner label="Jurnal yuklanmoqda..." />

  const rows = data ?? []

  return (
    <div className="space-y-4 pt-4">
      <Card title="Bugungi harakatlar">
        {error ? (
          <p className="text-[var(--color-danger)]">{extractErrorMessage(error)}</p>
        ) : rows.length === 0 ? (
          <EmptyState title="Bugun harakatlar yo'q" />
        ) : (
          <DataTable>
            <DataTableHead>
              <tr>
                <th className="px-4 py-3">Vaqt</th>
                <th className="px-4 py-3">Turi</th>
                <th className="px-4 py-3">Miqdor</th>
                <th className="px-4 py-3">Summa</th>
                <th className="px-4 py-3">Nakladnoy</th>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3">{formatDateTime(r.created_at)}</td>
                  <td className="px-4 py-3">
                    {movementTypeLabel(r.movement_type)}
                  </td>
                  <td className="px-4 py-3">{formatQty(r.total_qty)}</td>
                  <td className="px-4 py-3">{formatMoney(r.total_amount)}</td>
                  <td className="px-4 py-3">{r.receipt_number}</td>
                </tr>
              ))}
            </DataTableBody>
          </DataTable>
        )}
      </Card>
    </div>
  )
}

function OfflineTab() {
  const { online, count, syncing, sync, lastSync } = useOfflineQueue()

  return (
    <div className="space-y-4 pt-4">
      <Card title="Tarmoq va navbat">
        <div className="flex flex-wrap items-center gap-3">
          <Badge tone={online ? 'success' : 'warning'}>
            {online ? 'Onlayn' : 'Oflayn'}
          </Badge>
          <span className="text-sm text-[var(--color-muted)]">
            Navbatda: {count} ta yozuv
          </span>
          <Button
            variant="secondary"
            loading={syncing}
            disabled={!online || count === 0}
            onClick={() => void sync()}
          >
            Qo&apos;lda sinxronlash
          </Button>
        </div>
        {!online && (
          <p className="mt-4 text-sm text-amber-800">
            Oflayn rejim — ma&apos;lumotlar navbatda saqlanmoqda
          </p>
        )}
        {lastSync && (
          <p className="mt-3 text-sm text-[var(--color-muted)]">
            Oxirgi sinxronlash: {lastSync.success} muvaffaqiyatli,{' '}
            {lastSync.failed} xato
          </p>
        )}
      </Card>
    </div>
  )
}