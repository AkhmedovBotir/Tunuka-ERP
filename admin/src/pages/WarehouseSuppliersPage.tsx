import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import {
  createSupplier,
  deleteSupplier,
  fetchStockMovements,
  fetchSupplierDebtPayments,
  fetchSupplierDebts,
  fetchSuppliers,
  fetchWarehouseItems,
  updateSupplier,
  type SupplierDebt,
} from '../api/warehouse'
import { extractErrorMessage } from '../api/client'
import { IconEdit, IconEye, IconPlus, IconTrash } from '../components/icons'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ConfirmModal } from '../components/ui/ConfirmModal'
import {
  DataTable,
  DataTableBody,
  DataTableHead,
} from '../components/ui/DataTable'
import { EmptyState } from '../components/ui/EmptyState'
import { ExportButton } from '../components/ui/ExportButton'
import { FilterTh } from '../components/ui/FilterTh'
import { IconButton, RowActions } from '../components/ui/IconButton'
import { Input } from '../components/ui/Input'
import { PhoneInput } from '../components/ui/PhoneInput'
import { Modal } from '../components/ui/Modal'
import { PageHeader } from '../components/ui/PageHeader'
import { SortTh } from '../components/ui/SortTh'
import { Spinner } from '../components/ui/Spinner'
import { Tabs } from '../components/ui/Tabs'
import { useClientTable } from '../hooks/useClientTable'
import { formatDateTime, formatMoney, formatQty } from '../utils/format'
import type { Supplier, WarehouseItem } from '../types'
import { SupplierDebtsTab } from './WarehousePage'

type SupplierPageTab = 'list' | 'nasiya'

function paymentTypeLabel(paymentType: string | null | undefined): string {
  if (paymentType === 'nasiya') return 'Nasiya'
  if (paymentType === 'transfer') return "O'tkazma"
  if (paymentType === 'cash') return 'Naqd'
  return paymentType || '—'
}

export function WarehouseSuppliersPage() {
  const qc = useQueryClient()
  const [tab, setTab] = useState<SupplierPageTab>('list')
  const { data, isLoading, error } = useQuery({
    queryKey: ['warehouse', 'suppliers'],
    queryFn: fetchSuppliers,
  })
  const [createOpen, setCreateOpen] = useState(false)
  const [editItem, setEditItem] = useState<Supplier | null>(null)
  const [deleteItem, setDeleteItem] = useState<Supplier | null>(null)
  const [viewSupplier, setViewSupplier] = useState<Supplier | null>(null)

  const deleteMut = useMutation({
    mutationFn: (id: number) => deleteSupplier(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['warehouse', 'suppliers'] })
      setDeleteItem(null)
    },
  })

  const table = useClientTable({
    rows: data ?? [],
    filterFns: {
      name: (s, v) => s.name.toLowerCase().includes(v.toLowerCase()),
      phone: (s, v) => (s.phone || '').toLowerCase().includes(v.toLowerCase()),
    },
    sortFns: {
      name: (a, b) => a.name.localeCompare(b.name),
      phone: (a, b) => (a.phone || '').localeCompare(b.phone || ''),
    },
  })

  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <PageHeader
        title="Yetkazib beruvchilar"
        subtitle="Ro‘yxat va nasiya (qarz / to‘lovlar)."
        actions={
          tab === 'list' ? (
            <>
              <ExportButton
                path="/exports/warehouse/suppliers.xlsx"
                filename="yetkazib-beruvchilar.xlsx"
              />
              <Button onClick={() => setCreateOpen(true)}>
                <IconPlus size={16} />
                Yangi
              </Button>
            </>
          ) : undefined
        }
      />

      <Tabs
        tabs={[
          { id: 'list', label: "Ro‘yxat" },
          { id: 'nasiya', label: 'Nasiya' },
        ]}
        active={tab}
        onChange={(id) => setTab(id as SupplierPageTab)}
      />

      {tab === 'list' ? (
        <Card title="Ro‘yxat" flushTable>
          {isLoading ? (
            <Spinner />
          ) : error ? (
            <p className="text-[var(--color-danger)]">
              {extractErrorMessage(error)}
            </p>
          ) : (data ?? []).length === 0 ? (
            <EmptyState title="Hali yetkazib beruvchi yo‘q" />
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
                        inline={true}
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
                    <div className="mt-1">
                      <SortTh
                        label="Saralash"
                        sortKey="phone"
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
                {table.rows.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-medium">
                      <button
                        type="button"
                        onClick={() => setViewSupplier(s)}
                        className="text-left font-semibold text-[var(--color-primary)] transition hover:text-[var(--color-accent)] hover:underline"
                      >
                        {s.name}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-[var(--color-muted)]">
                      {s.phone || '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <RowActions>
                        <IconButton
                          label="Tarix va qabul qilinganlar"
                          onClick={() => setViewSupplier(s)}
                        >
                          <IconEye size={16} />
                        </IconButton>
                        <IconButton
                          label="Tahrirlash"
                          onClick={() => setEditItem(s)}
                        >
                          <IconEdit size={16} />
                        </IconButton>
                        <IconButton
                          label="O'chirish"
                          tone="danger"
                          onClick={() => setDeleteItem(s)}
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
      ) : (
        <Card title="Nasiya — qarz va to‘lovlar">
          <SupplierDebtsTab embedded />
        </Card>
      )}

      <SupplierHistoryModal
        supplier={viewSupplier}
        onClose={() => setViewSupplier(null)}
      />

      <SupplierFormModal
        open={createOpen}
        title="Yangi yetkazib beruvchi"
        onClose={() => setCreateOpen(false)}
        onSave={async (payload) => {
          await createSupplier(payload)
          void qc.invalidateQueries({ queryKey: ['warehouse', 'suppliers'] })
          setCreateOpen(false)
        }}
      />

      <SupplierFormModal
        open={editItem != null}
        title="Tahrirlash"
        initial={editItem}
        onClose={() => setEditItem(null)}
        onSave={async (payload) => {
          if (!editItem) return
          await updateSupplier(editItem.id, payload)
          void qc.invalidateQueries({ queryKey: ['warehouse', 'suppliers'] })
          setEditItem(null)
        }}
      />

      <ConfirmModal
        open={deleteItem != null}
        title="O‘chirish"
        message={deleteItem ? `«${deleteItem.name}» o‘chirilsinmi?` : ''}
        confirmLabel="O‘chirish"
        loading={deleteMut.isPending}
        onClose={() => setDeleteItem(null)}
        onConfirm={() => {
          if (deleteItem) deleteMut.mutate(deleteItem.id)
        }}
      />
    </div>
  )
}

function SupplierHistoryModal({
  supplier,
  onClose,
}: {
  supplier: Supplier | null
  onClose: () => void
}) {
  const [modalTab, setModalTab] = useState<'movements' | 'debts'>('movements')
  const [selectedDebt, setSelectedDebt] = useState<SupplierDebt | null>(null)

  useEffect(() => {
    if (!supplier) return
    setModalTab('movements')
    setSelectedDebt(null)
  }, [supplier])

  const supplierId = supplier?.id ?? null

  const {
    data: movements,
    isLoading: movLoading,
    error: movError,
  } = useQuery({
    queryKey: ['warehouse', 'movements', 'in_factory', 'supplier', supplierId],
    queryFn: () =>
      fetchStockMovements({
        movement_type: 'in_factory',
        supplier_id: supplierId!,
        limit: 500,
      }),
    enabled: supplierId != null,
  })

  const { data: items } = useQuery({
    queryKey: ['warehouse', 'items'],
    queryFn: fetchWarehouseItems,
    enabled: supplierId != null,
  })

  const { data: allDebts, isLoading: debtsLoading } = useQuery({
    queryKey: ['warehouse', 'supplier-debts', 'all'],
    queryFn: () => fetchSupplierDebts(false),
    enabled: supplierId != null,
  })

  const { data: debtPayments, isLoading: paymentsLoading } = useQuery({
    queryKey: ['warehouse', 'supplier-debt-payments', selectedDebt?.id],
    queryFn: () => fetchSupplierDebtPayments(selectedDebt!.id),
    enabled: selectedDebt != null,
  })

  const itemById = useMemo(() => {
    const map = new Map<number, WarehouseItem>()
    for (const i of items ?? []) map.set(i.id, i)
    return map
  }, [items])

  const supplierDebts = useMemo(
    () => (allDebts ?? []).filter((d) => d.supplier_id === supplierId),
    [allDebts, supplierId],
  )

  const summary = useMemo(() => {
    let totalAmount = 0
    let paidAmount = 0
    let debtAmount = 0
    for (const m of movements ?? []) {
      totalAmount += Number(m.total_amount) || 0
      paidAmount += Number(m.paid_amount) || 0
      debtAmount += Number(m.debt_amount) || 0
    }
    return {
      count: (movements ?? []).length,
      totalAmount,
      paidAmount,
      debtAmount,
    }
  }, [movements])

  return (
    <Modal
      open={supplier != null}
      onClose={onClose}
      size="2xl"
      title={supplier ? `${supplier.name} · kirim va pullar tarixi` : ''}
      footer={
        <Button variant="secondary" type="button" onClick={onClose}>
          Yopish
        </Button>
      }
    >
      {supplier && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-muted)]/70 px-4 py-3 text-sm">
            <div>
              <p className="font-semibold text-[var(--color-ink)]">
                {supplier.name}
              </p>
              <p className="text-xs text-[var(--color-muted)]">
                Yetkazib beruvchidan qabul qilingan barcha mahsulotlar va to‘lovlar
              </p>
            </div>
            {supplier.phone ? (
              <a
                href={`tel:${supplier.phone.replace(/[^\d+]/g, '')}`}
                className="inline-flex items-center rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-primary)] transition hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
              >
                {supplier.phone}
              </a>
            ) : (
              <span className="text-xs text-[var(--color-muted)]">
                Telefon kiritilmagan
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-[var(--color-border)] bg-white p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                Qabul soni
              </p>
              <p className="mt-1 font-display text-lg font-bold tabular-nums text-[var(--color-primary)]">
                {summary.count} ta
              </p>
            </div>
            <div className="rounded-xl border border-[var(--color-border)] bg-white p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                Jami summa
              </p>
              <p className="mt-1 font-display text-lg font-bold tabular-nums text-[var(--color-ink)]">
                {formatMoney(summary.totalAmount)}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--color-border)] bg-white p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                To‘langan
              </p>
              <p className="mt-1 font-display text-lg font-bold tabular-nums text-emerald-700">
                {formatMoney(summary.paidAmount)}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--color-border)] bg-white p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                Qolgan qarz
              </p>
              <p
                className={`mt-1 font-display text-lg font-bold tabular-nums ${
                  summary.debtAmount > 0 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {formatMoney(summary.debtAmount)}
              </p>
            </div>
          </div>

          <Tabs
            tabs={[
              { id: 'movements', label: `Kirimlar (${summary.count})` },
              { id: 'debts', label: `Nasiya / Qarzlar (${supplierDebts.length})` },
            ]}
            active={modalTab}
            onChange={(id) => {
              setModalTab(id as 'movements' | 'debts')
              setSelectedDebt(null)
            }}
          />

          {modalTab === 'movements' ? (
            movLoading ? (
              <Spinner />
            ) : movError ? (
              <p className="text-sm text-[var(--color-danger)]">
                {extractErrorMessage(movError)}
              </p>
            ) : (movements ?? []).length === 0 ? (
              <EmptyState title="Bu yetkazib beruvchidan hali kirim bo‘lmagan" />
            ) : (
              <div className="overflow-hidden rounded-xl border border-[var(--color-border)] bg-white">
                <DataTable>
                  <DataTableHead>
                    <tr>
                      <th className="px-3.5 py-2.5">Sana va vaqt</th>
                      <th className="px-3.5 py-2.5">Mahsulot</th>
                      <th className="px-3.5 py-2.5">Miqdor</th>
                      <th className="px-3.5 py-2.5">Narx</th>
                      <th className="px-3.5 py-2.5">Jami</th>
                      <th className="px-3.5 py-2.5">To‘langan</th>
                      <th className="px-3.5 py-2.5">Qarz</th>
                      <th className="px-3.5 py-2.5">To‘lov / Chek</th>
                    </tr>
                  </DataTableHead>
                  <DataTableBody>
                    {(movements ?? []).map((m) => {
                      const item = itemById.get(m.item_id)
                      const debt = Number(m.debt_amount) || 0
                      return (
                        <tr key={m.id}>
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-xs text-[var(--color-muted)]">
                            {formatDateTime(m.created_at)}
                          </td>
                          <td className="px-3.5 py-2.5 font-medium text-[var(--color-ink)]">
                            {item?.name ?? `#${m.item_id}`}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 tabular-nums">
                            {formatQty(m.total_qty, item?.unit)}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 tabular-nums text-[var(--color-muted)]">
                            {formatMoney(m.unit_price)}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 font-semibold tabular-nums">
                            {formatMoney(m.total_amount)}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 tabular-nums text-emerald-700">
                            {formatMoney(m.paid_amount)}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 tabular-nums">
                            {debt > 0 ? (
                              <Badge tone="warning">{formatMoney(debt)}</Badge>
                            ) : (
                              <span className="text-[var(--color-muted)]">—</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-xs">
                            <p className="font-medium text-[var(--color-ink)]">
                              {paymentTypeLabel(m.payment_type)}
                            </p>
                            {m.receipt_number ? (
                              <p className="text-[11px] text-[var(--color-muted)]">
                                #{m.receipt_number}
                              </p>
                            ) : null}
                          </td>
                        </tr>
                      )
                    })}
                  </DataTableBody>
                </DataTable>
              </div>
            )
          ) : debtsLoading ? (
            <Spinner />
          ) : supplierDebts.length === 0 ? (
            <EmptyState title="Bu yetkazib beruvchida nasiya qarz yo‘q" />
          ) : (
            <div className="space-y-3">
              {supplierDebts.map((debt) => {
                const isSelected = selectedDebt?.id === debt.id
                const paid = Math.max(
                  0,
                  (Number(debt.original_amount) || 0) -
                    (Number(debt.remaining_amount) || 0),
                )
                return (
                  <div
                    key={debt.id}
                    className="rounded-xl border border-[var(--color-border)] bg-white p-3.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-[var(--color-ink)]">
                            {debt.item_name ?? 'Nasiya kirim'}
                          </p>
                          <Badge tone={debt.is_paid_off ? 'success' : 'warning'}>
                            {debt.is_paid_off ? 'To‘langan' : 'Qarz bor'}
                          </Badge>
                        </div>
                        <p className="text-xs text-[var(--color-muted)]">
                          {formatDateTime(debt.created_at)}
                          {debt.receipt_number ? ` · #${debt.receipt_number}` : ''}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          setSelectedDebt(isSelected ? null : debt)
                        }
                      >
                        {isSelected ? 'Yashirish' : 'To‘lovlar'}
                      </Button>
                    </div>
                    <div className="mt-2.5 grid grid-cols-3 gap-2 text-xs sm:text-sm">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                          Asl qarz
                        </p>
                        <p className="font-medium tabular-nums">
                          {formatMoney(debt.original_amount)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                          To‘langan
                        </p>
                        <p className="font-medium tabular-nums text-emerald-700">
                          {formatMoney(paid)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                          Qoldiq
                        </p>
                        <p className="font-semibold tabular-nums text-amber-700">
                          {formatMoney(debt.remaining_amount)}
                        </p>
                      </div>
                    </div>

                    {isSelected && (
                      <div className="mt-3 border-t border-[var(--color-border)]/70 pt-2.5">
                        {paymentsLoading ? (
                          <Spinner />
                        ) : (debtPayments ?? []).length === 0 ? (
                          <p className="text-xs text-[var(--color-muted)]">
                            Hali to‘lov qilinmagan.
                          </p>
                        ) : (
                          <ul className="space-y-1.5">
                            {(debtPayments ?? []).map((p) => (
                              <li
                                key={p.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--color-surface-muted)] px-3 py-2 text-xs"
                              >
                                <div className="text-[var(--color-muted)]">
                                  <span className="font-medium text-[var(--color-ink)]">
                                    {paymentTypeLabel(p.payment_method)}
                                  </span>{' '}
                                  · {formatDateTime(p.created_at)}
                                  {p.notes ? ` · ${p.notes}` : ''}
                                </div>
                                <span className="font-semibold tabular-nums text-emerald-700">
                                  {formatMoney(p.amount)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}

function SupplierFormModal({
  open,
  title,
  initial,
  onClose,
  onSave,
}: {
  open: boolean
  title: string
  initial?: Supplier | null
  onClose: () => void
  onSave: (data: { name: string; phone?: string | null }) => Promise<void>
}) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setName(initial?.name ?? '')
    setPhone(initial?.phone ?? '')
    setError('')
    setSaving(false)
  }, [open, initial])

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button
            loading={saving}
            onClick={() => {
              void (async () => {
                setError('')
                const trimmed = name.trim()
                if (!trimmed) {
                  setError('Nom majburiy')
                  return
                }
                setSaving(true)
                try {
                  await onSave({
                    name: trimmed,
                    phone: phone.trim() || null,
                  })
                } catch (err) {
                  setError(extractErrorMessage(err))
                } finally {
                  setSaving(false)
                }
              })()
            }}
          >
            Saqlash
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Input
          label="Nomi"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <PhoneInput label="Telefon" value={phone} onChange={setPhone} />
        {error ? (
          <p className="text-sm text-[var(--color-danger)]">{error}</p>
        ) : null}
      </div>
    </Modal>
  )
}
