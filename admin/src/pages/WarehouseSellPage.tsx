import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { extractErrorMessage } from '../api/client'
import { fetchBrigades } from '../api/brigades'
import { updateOrder } from '../api/orders'
import { fetchReceiptSettings } from '../api/settings'
import {
  cancelMaterialRequest,
  confirmMaterialRequest,
  fetchMaterialRequests,
  fetchWarehouseItems,
  returnMaterialRequest,
  updateMaterialRequest,
  type MaterialRequest,
} from '../api/warehouse'
import { brigadeSelectLabel } from '../utils/brigade'
import { NakladnoyPrintModal } from '../components/NakladnoyPrintModal'
import {
  IconCart,
  IconCheck,
  IconEdit,
  IconEye,
  IconHistory,
  IconTrash,
  IconUndo,
} from '../components/icons'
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
import { MoneyInput } from '../components/ui/MoneyInput'
import { Modal } from '../components/ui/Modal'
import { PageHeader } from '../components/ui/PageHeader'
import { Select } from '../components/ui/Select'
import { SortTh } from '../components/ui/SortTh'
import { Spinner } from '../components/ui/Spinner'
import { useClientTable } from '../hooks/useClientTable'
import {
  formatDate,
  formatMoney,
  formatQty,
  parseQtyInput,
  qtyInputValue,
} from '../utils/format'
import type { NakladnoyData } from '../types'
import { HistoryFlow, WalkInFlow } from './WarehouseSellFlows'

type EditLine = {
  key: string
  item_id: number
  name: string
  unit: string
  stock: number
  qty: string
  unit_price: string
}

function materialRequestToNakladnoy(req: MaterialRequest): NakladnoyData {
  return {
    receipt_number: req.receipt_number || `MR-${req.id}`,
    date: req.confirmed_at || new Date().toISOString(),
    client_name: req.client_name || `Buyurtma #${req.order_number ?? req.order_id}`,
    client_phone: req.client_phone || undefined,
    items: req.lines.map((line) => ({
      name: line.item_name || `Mahsulot #${line.item_id}`,
      qty: line.qty,
      unit: line.item_unit || 'dona',
      unit_price: line.unit_price,
      total: line.line_total,
    })),
    total_amount: req.total_amount,
    paid_amount: 0,
    debt_amount: 0,
    notes: req.notes || undefined,
  }
}

function statusTone(status: string): 'warning' | 'success' | 'default' | 'danger' | 'info' {
  if (status === 'pending') return 'warning'
  if (status === 'confirmed') return 'success'
  if (status === 'returned') return 'info'
  if (status === 'cancelled') return 'danger'
  return 'default'
}

function statusLabel(status: string): string {
  if (status === 'pending') return 'Kutilmoqda'
  if (status === 'confirmed') return 'Tasdiqlangan'
  if (status === 'returned') return 'Qaytarilgan'
  if (status === 'cancelled') return 'Bekor'
  return status
}

type SellMode = 'none' | 'walk_in' | 'history'

function canReturn(req: MaterialRequest): boolean {
  if (req.status !== 'confirmed' && req.status !== 'returned') return false
  return req.lines.some((l) => Number(l.returnable_qty ?? l.qty) > 0)
}

function statusRank(s: string) {
  return s === 'pending' ? 0 : s === 'confirmed' ? 1 : s === 'returned' ? 2 : 3
}

export function WarehouseSellPage() {
  const qc = useQueryClient()
  const [mode, setMode] = useState<SellMode>('none')
  const [viewReq, setViewReq] = useState<MaterialRequest | null>(null)
  const [viewStartReturn, setViewStartReturn] = useState(false)
  const [editReq, setEditReq] = useState<MaterialRequest | null>(null)
  const [deleteReq, setDeleteReq] = useState<MaterialRequest | null>(null)
  const [actionError, setActionError] = useState('')
  const [chek, setChek] = useState<NakladnoyData | null>(null)
  const [autoPrintChek, setAutoPrintChek] = useState(false)

  const closeMode = () => setMode('none')

  const afterSold = (data: NakladnoyData) => {
    setMode('none')
    setChek(data)
    setAutoPrintChek(true)
  }

  const { data: receiptSettings } = useQuery({
    queryKey: ['settings', 'receipt'],
    queryFn: fetchReceiptSettings,
  })

  const { data, isLoading, error } = useQuery({
    queryKey: ['warehouse', 'material-requests', 'list'],
    queryFn: () => fetchMaterialRequests({ limit: 100 }),
  })

  const sortedSource = useMemo(() => {
    const list = [...(data ?? [])]
    list.sort((a, b) => {
      const d = statusRank(a.status) - statusRank(b.status)
      if (d !== 0) return d
      return String(b.created_at).localeCompare(String(a.created_at))
    })
    return list
  }, [data])

  const table = useClientTable({
    rows: sortedSource,
    filterFns: {
      name: (req, v) =>
        (req.client_name ?? '').toLowerCase().includes(v.toLowerCase()) ||
        String(req.order_number ?? req.order_id).includes(v),
      phone: (req, v) =>
        (req.client_phone ?? '').toLowerCase().includes(v.toLowerCase()),
      brigade: (req, v) =>
        (req.brigade_name ?? '').toLowerCase().includes(v.toLowerCase()),
      dateFrom: (req, v) => {
        const end = req.target_completion_date || req.scheduled_start_date
        if (!end) return true
        return end >= v
      },
      dateTo: (req, v) => {
        const start = req.scheduled_start_date || req.target_completion_date
        if (!start) return true
        return start <= v
      },
      status: (req, v) => req.status === v,
    },
    sortFns: {
      name: (a, b) =>
        (a.client_name ?? '').localeCompare(b.client_name ?? ''),
      phone: (a, b) =>
        (a.client_phone ?? '').localeCompare(b.client_phone ?? ''),
      brigade: (a, b) =>
        (a.brigade_name ?? '').localeCompare(b.brigade_name ?? ''),
      dates: (a, b) =>
        (a.target_completion_date || a.scheduled_start_date || '').localeCompare(
          b.target_completion_date || b.scheduled_start_date || '',
        ),
      status: (a, b) => statusRank(a.status) - statusRank(b.status),
      amount: (a, b) => Number(a.total_amount) - Number(b.total_amount),
    },
  })

  const rows = table.rows
  const filters = table.filters
  const filtersActive = table.filtersActive

  const confirmMut = useMutation({
    mutationFn: (id: number) => confirmMaterialRequest(id),
    onSuccess: (req) => {
      setActionError('')
      void qc.invalidateQueries({ queryKey: ['warehouse'] })
      void qc.invalidateQueries({ queryKey: ['orders'] })
      setChek(materialRequestToNakladnoy(req))
      setAutoPrintChek(true)
    },
    onError: (err) => setActionError(extractErrorMessage(err)),
  })

  const deleteMut = useMutation({
    mutationFn: (id: number) => cancelMaterialRequest(id),
    onSuccess: () => {
      setActionError('')
      setDeleteReq(null)
      void qc.invalidateQueries({ queryKey: ['warehouse', 'material-requests'] })
    },
    onError: (err) => setActionError(extractErrorMessage(err)),
  })

  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <PageHeader
        title="Sotuv"
        subtitle="Buyurtma material so‘rovlari — ko‘rish, tasdiqlash, o‘zgartirish."
        actions={
          <>
            <ExportButton
              path="/exports/warehouse/material-requests.xlsx"
              filename="material-sorovlar.xlsx"
            />
            <Button onClick={() => setMode('walk_in')}>
              <IconCart size={16} />
              To‘g‘ri sotuv
            </Button>
            <Button variant="secondary" onClick={() => setMode('history')}>
              <IconHistory size={16} />
              Tarix
            </Button>
          </>
        }
      />

      <Card title="Material so‘rovlari" flushTable>
        {isLoading ? (
          <Spinner label="Yuklanmoqda..." />
        ) : error ? (
          <p className="text-sm text-[var(--color-danger)]">
            {extractErrorMessage(error)}
          </p>
        ) : (data ?? []).length === 0 ? (
          <EmptyState title="Hali material so‘rovi yo‘q" />
        ) : rows.length === 0 ? (
          <EmptyState
            title="Filter bo‘yicha topilmadi"
            action={
              filtersActive ? (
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
          <DataTable className="min-w-[820px]">
            <DataTableHead>
              <tr>
                <FilterTh
                  label="Ism"
                  active={table.openFilter === 'name' || !!filters.name}
                  open={table.openFilter === 'name'}
                  onToggle={() => table.toggleFilter('name')}
                >
                  <input
                    autoFocus
                    value={filters.name ?? ''}
                    onChange={(e) => table.setFilter('name', e.target.value)}
                    placeholder="Ism yoki #raqam"
                    className="w-full rounded-lg border border-[var(--color-border)] px-2 py-1.5 text-xs outline-none focus:border-[var(--color-accent)]"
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
                  label="Nomer"
                  active={table.openFilter === 'phone' || !!filters.phone}
                  open={table.openFilter === 'phone'}
                  onToggle={() => table.toggleFilter('phone')}
                >
                  <input
                    autoFocus
                    value={filters.phone ?? ''}
                    onChange={(e) => table.setFilter('phone', e.target.value)}
                    placeholder="Telefon"
                    className="w-full rounded-lg border border-[var(--color-border)] px-2 py-1.5 text-xs outline-none focus:border-[var(--color-accent)]"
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
                <FilterTh
                  label="Brigada"
                  active={table.openFilter === 'brigade' || !!filters.brigade}
                  open={table.openFilter === 'brigade'}
                  onToggle={() => table.toggleFilter('brigade')}
                >
                  <input
                    autoFocus
                    value={filters.brigade ?? ''}
                    onChange={(e) => table.setFilter('brigade', e.target.value)}
                    placeholder="Brigada"
                    className="w-full rounded-lg border border-[var(--color-border)] px-2 py-1.5 text-xs outline-none focus:border-[var(--color-accent)]"
                  />
                  <div className="mt-1">
                    <SortTh
                      label="Saralash"
                      sortKey="brigade"
                      activeKey={table.sortKey}
                      dir={table.sortDir}
                      onSort={table.onSort}
                    inline={true}
                    />
                  </div>
                </FilterTh>
                <FilterTh
                  label="Bitkazish sanalari"
                  active={
                    table.openFilter === 'dates' ||
                    !!filters.dateFrom ||
                    !!filters.dateTo
                  }
                  open={table.openFilter === 'dates'}
                  onToggle={() => table.toggleFilter('dates')}
                >
                  <div className="grid gap-1.5">
                    <input
                      type="date"
                      value={filters.dateFrom ?? ''}
                      onChange={(e) =>
                        table.setFilter('dateFrom', e.target.value)
                      }
                      className="w-full rounded-lg border border-[var(--color-border)] px-2 py-1.5 text-xs outline-none focus:border-[var(--color-accent)]"
                    />
                    <input
                      type="date"
                      value={filters.dateTo ?? ''}
                      onChange={(e) =>
                        table.setFilter('dateTo', e.target.value)
                      }
                      className="w-full rounded-lg border border-[var(--color-border)] px-2 py-1.5 text-xs outline-none focus:border-[var(--color-accent)]"
                    />
                  </div>
                  <div className="mt-1">
                    <SortTh
                      label="Saralash"
                      sortKey="dates"
                      activeKey={table.sortKey}
                      dir={table.sortDir}
                      onSort={table.onSort}
                    inline={true}
                    />
                  </div>
                </FilterTh>
                <FilterTh
                  label="Amallar"
                  active={table.openFilter === 'status' || !!filters.status}
                  open={table.openFilter === 'status'}
                  onToggle={() => table.toggleFilter('status')}
                  align="right"
                >
                  <select
                    value={filters.status ?? ''}
                    onChange={(e) => table.setFilter('status', e.target.value)}
                    className="w-full rounded-lg border border-[var(--color-border)] px-2 py-1.5 text-xs outline-none focus:border-[var(--color-accent)]"
                  >
                    <option value="">Barchasi</option>
                    <option value="pending">Kutilmoqda</option>
                    <option value="confirmed">Tasdiqlangan</option>
                    <option value="returned">Qaytarilgan</option>
                    <option value="cancelled">Bekor</option>
                  </select>
                  <div className="mt-1">
                    <SortTh
                      label="Saralash"
                      sortKey="status"
                      activeKey={table.sortKey}
                      dir={table.sortDir}
                      onSort={table.onSort}
                    inline={true}
                    />
                  </div>
                  {filtersActive ? (
                    <button
                      type="button"
                      className="mt-1.5 text-xs text-[var(--color-accent)]"
                      onClick={() => table.clearFilters()}
                    >
                      Tozalash
                    </button>
                  ) : null}
                </FilterTh>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {rows.map((req) => {
                const pending = req.status === 'pending'
                const confirming =
                  confirmMut.isPending && confirmMut.variables === req.id
                return (
                  <tr key={req.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[var(--color-ink)]">
                        {req.client_name ?? 'Mijoz'}
                      </p>
                      <p className="text-xs text-[var(--color-muted)]">
                        #{req.order_number ?? req.order_id}
                        {' · '}
                        <Badge tone={statusTone(req.status)}>
                          {statusLabel(req.status)}
                        </Badge>
                      </p>
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {req.client_phone || '—'}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {req.brigade_name || '—'}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {formatDate(req.scheduled_start_date)} —{' '}
                      {formatDate(req.target_completion_date)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <RowActions>
                      <IconButton
                        label="Ko‘rish"
                        onClick={() => {
                          setViewStartReturn(false)
                          setViewReq(req)
                        }}
                      >
                          <IconEye size={16} />
                        </IconButton>
                        {pending ? (
                          <IconButton
                            label="Tasdiqlash"
                            disabled={confirming}
                            onClick={() => confirmMut.mutate(req.id)}
                          >
                            <IconCheck size={16} />
                          </IconButton>
                        ) : null}
                        {pending ? (
                          <IconButton
                            label="O‘zgartirish"
                            onClick={() => setEditReq(req)}
                          >
                            <IconEdit size={16} />
                          </IconButton>
                        ) : null}
                        {canReturn(req) ? (
                          <IconButton
                            label="Qaytarish"
                            onClick={() => {
                              setViewStartReturn(true)
                              setViewReq(req)
                            }}
                          >
                            <IconUndo size={16} />
                          </IconButton>
                        ) : null}
                        {pending ? (
                          <IconButton
                            label="O‘chirish"
                            tone="danger"
                            onClick={() => setDeleteReq(req)}
                          >
                            <IconTrash size={16} />
                          </IconButton>
                        ) : null}
                      </RowActions>
                    </td>
                  </tr>
                )
              })}
            </DataTableBody>
          </DataTable>
        )}
        {actionError ? (
          <p className="mt-3 text-sm text-[var(--color-danger)]">{actionError}</p>
        ) : null}
      </Card>

      <MaterialRequestViewModal
        req={viewReq}
        initialReturnMode={viewStartReturn}
        onClose={() => {
          setViewReq(null)
          setViewStartReturn(false)
        }}
        onConfirm={
          viewReq?.status === 'pending'
            ? () => {
                const id = viewReq.id
                setViewReq(null)
                confirmMut.mutate(id)
              }
            : undefined
        }
        onReturned={() => {
          setViewReq(null)
          setViewStartReturn(false)
          void qc.invalidateQueries({ queryKey: ['warehouse'] })
          void qc.invalidateQueries({ queryKey: ['orders'] })
          void qc.invalidateQueries({ queryKey: ['finance'] })
          void qc.invalidateQueries({ queryKey: ['stats'] })
        }}
        confirming={confirmMut.isPending}
      />

      <MaterialRequestEditModal
        req={editReq}
        onClose={() => setEditReq(null)}
        onSaved={() => {
          setEditReq(null)
          void qc.invalidateQueries({ queryKey: ['warehouse', 'material-requests'] })
        }}
      />

      <ConfirmModal
        open={deleteReq != null}
        onClose={() => setDeleteReq(null)}
        title="So‘rovni o‘chirish"
        message={
          deleteReq
            ? `#${deleteReq.order_number ?? deleteReq.order_id} · ${
                deleteReq.client_name ?? 'Mijoz'
              } so‘rovi bekor qilinsinmi?`
            : ''
        }
        confirmLabel="O‘chirish"
        dangerous
        loading={deleteMut.isPending}
        onConfirm={() => {
          if (deleteReq) deleteMut.mutate(deleteReq.id)
        }}
      />

      <Modal
        open={mode === 'walk_in'}
        onClose={closeMode}
        title="To‘g‘ri sotuv"
        size="2xl"
      >
        <WalkInFlow onSold={afterSold} />
      </Modal>

      <Modal
        open={mode === 'history'}
        onClose={closeMode}
        title="Sotuv tarixi"
        size="2xl"
      >
        <HistoryFlow
          onPrintChek={(data) => {
            setChek(data)
            setAutoPrintChek(false)
          }}
        />
      </Modal>

      <NakladnoyPrintModal
        open={chek != null}
        onClose={() => {
          setChek(null)
          setAutoPrintChek(false)
        }}
        data={chek}
        settings={receiptSettings}
        autoPrint={autoPrintChek}
      />
    </div>
  )
}

function MaterialRequestViewModal({
  req,
  initialReturnMode = false,
  onClose,
  onConfirm,
  onReturned,
  confirming,
}: {
  req: MaterialRequest | null
  initialReturnMode?: boolean
  onClose: () => void
  onConfirm?: () => void
  onReturned: () => void
  confirming?: boolean
}) {
  const [returnMode, setReturnMode] = useState(false)
  const [returnLines, setReturnLines] = useState<ReturnLine[]>([])
  const [returnNotes, setReturnNotes] = useState('')
  const [returnError, setReturnError] = useState('')

  useEffect(() => {
    if (!req) {
      setReturnMode(false)
      setReturnLines([])
      setReturnNotes('')
      setReturnError('')
      return
    }
    const returnable = canReturn(req)
    setReturnMode(initialReturnMode && returnable)
    setReturnNotes('')
    setReturnError('')
    setReturnLines(
      req.lines
        .map((line) => {
          const maxQty = Number(line.returnable_qty ?? line.qty) || 0
          return {
            item_id: line.item_id,
            name: line.item_name ?? `#${line.item_id}`,
            unit: line.item_unit ?? 'dona',
            unit_price: Number(line.unit_price) || 0,
            max_qty: maxQty,
            qty: '',
            selected: false,
          }
        })
        .filter((l) => l.max_qty > 0),
    )
  }, [req, initialReturnMode])

  const selectedTotal = returnLines.reduce((sum, l) => {
    if (!l.selected) return sum
    const qty = Number(String(l.qty).replace(',', '.')) || 0
    return sum + Math.round(qty * l.unit_price)
  }, 0)

  const orderTotal = Number(req?.order_total_amount ?? 0)
  const origReqTotal = Number(req?.total_amount ?? 0)
  const alreadyReturnedTotal = (req?.lines ?? []).reduce(
    (sum, l) =>
      sum +
      Math.round((Number(l.returned_qty) || 0) * (Number(l.unit_price) || 0)),
    0,
  )
  const currentMaterialTotal = Math.max(0, origReqTotal - alreadyReturnedTotal)
  const afterMaterialTotal = Math.max(0, currentMaterialTotal - selectedTotal)

  const returnMut = useMutation({
    mutationFn: async () => {
      if (!req) throw new Error('So‘rov topilmadi')
      const payload = returnLines
        .filter((l) => l.selected)
        .map((l) => {
          const qty = Number(String(l.qty).replace(',', '.')) || 0
          if (qty <= 0) throw new Error(`${l.name}: miqdor noto‘g‘ri`)
          if (qty > l.max_qty + 1e-9) {
            throw new Error(
              `${l.name}: ko‘pi bilan ${formatQty(l.max_qty, l.unit)} qaytarish mumkin`,
            )
          }
          return { item_id: l.item_id, qty, unit_price: l.unit_price }
        })
      if (payload.length === 0) throw new Error('Kamida bitta mahsulot tanlang')
      return returnMaterialRequest(req.id, {
        lines: payload,
        notes: returnNotes.trim() || undefined,
      })
    },
    onSuccess: () => onReturned(),
    onError: (err) => setReturnError(extractErrorMessage(err)),
  })

  const showReturnAction = Boolean(req && canReturn(req))

  return (
    <Modal
      open={req != null}
      onClose={onClose}
      title={
        req
          ? `${returnMode ? 'Qaytarish' : 'So‘rov'} · #${req.order_number ?? req.order_id}`
          : 'So‘rov'
      }
      size="lg"
      footer={
        returnMode ? (
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setReturnError('')
                setReturnMode(false)
              }}
            >
              Orqaga
            </Button>
            <Button
              loading={returnMut.isPending}
              disabled={selectedTotal <= 0}
              onClick={() => {
                setReturnError('')
                returnMut.mutate()
              }}
            >
              Qaytarish · {formatMoney(selectedTotal)}
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              Yopish
            </Button>
            {showReturnAction ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setReturnError('')
                  setReturnMode(true)
                }}
              >
                Qaytarish
              </Button>
            ) : null}
            {onConfirm ? (
              <Button loading={confirming} onClick={onConfirm}>
                Tasdiqlash
              </Button>
            ) : null}
          </>
        )
      }
    >
      {req ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-muted)]/70 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-sm">
              <span className="font-semibold text-[var(--color-primary)]">
                #{req.order_number ?? req.order_id}
              </span>
              <Badge tone={statusTone(req.status)}>
                {statusLabel(req.status)}
              </Badge>
            </div>
            {req.order_total_amount != null ? (
              <p className="text-xs text-[var(--color-muted)]">
                Buyurtma summasi:{' '}
                <span className="font-semibold tabular-nums text-[var(--color-ink)]">
                  {formatMoney(req.order_total_amount)}
                </span>
              </p>
            ) : null}
          </div>

          <dl className="grid gap-2.5 text-sm sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--color-border)]/80 bg-[var(--color-surface-muted)]/50 px-3.5 py-2.5">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                Mijoz
              </dt>
              <dd className="mt-0.5 font-semibold text-[var(--color-ink)]">
                {req.client_name ?? '—'}
              </dd>
            </div>
            <div className="rounded-xl border border-[var(--color-border)]/80 bg-[var(--color-surface-muted)]/50 px-3.5 py-2.5">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                Telefon
              </dt>
              <dd className="mt-0.5 font-medium tabular-nums text-[var(--color-ink)]">
                {req.client_phone || '—'}
              </dd>
            </div>
            <div className="rounded-xl border border-[var(--color-border)]/80 bg-[var(--color-surface-muted)]/50 px-3.5 py-2.5">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                Brigada
              </dt>
              <dd className="mt-0.5 font-medium text-[var(--color-ink)]">
                {req.brigade_name || '—'}
              </dd>
            </div>
            <div className="rounded-xl border border-[var(--color-border)]/80 bg-[var(--color-surface-muted)]/50 px-3.5 py-2.5">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                Bitkazish muddati
              </dt>
              <dd className="mt-0.5 font-medium tabular-nums text-[var(--color-ink)]">
                {formatDate(req.scheduled_start_date)} —{' '}
                {formatDate(req.target_completion_date)}
              </dd>
            </div>
          </dl>

          {returnMode ? (
            <div className="space-y-4">
              <div className="space-y-2.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-muted)] px-3.5 py-3 text-sm">
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                      Buyurtma summasi
                    </p>
                    <p className="mt-0.5 font-semibold tabular-nums">
                      {formatMoney(orderTotal)}
                    </p>
                    <p className="text-[11px] text-[var(--color-muted)]">
                      O‘zgarmaydi
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                      Ortib qolganiga qo‘shiladi
                    </p>
                    <p className="mt-0.5 font-semibold tabular-nums text-emerald-700">
                      +{formatMoney(selectedTotal)}
                    </p>
                    <p className="text-[11px] text-[var(--color-muted)]">
                      Ombor harajatidan ayriladi
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                      Qoladigan material
                    </p>
                    <p className="font-display mt-0.5 text-base font-bold tabular-nums text-[var(--color-primary)]">
                      {formatMoney(afterMaterialTotal)}
                    </p>
                  </div>
                </div>
                <p className="border-t border-[var(--color-border)]/70 pt-2 text-xs text-[var(--color-muted)]">
                  Qaytarilgan summa buyurtma summasidan ayrilmaydi — ombor harajatidan
                  chiqarilib, buyurtmadan ortib qolayotgan summaga qo‘shiladi.
                </p>
              </div>

              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                  Qaytariladigan mahsulotlar
                </p>
                {returnLines.length === 0 ? (
                  <EmptyState title="Qaytarish uchun mahsulot qolmagan" />
                ) : (
                  <ul className="divide-y divide-[var(--color-border)]/75 overflow-hidden rounded-xl border border-[var(--color-border)] bg-white">
                    {returnLines.map((line) => {
                      const lineQty = Number(String(line.qty).replace(',', '.')) || 0
                      const lineRefund = line.selected
                        ? Math.round(lineQty * line.unit_price)
                        : 0
                      return (
                        <li key={line.item_id} className="space-y-2.5 px-4 py-3">
                          <label className="flex cursor-pointer items-start justify-between gap-3">
                            <span className="flex min-w-0 items-start gap-2.5">
                              <input
                                type="checkbox"
                                className="mt-1 size-4 accent-[var(--color-accent)]"
                                checked={line.selected}
                                onChange={(e) =>
                                  setReturnLines((prev) =>
                                    prev.map((l) =>
                                      l.item_id === line.item_id
                                        ? { ...l, selected: e.target.checked }
                                        : l,
                                    ),
                                  )
                                }
                              />
                              <span className="min-w-0">
                                <span className="block truncate font-semibold text-[var(--color-ink)]">
                                  {line.name}
                                </span>
                                <span className="block text-xs tabular-nums text-[var(--color-muted)]">
                                  Max {formatQty(line.max_qty, line.unit)} ·{' '}
                                  {formatMoney(line.unit_price)}
                                </span>
                              </span>
                            </span>
                            {line.selected ? (
                              <span className="shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums text-emerald-700">
                                +{formatMoney(lineRefund)}
                              </span>
                            ) : null}
                          </label>
                          {line.selected ? (
                            <Input
                              label={`Qaytarish miqdori (${line.unit})`}
                              type="number"
                              step="0.01"
                              min={0}
                              max={line.max_qty}
                              value={line.qty}
                              onChange={(e) =>
                                setReturnLines((prev) =>
                                  prev.map((l) =>
                                    l.item_id === line.item_id
                                      ? { ...l, qty: e.target.value }
                                      : l,
                                  ),
                                )
                              }
                            />
                          ) : null}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>

              <Input
                label="Izoh (ixtiyoriy)"
                value={returnNotes}
                onChange={(e) => setReturnNotes(e.target.value)}
                placeholder="Qaytarish sababi..."
              />

              {returnError ? (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-[var(--color-danger)]">
                  {returnError}
                </p>
              ) : null}
            </div>
          ) : (
            <>
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                  Materiallar ({req.lines.length} ta)
                </p>
                <ul className="divide-y divide-[var(--color-border)]/75 overflow-hidden rounded-xl border border-[var(--color-border)] bg-white">
                  {req.lines.map((line) => {
                    const returnedQty = Number(line.returned_qty) || 0
                    const unitPrice = Number(line.unit_price) || 0
                    const origTotal = Number(line.line_total) || 0
                    const returnedTotal = Math.round(returnedQty * unitPrice)
                    const netTotal = Math.max(0, origTotal - returnedTotal)
                    return (
                      <li
                        key={line.id}
                        className="flex items-center justify-between gap-3 px-4 py-3 text-sm transition-colors hover:bg-[var(--color-surface-muted)]/60"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[var(--color-ink)]">
                            {line.item_name ?? `#${line.item_id}`}
                          </p>
                          <p className="mt-0.5 text-xs tabular-nums text-[var(--color-muted)]">
                            {formatQty(line.qty, line.item_unit ?? 'dona')} ×{' '}
                            {formatMoney(line.unit_price)}
                            {returnedQty > 0
                              ? ` · qaytarilgan ${formatQty(returnedQty, line.item_unit ?? 'dona')}`
                              : ''}
                          </p>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <p className="whitespace-nowrap font-semibold text-[var(--color-accent)]">
                            {formatMoney(netTotal)}
                          </p>
                          {returnedQty > 0 ? (
                            <p className="text-[11px] text-[var(--color-muted)]">
                              <span className="line-through">{formatMoney(origTotal)}</span>{' '}
                              · −{formatMoney(returnedTotal)}
                            </p>
                          ) : null}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>

              {req.notes ? (
                <div className="rounded-xl border border-[var(--color-border)]/80 bg-[var(--color-surface-muted)]/50 px-3.5 py-2.5 text-sm text-[var(--color-muted)]">
                  <span className="font-medium text-[var(--color-ink)]">Izoh:</span>{' '}
                  {req.notes}
                </div>
              ) : null}

              {(() => {
                const origSum = Number(req.total_amount) || 0
                const returnedSum = req.lines.reduce(
                  (s, l) =>
                    s +
                    Math.round(
                      (Number(l.returned_qty) || 0) * (Number(l.unit_price) || 0),
                    ),
                  0,
                )
                const netSum = Math.max(0, origSum - returnedSum)
                if (returnedSum > 0) {
                  return (
                    <div className="space-y-1.5 rounded-xl border border-[var(--color-primary)]/15 bg-[var(--color-primary-soft)] px-4 py-3 text-sm tabular-nums">
                      <div className="flex items-center justify-between text-xs text-[var(--color-muted)]">
                        <span>Dastlabki material summasi</span>
                        <span>{formatMoney(origSum)}</span>
                      </div>
                      <div className="flex items-center justify-between text-xs font-medium text-[var(--color-accent)]">
                        <span>Qaytarilgan summa</span>
                        <span>−{formatMoney(returnedSum)}</span>
                      </div>
                      <div className="flex items-center justify-between border-t border-[var(--color-primary)]/15 pt-1.5">
                        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">
                          Qaytarilgandan keyingi summa
                        </span>
                        <span className="font-display whitespace-nowrap text-lg font-bold text-[var(--color-primary)]">
                          {formatMoney(netSum)}
                        </span>
                      </div>
                    </div>
                  )
                }
                return (
                  <div className="flex items-center justify-between rounded-xl border border-[var(--color-primary)]/15 bg-[var(--color-primary-soft)] px-4 py-3">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">
                      Jami material summasi
                    </span>
                    <span className="font-display whitespace-nowrap text-lg font-bold tabular-nums text-[var(--color-primary)]">
                      {formatMoney(origSum)}
                    </span>
                  </div>
                )
              })()}
            </>
          )}
        </div>
      ) : null}
    </Modal>
  )
}

function MaterialRequestEditModal({
  req,
  onClose,
  onSaved,
}: {
  req: MaterialRequest | null
  onClose: () => void
  onSaved: () => void
}) {
  const [lines, setLines] = useState<EditLine[]>([])
  const [notes, setNotes] = useState('')
  const [itemId, setItemId] = useState('')
  const [brigadeId, setBrigadeId] = useState('')
  const [formError, setFormError] = useState('')
  const [hydratedId, setHydratedId] = useState<number | null>(null)

  const { data: items, isLoading } = useQuery({
    queryKey: ['warehouse', 'items'],
    queryFn: fetchWarehouseItems,
    enabled: req != null,
  })
  const { data: brigades } = useQuery({
    queryKey: ['brigades'],
    queryFn: fetchBrigades,
    enabled: req != null,
  })

  const activeItems = useMemo(
    () => (items ?? []).filter((i) => i.is_active),
    [items],
  )

  useEffect(() => {
    if (!req) {
      setLines([])
      setNotes('')
      setItemId('')
      setBrigadeId('')
      setFormError('')
      setHydratedId(null)
      return
    }
    if (!items || hydratedId === req.id) return
    setHydratedId(req.id)
    setNotes(req.notes ?? '')
    setBrigadeId(
      req.assigned_brigade_id != null ? String(req.assigned_brigade_id) : '',
    )
    setLines(
      req.lines.map((line) => {
        const item = items.find((i) => i.id === line.item_id)
        return {
          key: `req-${line.id}`,
          item_id: line.item_id,
          name: line.item_name ?? item?.name ?? `#${line.item_id}`,
          unit: line.item_unit ?? item?.unit ?? 'dona',
          stock: Number(item?.stock_qty) || 0,
          qty: qtyInputValue(line.qty),
          unit_price: String(Math.round(Number(line.unit_price) || 0)),
        }
      }),
    )
  }, [req, items, hydratedId])

  const mut = useMutation({
    mutationFn: async () => {
      if (!req) throw new Error('So‘rov topilmadi')
      if (lines.length === 0) throw new Error('Kamida bitta mahsulot qo‘shing')
      const payload = lines.map((l) => {
        const qty = parseQtyInput(l.qty)
        const unit_price = Number(l.unit_price) || 0
        if (qty <= 0) throw new Error(`${l.name}: miqdor noto‘g‘ri`)
        if (qty > l.stock + 1e-9) {
          throw new Error(
            `${l.name}: zaxira yetarli emas (bor ${formatQty(l.stock, l.unit)})`,
          )
        }
        return { item_id: l.item_id, qty, unit_price }
      })
      const nextBrigadeId = brigadeId ? Number(brigadeId) : null
      const prevBrigadeId = req.assigned_brigade_id ?? null
      if (nextBrigadeId !== prevBrigadeId) {
        await updateOrder(req.order_id, {
          assigned_brigade_id: nextBrigadeId,
          external_brigade_name: nextBrigadeId ? null : undefined,
          external_brigade_leader: nextBrigadeId ? null : undefined,
          external_brigade_phone: nextBrigadeId ? null : undefined,
        })
      }
      return updateMaterialRequest(req.id, {
        notes: notes.trim() || null,
        lines: payload,
      })
    },
    onSuccess: () => onSaved(),
    onError: (err) => setFormError(extractErrorMessage(err)),
  })

  function addItem() {
    const id = Number(itemId)
    if (!id) return
    const item = activeItems.find((i) => i.id === id)
    if (!item) return
    if (lines.some((l) => l.item_id === id)) {
      setFormError('Bu mahsulot allaqachon qo‘shilgan')
      return
    }
    setFormError('')
    const stock = Number(item.stock_qty) || 0
    setLines((prev) => [
      ...prev,
      {
        key: `${id}-${Date.now()}`,
        item_id: item.id,
        name: item.name,
        unit: item.unit,
        stock,
        qty: '',
        unit_price: String(Math.round(Number(item.sell_price) || 0)),
      },
    ])
    setItemId('')
  }

  const total = lines.reduce((sum, l) => {
    const qty = parseQtyInput(l.qty)
    const price = Number(l.unit_price) || 0
    return sum + Math.round(qty * price)
  }, 0)

  return (
    <Modal
      open={req != null}
      onClose={onClose}
      title={
        req
          ? `O‘zgartirish · #${req.order_number ?? req.order_id}`
          : 'O‘zgartirish'
      }
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor
          </Button>
          <Button
            loading={mut.isPending}
            disabled={lines.length === 0}
            onClick={() => {
              setFormError('')
              mut.mutate()
            }}
          >
            Saqlash
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Select
          label="Brigada"
          value={brigadeId}
          onChange={(e) => setBrigadeId(e.target.value)}
        >
          <option value="">Hali biriktirilmagan</option>
          {(brigades ?? []).map((b) => (
            <option key={b.id} value={b.id}>
              {brigadeSelectLabel(b)}
            </option>
          ))}
        </Select>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <Select
            label="Mahsulot"
            value={itemId}
            onChange={(e) => setItemId(e.target.value)}
            disabled={isLoading}
          >
            <option value="">Tanlang...</option>
            {activeItems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} · bor {formatQty(item.stock_qty, item.unit)} ·{' '}
                {formatMoney(item.sell_price)}
              </option>
            ))}
          </Select>
          <Button
            type="button"
            variant="secondary"
            disabled={!itemId}
            onClick={addItem}
          >
            Qo‘shish
          </Button>
        </div>

        {lines.length === 0 ? (
          <EmptyState title="Hali mahsulot qo‘shilmagan" />
        ) : (
          <ul className="divide-y divide-[var(--color-border)] overflow-hidden rounded-2xl border border-[var(--color-border)] bg-white">
            {lines.map((line) => {
              const qty = parseQtyInput(line.qty)
              const price = Number(line.unit_price) || 0
              const overStock = qty > line.stock + 1e-9
              return (
                <li key={line.key} className="space-y-2 px-3.5 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{line.name}</p>
                      <p className="text-xs text-[var(--color-muted)]">
                        Zaxira: {formatQty(line.stock, line.unit)}
                      </p>
                    </div>
                    <IconButton
                      label="O'chirish"
                      tone="danger"
                      onClick={() =>
                        setLines((prev) =>
                          prev.filter((l) => l.key !== line.key),
                        )
                      }
                    >
                      <IconTrash size={16} />
                    </IconButton>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      label={`Miqdor (${line.unit})`}
                      type="number"
                      step="any"
                      min={0}
                      max={line.stock > 0 ? line.stock : undefined}
                      value={line.qty}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l) =>
                            l.key === line.key
                              ? { ...l, qty: e.target.value }
                              : l,
                          ),
                        )
                      }
                      onBlur={() =>
                        setLines((prev) =>
                          prev.map((l) =>
                            l.key === line.key
                              ? { ...l, qty: qtyInputValue(l.qty) }
                              : l,
                          ),
                        )
                      }
                    />
                    <MoneyInput
                      label="Narx"
                      value={line.unit_price}
                      onValueChange={(raw) =>
                        setLines((prev) =>
                          prev.map((l) =>
                            l.key === line.key
                              ? { ...l, unit_price: raw }
                              : l,
                          ),
                        )
                      }
                    />
                  </div>
                  {overStock ? (
                    <p className="text-xs text-[var(--color-danger)]">
                      Zaxiradan oshib ketdi (bor {formatQty(line.stock, line.unit)})
                    </p>
                  ) : null}
                  <p className="text-right text-sm font-medium text-[var(--color-accent)]">
                    {formatMoney(Math.round(qty * price))}
                  </p>
                </li>
              )
            })}
          </ul>
        )}

        <Input
          label="Izoh (ixtiyoriy)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />

        <div className="flex items-center justify-between rounded-xl bg-[var(--color-surface-muted)] px-3 py-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
            Jami
          </span>
          <span className="font-display text-lg font-bold">
            {formatMoney(total)}
          </span>
        </div>

        {formError ? (
          <p className="text-sm text-[var(--color-danger)]">{formError}</p>
        ) : null}
      </div>
    </Modal>
  )
}

type ReturnLine = {
  item_id: number
  name: string
  unit: string
  unit_price: number
  max_qty: number
  qty: string
  selected: boolean
}
