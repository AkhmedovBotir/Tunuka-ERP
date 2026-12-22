import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { fetchCategories } from '../api/categories'
import {
  createStockMovement,
  createWarehouseItem,
  deleteStockMovement,
  deleteWarehouseItem,
  fetchStockMovements,
  fetchSupplierDebtPayments,
  fetchSupplierDebts,
  fetchSuppliers,
  fetchWarehouseItems,
  repaySupplierDebt,
  updateStockMovement,
  updateWarehouseItem,
  type SupplierDebt,
} from '../api/warehouse'
import { fetchReceiptSettings } from '../api/settings'
import { useAuth } from '../auth/AuthContext'
import { DebtsTab } from './OrdersPage'
import { Card } from '../components/ui/Card'
import { Spinner } from '../components/ui/Spinner'
import {
  IconEdit,
  IconEye,
  IconPay,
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
import { DataTable, DataTableBody, DataTableHead } from '../components/ui/DataTable'
import { ExportButton } from '../components/ui/ExportButton'
import { FilterTh } from '../components/ui/FilterTh'
import { SortTh } from '../components/ui/SortTh'
import { useClientTable } from '../hooks/useClientTable'
import { extractErrorMessage } from '../api/client'
import { withOfflineQueue, useOfflineQueue } from '../offline/useOffline'
import { MoneyInput } from '../components/ui/MoneyInput'
import { formatDateTime, formatMoney, formatQty } from '../utils/format'
import {
  canSeeCostPrices,
  canSeeDebtLedger,
} from '../utils/roles'
import { normalizeWarehouseUnit, type WarehouseUnit } from '../utils/brigade'
import type { StockMovement, Supplier, WarehouseItem } from '../types'

const WAREHOUSE_UNITS: WarehouseUnit[] = ['metr', 'kg', 'dona']

const KIRIM_PAYMENTS = [
  { value: 'cash', label: 'Naqd' },
  { value: 'transfer', label: "O'tkazma" },
  { value: 'nasiya', label: 'Nasiya' },
] as const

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

export function WarehouseStockInPage() {
  const qc = useQueryClient()
  const { data: items, isLoading: itemsLoading } = useQuery({
    queryKey: ['warehouse', 'items'],
    queryFn: fetchWarehouseItems,
  })
  const { data: suppliers, isLoading: suppliersLoading } = useQuery({
    queryKey: ['warehouse', 'suppliers'],
    queryFn: fetchSuppliers,
  })
  const {
    data: movements,
    isLoading: movementsLoading,
    error: movementsError,
    refetch: refetchMovements,
  } = useQuery({
    queryKey: ['warehouse', 'movements', 'in_factory'],
    queryFn: () =>
      fetchStockMovements({ movement_type: 'in_factory', limit: 500 }),
  })
  const [createOpen, setCreateOpen] = useState(false)
  const [editItem, setEditItem] = useState<StockMovement | null>(null)
  const [deleteItem, setDeleteItem] = useState<StockMovement | null>(null)
  const [viewItemId, setViewItemId] = useState<number | null>(null)

  const deleteMut = useMutation({
    mutationFn: (id: number) => deleteStockMovement(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['warehouse'] })
      setDeleteItem(null)
    },
  })

  const activeItems = (items ?? []).filter((i) => i.is_active)
  const itemById = useMemo(() => {
    const map = new Map<number, WarehouseItem>()
    for (const item of items ?? []) map.set(item.id, item)
    return map
  }, [items])
  const supplierById = useMemo(() => {
    const map = new Map<number, Supplier>()
    for (const s of suppliers ?? []) map.set(s.id, s)
    return map
  }, [suppliers])

  const viewItem = viewItemId != null ? itemById.get(viewItemId) : undefined
  const viewMovements = useMemo(() => {
    if (viewItemId == null) return []
    return (movements ?? [])
      .filter((m) => m.item_id === viewItemId)
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      )
  }, [movements, viewItemId])

  /** Har mahsulot — bitta qator; narx/vaqt/yetkazuvchi = oxirgi kirim */
  const productRows = useMemo(() => {
    const byItem = new Map<
      number,
      {
        item_id: number
        latest: StockMovement
        total_qty: number
        total_amount: number
        total_debt: number
      }
    >()
    for (const m of movements ?? []) {
      const prev = byItem.get(m.item_id)
      const qty = Number(m.total_qty) || 0
      const amount = Number(m.total_amount) || 0
      const debt = Number(m.debt_amount) || 0
      if (!prev) {
        byItem.set(m.item_id, {
          item_id: m.item_id,
          latest: m,
          total_qty: qty,
          total_amount: amount,
          total_debt: debt,
        })
        continue
      }
      prev.total_qty += qty
      prev.total_amount += amount
      prev.total_debt += debt
      if (
        new Date(m.created_at).getTime() >
        new Date(prev.latest.created_at).getTime()
      ) {
        prev.latest = m
      }
    }
    return Array.from(byItem.values()).sort(
      (a, b) =>
        new Date(b.latest.created_at).getTime() -
        new Date(a.latest.created_at).getTime(),
    )
  }, [movements])

  const table = useClientTable({
    rows: productRows,
    filterFns: {
      product: (row, v) => {
        const name = itemById.get(row.item_id)?.name ?? `#${row.item_id}`
        return name.toLowerCase().includes(v.toLowerCase())
      },
      supplier: (row, v) => {
        if (!v) return true
        if (v === '__none__') return row.latest.supplier_id == null
        return String(row.latest.supplier_id ?? '') === v
      },
      nasiya: (row, v) => {
        const has = row.total_debt > 0
        if (v === 'ha') return has
        if (v === "yo'q" || v === 'yoq') return !has
        return true
      },
    },
    sortFns: {
      time: (a, b) =>
        new Date(a.latest.created_at).getTime() -
        new Date(b.latest.created_at).getTime(),
      product: (a, b) =>
        (itemById.get(a.item_id)?.name ?? '').localeCompare(
          itemById.get(b.item_id)?.name ?? '',
        ),
      amount: (a, b) => a.total_amount - b.total_amount,
      nasiya: (a, b) => a.total_debt - b.total_debt,
    },
    defaultSortKey: 'time',
    defaultSortDir: 'desc',
  })

  const loadError = movementsError

  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <PageHeader
        title="Kirim"
        subtitle="Kelgan mahsulotni ombor zaxirasiga yozing."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ExportButton
              path="/exports/warehouse/kirim.xlsx"
              filename="kirim.xlsx"
            />
            <Button onClick={() => setCreateOpen(true)}>Yangi kirim</Button>
          </div>
        }
      />

      <Card title="Kirimlar">
        {movementsLoading || itemsLoading || suppliersLoading ? (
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
        ) : productRows.length === 0 ? (
          <EmptyState
            title="Hali kirim yo'q"
            description="Yangi kirim tugmasi orqali birinchi yozuvni qo'shing."
            action={
              <Button onClick={() => setCreateOpen(true)}>Yangi kirim</Button>
            }
          />
        ) : table.rows.length === 0 ? (
          <EmptyState
            title="Filter bo‘yicha topilmadi"
            action={
              table.filtersActive ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => table.clearFilters()}
                >
                  Filterni tozalash
                </Button>
              ) : null
            }
          />
        ) : (
          <DataTable>
            <DataTableHead>
              <tr>
                <SortTh
                  label="Vaqt"
                  sortKey="time"
                  activeKey={table.sortKey}
                  dir={table.sortDir}
                  onSort={table.onSort}
                />
                <FilterTh
                  label="Mahsulot"
                  active={!!table.filters.product}
                  open={table.openFilter === 'product'}
                  onToggle={() => table.toggleFilter('product')}
                >
                  <Input
                    value={table.filters.product ?? ''}
                    onChange={(e) => table.setFilter('product', e.target.value)}
                    placeholder="Mahsulot..."
                  />
                  <div className="mt-1">
                    <SortTh
                      label="Saralash"
                      sortKey="product"
                      activeKey={table.sortKey}
                      dir={table.sortDir}
                      onSort={table.onSort}
                    inline={true}
                    />
                  </div>
                </FilterTh>
                <FilterTh
                  label="Yetkazib beruvchi"
                  active={!!table.filters.supplier}
                  open={table.openFilter === 'supplier'}
                  onToggle={() => table.toggleFilter('supplier')}
                >
                  <select
                    value={table.filters.supplier ?? ''}
                    onChange={(e) =>
                      table.setFilter('supplier', e.target.value)
                    }
                    className="w-full rounded-lg border border-[var(--color-border)] bg-white px-2 py-1.5 text-xs outline-none focus:border-[var(--color-accent)]"
                  >
                    <option value="">Barchasi</option>
                    {(suppliers ?? []).map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {s.name}
                      </option>
                    ))}
                    <option value="__none__">Yetkazib beruvchisiz</option>
                  </select>
                </FilterTh>
                <th className="px-4 py-3">Miqdor</th>
                <th className="px-4 py-3">Kirim narxi</th>
                <SortTh
                  label="Summa"
                  sortKey="amount"
                  activeKey={table.sortKey}
                  dir={table.sortDir}
                  onSort={table.onSort}
                />
                <FilterTh
                  label="Nasiya"
                  active={!!table.filters.nasiya}
                  open={table.openFilter === 'nasiya'}
                  onToggle={() => table.toggleFilter('nasiya')}
                >
                  <select
                    value={table.filters.nasiya ?? ''}
                    onChange={(e) => table.setFilter('nasiya', e.target.value)}
                    className="w-full rounded-lg border border-[var(--color-border)] px-2 py-1.5 text-xs outline-none focus:border-[var(--color-accent)]"
                  >
                    <option value="">Barchasi</option>
                    <option value="ha">Ha</option>
                    <option value="yo'q">Yo‘q</option>
                  </select>
                  <div className="mt-1">
                    <SortTh
                      label="Saralash"
                      sortKey="nasiya"
                      activeKey={table.sortKey}
                      dir={table.sortDir}
                      onSort={table.onSort}
                    inline={true}
                    />
                  </div>
                </FilterTh>
                <th className="px-4 py-3 text-right">Amallar</th>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {table.rows.map((row) => {
                const r = row.latest
                const item = itemById.get(row.item_id)
                const supplier =
                  r.supplier_id != null
                    ? supplierById.get(r.supplier_id)
                    : undefined
                return (
                  <tr key={row.item_id}>
                    <td className="px-4 py-3">
                      {formatDateTime(r.created_at)}
                    </td>
                    <td className="px-4 py-3 font-medium">
                      {item?.name ?? `#${row.item_id}`}
                    </td>
                    <td className="px-4 py-3 text-[var(--color-muted)]">
                      {supplier?.name ??
                        (r.supplier_id != null ? `#${r.supplier_id}` : '—')}
                    </td>
                    <td className="px-4 py-3">
                      {formatQty(row.total_qty, item?.unit)}
                    </td>
                    <td className="px-4 py-3">
                      {formatMoney(r.unit_price)}
                    </td>
                    <td className="px-4 py-3">
                      {formatMoney(row.total_amount)}
                    </td>
                    <td className="px-4 py-3">
                      {row.total_debt > 0 ? (
                        <Badge tone="warning">
                          {formatMoney(row.total_debt)}
                        </Badge>
                      ) : (
                        <span className="text-[var(--color-muted)]">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <RowActions>
                        <IconButton
                          label="Kirimlarni ko‘rish"
                          onClick={() => setViewItemId(row.item_id)}
                        >
                          <IconEye size={16} />
                        </IconButton>
                        <IconButton
                          label="Oxirgi kirimni tahrirlash"
                          onClick={() => setEditItem(r)}
                        >
                          <IconEdit size={16} />
                        </IconButton>
                        <IconButton
                          label="Oxirgi kirimni o'chirish"
                          tone="danger"
                          onClick={() => setDeleteItem(r)}
                        >
                          <IconTrash size={16} />
                        </IconButton>
                      </RowActions>
                    </td>
                  </tr>
                )
              })}
            </DataTableBody>
          </DataTable>
        )}
      </Card>

      <Modal
        open={viewItemId != null}
        onClose={() => setViewItemId(null)}
        size="lg"
        title={
          viewItem
            ? `${viewItem.name} · kirim tarixi`
            : viewItemId != null
              ? `#${viewItemId} · kirim tarixi`
              : 'Kirim tarixi'
        }
        footer={
          <Button
            variant="secondary"
            type="button"
            onClick={() => setViewItemId(null)}
          >
            Yopish
          </Button>
        }
      >
        {viewMovements.length === 0 ? (
          <EmptyState title="Bu mahsulot uchun kirim yo‘q" />
        ) : (
          <ul className="space-y-3">
            {viewMovements.map((m) => {
              const supplier =
                m.supplier_id != null
                  ? supplierById.get(m.supplier_id)
                  : undefined
              const debt = Number(m.debt_amount) || 0
              const pay =
                m.payment_type === 'nasiya'
                  ? 'Nasiya'
                  : m.payment_type === 'transfer'
                    ? "O'tkazma"
                    : m.payment_type === 'cash'
                      ? 'Naqd'
                      : m.payment_type || '—'
              return (
                <li
                  key={m.id}
                  className="rounded-xl border border-[var(--color-border)] bg-white px-3.5 py-3 sm:px-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-semibold text-[var(--color-ink)]">
                        {formatDateTime(m.created_at)}
                      </p>
                      <p className="text-xs text-[var(--color-muted)]">
                        {supplier?.name ??
                          (m.supplier_id != null
                            ? `#${m.supplier_id}`
                            : 'Yetkazib beruvchi yo‘q')}
                        {m.receipt_number ? ` · #${m.receipt_number}` : ''}
                      </p>
                    </div>
                    <RowActions>
                      <IconButton
                        label="Tahrirlash"
                        onClick={() => {
                          setViewItemId(null)
                          setEditItem(m)
                        }}
                      >
                        <IconEdit size={16} />
                      </IconButton>
                      <IconButton
                        label="O'chirish"
                        tone="danger"
                        onClick={() => {
                          setViewItemId(null)
                          setDeleteItem(m)
                        }}
                      >
                        <IconTrash size={16} />
                      </IconButton>
                    </RowActions>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                        Miqdor
                      </p>
                      <p className="font-medium">
                        {formatQty(m.total_qty, viewItem?.unit)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                        Narx
                      </p>
                      <p className="font-medium">{formatMoney(m.unit_price)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                        Summa
                      </p>
                      <p className="font-medium">{formatMoney(m.total_amount)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                        To‘lov
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 font-medium">
                        <span>{pay}</span>
                        {debt > 0 ? (
                          <Badge tone="warning">{formatMoney(debt)}</Badge>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Modal>

      <StockInModal
        open={createOpen}
        items={activeItems}
        suppliers={suppliers ?? []}
        loadingItems={itemsLoading || suppliersLoading}
        onClose={() => setCreateOpen(false)}
        onSuccess={() => {
          setCreateOpen(false)
          void qc.invalidateQueries({ queryKey: ['warehouse'] })
        }}
      />

      <StockInModal
        open={editItem != null}
        initial={editItem}
        items={activeItems}
        suppliers={suppliers ?? []}
        loadingItems={itemsLoading || suppliersLoading}
        onClose={() => setEditItem(null)}
        onSuccess={() => {
          setEditItem(null)
          void qc.invalidateQueries({ queryKey: ['warehouse'] })
        }}
      />

      <ConfirmModal
        open={deleteItem != null}
        title="Kirimni o‘chirish"
        message={
          deleteItem
            ? `${itemById.get(deleteItem.item_id)?.name ?? 'Kirim'} o‘chirilsinmi? Zaxira kamayadi.`
            : ''
        }
        confirmLabel="O‘chirish"
        loading={deleteMut.isPending}
        onClose={() => setDeleteItem(null)}
        onConfirm={() => {
          if (deleteItem) deleteMut.mutate(deleteItem.id)
        }}
      />
      {deleteMut.isError ? (
        <p className="text-sm text-[var(--color-danger)]">
          {extractErrorMessage(deleteMut.error)}
        </p>
      ) : null}
    </div>
  )
}

function StockInModal({
  open,
  initial,
  items,
  suppliers,
  loadingItems,
  onClose,
  onSuccess,
}: {
  open: boolean
  initial?: StockMovement | null
  items: WarehouseItem[]
  suppliers: Supplier[]
  loadingItems: boolean
  onClose: () => void
  onSuccess: () => void
}) {
  const isEdit = initial != null
  const [itemId, setItemId] = useState('')
  const [supplierId, setSupplierId] = useState('')
  const [qty, setQty] = useState('')
  const [inPrice, setInPrice] = useState('')
  const [outPrice, setOutPrice] = useState('')
  const [paymentType, setPaymentType] = useState('cash')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [hydrated, setHydrated] = useState(false)

  const selected = items.find((i) => String(i.id) === itemId)
  const totalAmount = Math.round(
    (Number(qty) || 0) * (Number(inPrice) || 0),
  )
  const isNasiya = paymentType === 'nasiya'

  useEffect(() => {
    if (!open) {
      setHydrated(false)
      return
    }
    if (initial) {
      setItemId(String(initial.item_id))
      setSupplierId(initial.supplier_id != null ? String(initial.supplier_id) : '')
      setQty(String(Number(initial.total_qty) || ''))
      setInPrice(String(Math.round(Number(initial.unit_price) || 0)))
      const item = items.find((i) => i.id === initial.item_id)
      setOutPrice(String(Math.round(Number(item?.sell_price) || 0)))
      setPaymentType(initial.payment_type || 'cash')
    } else {
      setItemId('')
      setSupplierId('')
      setQty('')
      setInPrice('')
      setOutPrice('')
      setPaymentType('cash')
    }
    setError('')
    setSaving(false)
    setHydrated(true)
  }, [open, initial, items])

  useEffect(() => {
    if (!open || !hydrated || isEdit) return
    if (!selected) {
      setInPrice('')
      setOutPrice('')
      return
    }
    setInPrice(String(Math.round(Number(selected.cost_price) || 0)))
    setOutPrice(String(Math.round(Number(selected.sell_price) || 0)))
  }, [selected, open, hydrated, isEdit])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    const item = items.find((i) => String(i.id) === itemId)
    if (!item) {
      setError('Mahsulotni tanlang')
      return
    }
    const supplier = suppliers.find((s) => String(s.id) === supplierId)
    if (!supplier) {
      setError('Yetkazib beruvchini tanlang')
      return
    }
    const totalQty = Number(qty)
    if (!Number.isFinite(totalQty) || totalQty <= 0) {
      setError("Miqdor 0 dan katta bo'lishi kerak")
      return
    }
    const unitPrice = Number(inPrice) || 0
    const sellPrice = Number(outPrice) || 0
    if (unitPrice < 0 || sellPrice < 0) {
      setError('Narx manfiy bo‘lishi mumkin emas')
      return
    }

    setSaving(true)
    try {
      if (isEdit && initial) {
        await updateStockMovement(initial.id, {
          item_id: item.id,
          supplier_id: supplier.id,
          input_qty: totalQty,
          total_qty: totalQty,
          unit_price: unitPrice,
          total_amount: Math.round(totalQty * unitPrice),
          sell_price: sellPrice,
        })
      } else {
        const total = Math.round(totalQty * unitPrice)
        const nasiya = paymentType === 'nasiya'
        const body = {
          movement_type: 'in_factory',
          item_id: item.id,
          supplier_id: supplier.id,
          input_qty: totalQty,
          waste_qty: 0,
          total_qty: totalQty,
          unit_price: unitPrice,
          total_amount: total,
          paid_amount: nasiya ? 0 : total,
          debt_amount: nasiya ? total : 0,
          payment_type: paymentType,
          sell_price: sellPrice,
        }
        await withOfflineQueue(
          'Kirim',
          '/warehouse/movements',
          'POST',
          body,
          (clientRequestId) =>
            createStockMovement({ ...body, client_request_id: clientRequestId }),
        )
      }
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
      title={isEdit ? 'Kirimni tahrirlash' : 'Yangi kirim'}
      footer={
        <>
          <Button variant="secondary" type="button" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" form="stock-in-form" loading={saving}>
            {isEdit ? 'Saqlash' : 'Kirim qilish'}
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
          <Select
            label="Yetkazib beruvchi"
            value={supplierId}
            onChange={(e) => setSupplierId(e.target.value)}
            required
          >
            <option value="">Tanlang</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.phone ? ` · ${s.phone}` : ''}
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
          <div className="grid gap-3 sm:grid-cols-2">
            <MoneyInput
              label="Kirim narxi"
              value={inPrice}
              onValueChange={setInPrice}
            />
            <MoneyInput
              label="Chiqim narxi"
              value={outPrice}
              onValueChange={setOutPrice}
            />
          </div>
          {!isEdit && (
            <div className="space-y-2 border-t border-[var(--color-border)] pt-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-[var(--color-muted)]">Jami</span>
                <span className="font-semibold">{formatMoney(totalAmount)}</span>
              </div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                To‘lov
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {KIRIM_PAYMENTS.map((p) => {
                  const active = paymentType === p.value
                  return (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => setPaymentType(p.value)}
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
              {isNasiya ? (
                <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Nasiya: yetkazib beruvchiga qarz {formatMoney(totalAmount)}.
                  Keyin Nasiya bo‘limidan to‘lab borasiz.
                </p>
              ) : (
                <p className="text-xs text-[var(--color-muted)]">
                  {paymentType === 'transfer' ? "O'tkazma" : 'Naqd'} — to‘liq to‘langan.
                </p>
              )}
            </div>
          )}
          {items.length === 0 && (
            <p className="text-sm text-amber-800">
              Avval Katalog → Mahsulotlar bo&apos;limida mahsulot yarating.
            </p>
          )}
          {suppliers.length === 0 && (
            <p className="text-sm text-amber-800">
              Avval Ombor → Yetkazib beruvchilar bo&apos;limida yozuv qo&apos;shing.
            </p>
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
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <PageHeader
        title="Nasiya"
        subtitle="Ombor chiqimi va sotuvdagi mijoz qarzlari. Yetkazib beruvchi nasiyasi — Ombor → Yetkazib beruvchilar."
      />
      <DebtsTab title="Mijoz nasiyasi" />
    </div>
  )
}

export function SupplierDebtsTab({ embedded = false }: { embedded?: boolean }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['supplier-debts'],
    queryFn: () => fetchSupplierDebts(true),
  })
  const [selected, setSelected] = useState<SupplierDebt | null>(null)
  const [debtTab, setDebtTab] = useState('pay')

  const table = useClientTable({
    rows: data ?? [],
    filterFns: {
      supplier: (d, v) =>
        (d.supplier_name || '').toLowerCase().includes(v.toLowerCase()),
      phone: (d, v) =>
        (d.supplier_phone || '').toLowerCase().includes(v.toLowerCase()),
      item: (d, v) =>
        (d.receipt_number || '').toLowerCase().includes(v.toLowerCase()) ||
        (d.item_name || '').toLowerCase().includes(v.toLowerCase()),
    },
    sortFns: {
      supplier: (a, b) =>
        (a.supplier_name || '').localeCompare(b.supplier_name || ''),
      remaining: (a, b) => a.remaining_amount - b.remaining_amount,
    },
    defaultSortKey: 'remaining',
    defaultSortDir: 'desc',
  })

  useEffect(() => {
    if (!selected || !data) return
    const fresh = data.find((d) => d.id === selected.id)
    if (!fresh || fresh.is_paid_off) {
      setSelected(null)
      return
    }
    if (fresh.remaining_amount !== selected.remaining_amount) {
      setSelected(fresh)
    }
  }, [data, selected])

  function openDebt(debt: SupplierDebt, tab: 'pay' | 'history' = 'pay') {
    setDebtTab(tab)
    setSelected(debt)
  }

  const body = (
    <>
      {isLoading ? (
        <Spinner />
      ) : error ? (
        <p className="text-[var(--color-danger)]">{extractErrorMessage(error)}</p>
      ) : (data ?? []).length === 0 ? (
        <EmptyState title="To‘lanmagan yetkazib beruvchi qarzlari yo‘q" />
      ) : table.rows.length === 0 ? (
        <EmptyState
          title="Filter bo‘yicha topilmadi"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => table.clearFilters()}
            >
              Filtrni tozalash
            </Button>
          }
        />
      ) : (
        <DataTable>
          <DataTableHead>
            <tr>
              <FilterTh
                label="Yetkazib beruvchi"
                active={!!table.filters.supplier}
                open={table.openFilter === 'supplier'}
                onToggle={() => table.toggleFilter('supplier')}
              >
                <Input
                  value={table.filters.supplier ?? ''}
                  onChange={(e) => table.setFilter('supplier', e.target.value)}
                  placeholder="Nomi..."
                />
                <div className="mt-1">
                  <SortTh
                    label="Saralash"
                    sortKey="supplier"
                    activeKey={table.sortKey}
                    dir={table.sortDir}
                    onSort={table.onSort}
                    inline
                  />
                </div>
              </FilterTh>
              <FilterTh
                label="Telefon"
                active={!!table.filters.phone}
                open={table.openFilter === 'phone'}
                onToggle={() => table.toggleFilter('phone')}
              >
                <Input
                  value={table.filters.phone ?? ''}
                  onChange={(e) => table.setFilter('phone', e.target.value)}
                  placeholder="Telefon..."
                />
              </FilterTh>
              <FilterTh
                label="Kirim / mahsulot"
                active={!!table.filters.item}
                open={table.openFilter === 'item'}
                onToggle={() => table.toggleFilter('item')}
              >
                <Input
                  value={table.filters.item ?? ''}
                  onChange={(e) => table.setFilter('item', e.target.value)}
                  placeholder="Chek / mahsulot..."
                />
              </FilterTh>
              <SortTh
                label="Qolgan qarz"
                sortKey="remaining"
                activeKey={table.sortKey}
                dir={table.sortDir}
                onSort={table.onSort}
              />
              <th className="px-4 py-3 text-right">Amallar</th>
            </tr>
          </DataTableHead>
          <DataTableBody>
            {table.rows.map((d) => (
              <tr key={d.id}>
                <td className="px-4 py-3">
                  {d.supplier_name ?? `ID ${d.supplier_id}`}
                </td>
                <td className="px-4 py-3">{d.supplier_phone ?? '—'}</td>
                <td className="px-4 py-3">
                  {d.receipt_number ? (
                    <button
                      type="button"
                      className="font-medium text-[var(--color-accent)] hover:underline"
                      onClick={() => openDebt(d, 'history')}
                    >
                      #{d.receipt_number}
                      {d.item_name ? ` · ${d.item_name}` : ''}
                    </button>
                  ) : d.notes ? (
                    <span className="text-sm text-[var(--color-muted)]">
                      {d.notes}
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="px-4 py-3">
                  <Badge tone={d.remaining_amount > 0 ? 'warning' : 'success'}>
                    {formatMoney(d.remaining_amount)}
                  </Badge>
                </td>
                <td className="px-4 py-3 text-right">
                  <RowActions>
                    <IconButton
                      label="Batafsil / tarix"
                      onClick={() => openDebt(d, 'history')}
                    >
                      <IconEye size={16} />
                    </IconButton>
                    <IconButton
                      label="To‘lov"
                      tone="accent"
                      onClick={() => openDebt(d, 'pay')}
                    >
                      <IconPay size={16} />
                    </IconButton>
                  </RowActions>
                </td>
              </tr>
            ))}
          </DataTableBody>
        </DataTable>
      )}
      <SupplierDebtDetailModal
        debt={selected}
        initialTab={debtTab}
        onClose={() => setSelected(null)}
      />
    </>
  )

  if (embedded) {
    return <div className="space-y-4">{body}</div>
  }

  return (
    <div className="space-y-4">
      <Card title="Yetkazib beruvchi nasiyasi">{body}</Card>
    </div>
  )
}

function SupplierDebtDetailModal({
  debt,
  initialTab,
  onClose,
}: {
  debt: SupplierDebt | null
  initialTab: string
  onClose: () => void
}) {
  const qc = useQueryClient()
  const open = debt != null
  const remaining = debt?.remaining_amount ?? 0
  const [tab, setTab] = useState(initialTab)
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('cash')
  const [formError, setFormError] = useState('')
  const paymentAmount = Number(amount) || 0

  const { data: payments, isLoading: paymentsLoading } = useQuery({
    queryKey: ['supplier-debt', debt?.id, 'payments'],
    queryFn: () => fetchSupplierDebtPayments(debt!.id),
    enabled: open && debt != null,
  })

  useEffect(() => {
    if (!open || !debt) {
      setAmount('')
      setMethod('cash')
      setFormError('')
      return
    }
    setTab(initialTab)
    setAmount(remaining > 0 ? String(Math.round(remaining)) : '')
    setMethod('cash')
    setFormError('')
  }, [open, debt, remaining, initialTab])

  const mut = useMutation({
    mutationFn: () => {
      if (paymentAmount <= 0) {
        throw new Error("Summa 0 dan katta bo'lishi kerak")
      }
      if (paymentAmount > remaining + 0.01) {
        throw new Error(
          `Qolgan qarz: ${formatMoney(remaining)}. Undan ko'p to'lab bo'lmaydi.`,
        )
      }
      return repaySupplierDebt({
        debt_id: debt!.id,
        amount: paymentAmount,
        payment_method: method,
      })
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['supplier-debts'] })
      void qc.invalidateQueries({
        queryKey: ['supplier-debt', debt?.id, 'payments'],
      })
      void qc.invalidateQueries({
        queryKey: ['warehouse', 'movements', 'in_factory'],
      })
      setTab('history')
      setFormError('')
    },
    onError: (err) => setFormError(extractErrorMessage(err)),
  })

  const tabs = [
    { id: 'pay', label: "To'lov" },
    {
      id: 'history',
      label: `To'lovlar tarixi${payments?.length ? ` (${payments.length})` : ''}`,
    },
  ]

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        debt
          ? `${debt.supplier_name ?? 'Yetkazib beruvchi'} · qarz`
          : 'Qarz'
      }
      footer={
        tab === 'pay' ? (
          <>
            <Button variant="secondary" type="button" onClick={onClose}>
              Yopish
            </Button>
            <Button
              type="button"
              loading={mut.isPending}
              onClick={() => mut.mutate()}
            >
              To‘lash
            </Button>
          </>
        ) : (
          <Button variant="secondary" type="button" onClick={onClose}>
            Yopish
          </Button>
        )
      }
    >
      {debt && (
        <div className="space-y-4">
          <div className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <p className="text-[var(--color-muted)]">Telefon</p>
              <p>{debt.supplier_phone ?? '—'}</p>
            </div>
            <div>
              <p className="text-[var(--color-muted)]">Qolgan</p>
              <p className="font-semibold text-amber-800">
                {formatMoney(debt.remaining_amount)}
              </p>
            </div>
            <div>
              <p className="text-[var(--color-muted)]">Asl qarz</p>
              <p>{formatMoney(debt.original_amount)}</p>
            </div>
            <div>
              <p className="text-[var(--color-muted)]">Kirim</p>
              <p>
                {debt.receipt_number
                  ? `#${debt.receipt_number}`
                  : '—'}
                {debt.item_name ? ` · ${debt.item_name}` : ''}
              </p>
            </div>
          </div>

          <div className="flex gap-2 border-b border-[var(--color-border)]">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${
                  tab === t.id
                    ? 'border-[var(--color-accent)] text-[var(--color-accent)]'
                    : 'border-transparent text-[var(--color-muted)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'pay' ? (
            <div className="space-y-3">
              <MoneyInput
                label="Summa"
                value={amount}
                onValueChange={setAmount}
              />
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { value: 'cash', label: 'Naqd' },
                    { value: 'transfer', label: "O'tkazma" },
                  ] as const
                ).map((p) => {
                  const active = method === p.value
                  return (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => setMethod(p.value)}
                      className={`rounded-xl border-2 px-2 py-2 text-sm font-semibold ${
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
            </div>
          ) : paymentsLoading ? (
            <Spinner />
          ) : !payments?.length ? (
            <EmptyState title="Hali to‘lov yo‘q" />
          ) : (
            <ul className="divide-y divide-[var(--color-border)] text-sm">
              {payments.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-3 py-2"
                >
                  <div>
                    <p className="font-medium">{formatMoney(p.amount)}</p>
                    <p className="text-xs text-[var(--color-muted)]">
                      {p.payment_method === 'transfer' ? "O'tkazma" : 'Naqd'} ·{' '}
                      {formatDateTime(p.created_at)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Modal>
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

  const items = data ?? []
  const table = useClientTable({
    rows: items,
    filterFns: {
      name: (i, v) => i.name.toLowerCase().includes(v.toLowerCase()),
      category: (i, v) =>
        categoryName(i.category).toLowerCase().includes(v.toLowerCase()),
    },
    sortFns: {
      name: (a, b) => a.name.localeCompare(b.name),
      category: (a, b) =>
        categoryName(a.category).localeCompare(categoryName(b.category)),
      stock: (a, b) => Number(a.stock_qty) - Number(b.stock_qty),
      sell: (a, b) => Number(a.sell_price) - Number(b.sell_price),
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

  return (
    <div className="space-y-4 pt-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <p className="text-sm text-[var(--color-muted)]">
          Tunika metri (eni):{' '}
          <span className="font-medium text-[var(--color-primary)]">
            {tunikaMeter} m
          </span>{' '}
          — Sozlamalardan o‘zgartiriladi
        </p>
        <Button className="w-full sm:w-auto" onClick={() => setCreateOpen(true)}>
          Yangi tovar
        </Button>
      </div>

      <Card title="Ombor ro'yxati" flushTable>
        {items.length === 0 ? (
          <EmptyState
            title="Tovarlar topilmadi"
            description="Backend ulanishi yoki seed ma'lumotlarini tekshiring."
            action={
              <Button onClick={() => setCreateOpen(true)}>Yangi tovar</Button>
            }
          />
        ) : table.rows.length === 0 ? (
          <EmptyState
          title="Filter bo‘yicha topilmadi"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => table.clearFilters()}
            >
              Filtrni tozalash
            </Button>
          }
        />
        ) : (
          <DataTable>
            <DataTableHead>
              <tr>
                <FilterTh
                  label="Nomi"
                  active={!!table.filters.name}
                  open={table.openFilter === 'name'}
                  onToggle={() => table.toggleFilter('name')}
                >
                  <Input
                    value={table.filters.name ?? ''}
                    onChange={(e) => table.setFilter('name', e.target.value)}
                    placeholder="Nomi..."
                  />
                  <div className="mt-1">
                    <SortTh
                      label="Saralash"
                      sortKey="name"
                      activeKey={table.sortKey}
                      dir={table.sortDir}
                      onSort={table.onSort}
                      inline
                    />
                  </div>
                </FilterTh>
                <FilterTh
                  label="Kategoriya"
                  active={!!table.filters.category}
                  open={table.openFilter === 'category'}
                  onToggle={() => table.toggleFilter('category')}
                >
                  <Input
                    value={table.filters.category ?? ''}
                    onChange={(e) =>
                      table.setFilter('category', e.target.value)
                    }
                    placeholder="Kategoriya..."
                  />
                </FilterTh>
                <th className="px-4 py-3">Eni</th>
                <SortTh
                  label="Zaxira"
                  sortKey="stock"
                  activeKey={table.sortKey}
                  dir={table.sortDir}
                  onSort={table.onSort}
                />
                {showCost && <th className="px-4 py-3">Kirim</th>}
                <SortTh
                  label="Sotuv"
                  sortKey="sell"
                  activeKey={table.sortKey}
                  dir={table.sortDir}
                  onSort={table.onSort}
                />
                <th className="px-4 py-3 text-right">Amallar</th>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {table.rows.map((item) => (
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
      </form>
    </Modal>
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