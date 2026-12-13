import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import {
  createClient,
  createOrder,
  createPayment,
  deleteClient,
  deleteOrder,
  fetchClients,
  fetchClientPayments,
  fetchDebts,
  fetchOrder,
  fetchOrderPayments,
  fetchOrderPhotos,
  fetchOrders,
  recordDebtPayment,
  updateClient,
  updateOrder,
  uploadOrderPhoto,
  type DebtRecord,
  type OrderPayment,
} from '../api/orders'
import { fetchBrigadeActiveOrders, fetchBrigades } from '../api/brigades'
import { fetchReceiptSettings } from '../api/settings'
import { fetchStyles } from '../api/styles'
import { useAuth } from '../auth/AuthContext'
import {
  IconCheck,
  IconEdit,
  IconEye,
  IconPay,
  IconPlus,
  IconSearch,
  IconTrash,
  IconUpload,
  IconUser,
} from '../components/icons'
import { ConfirmModal } from '../components/ui/ConfirmModal'
import { OrderFinanceModal } from '../components/OrderFinanceModal'
import { Card } from '../components/ui/Card'
import { Spinner } from '../components/ui/Spinner'
import { Button } from '../components/ui/Button'
import { IconButton, RowActions } from '../components/ui/IconButton'
import { Input } from '../components/ui/Input'
import { MoneyInput } from '../components/ui/MoneyInput'
import { Select } from '../components/ui/Select'
import { Badge } from '../components/ui/Badge'
import { Modal } from '../components/ui/Modal'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader } from '../components/ui/PageHeader'
import { Tabs } from '../components/ui/Tabs'
import { DataTable, DataTableBody, DataTableHead } from '../components/ui/DataTable'
import { extractErrorMessage } from '../api/client'
import { formatDate, formatDateTime, formatMoney } from '../utils/format'

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: 'Naqd',
  card: 'Karta',
  transfer: "O'tkazma",
  click: 'Click',
  payme: 'Payme',
}

const PAYMENT_KIND_LABELS: Record<string, string> = {
  advance: 'Avans',
  payment: "To'lov",
  debt_repay: "Qarz to'lovi",
  debt_repayment: "Qarz to'lovi",
}

function paymentMethodLabel(method: string): string {
  return PAYMENT_METHOD_LABELS[method] ?? method
}

function paymentKindLabel(kind: string): string {
  return PAYMENT_KIND_LABELS[kind] ?? kind
}
import {
  canSeeDebtLedger,
  ORDER_STATUS_LABELS,
} from '../utils/roles'
import {
  brigadeAvailabilityLabel,
  brigadeSelectLabel,
  toDateInputValue,
} from '../utils/brigade'
import {
  styleImageList,
  type Brigade,
  type Client,
  type Order,
  type OrderStatus,
} from '../types'

type BrigadeMode = 'internal' | 'external'

type OrderFormState = {
  brigade_mode: BrigadeMode
  assigned_brigade_id: string
  external_brigade_name: string
  external_brigade_leader: string
  external_brigade_phone: string
  style_id: string
  style_name: string
  style_reference_url: string
  measurements_summary: string
  scheduled_start_date: string
  target_completion_date: string
  total_amount: string
  advance_amount: string
  status: OrderStatus
}

function emptyOrderForm(): OrderFormState {
  return {
    brigade_mode: 'internal',
    assigned_brigade_id: '',
    external_brigade_name: '',
    external_brigade_leader: '',
    external_brigade_phone: '',
    style_id: '',
    style_name: '',
    style_reference_url: '',
    measurements_summary: '',
    scheduled_start_date: '',
    target_completion_date: '',
    total_amount: '',
    advance_amount: '',
    status: 'new_measurement',
  }
}

function orderToForm(order: Order): OrderFormState {
  const hasExternal =
    !order.assigned_brigade_id &&
    Boolean(
      order.external_brigade_name ||
        order.external_brigade_leader ||
        order.external_brigade_phone ||
        order.awaiting_external_brigade,
    )
  return {
    brigade_mode: hasExternal ? 'external' : 'internal',
    assigned_brigade_id: order.assigned_brigade_id
      ? String(order.assigned_brigade_id)
      : '',
    external_brigade_name: order.external_brigade_name ?? '',
    external_brigade_leader: order.external_brigade_leader ?? '',
    external_brigade_phone: order.external_brigade_phone ?? '',
    style_id: '',
    style_name: order.style_name ?? '',
    style_reference_url: order.style_reference_url ?? '',
    measurements_summary:
      order.measurement_input_m != null
        ? String(order.measurement_input_m)
        : metersInputValue(order.measurements_summary),
    scheduled_start_date: toDateInputValue(order.scheduled_start_date),
    target_completion_date: toDateInputValue(order.target_completion_date),
    total_amount: String(order.total_amount),
    advance_amount: String(order.advance_amount),
    status: order.status,
  }
}

function brigadePayload(form: OrderFormState) {
  if (form.brigade_mode === 'external') {
    const name = form.external_brigade_name.trim()
    const leader = form.external_brigade_leader.trim()
    const phone = form.external_brigade_phone.trim()
    return {
      assigned_brigade_id: null as number | null,
      // Bo'sh qolsa ham "Tashqi brigada" ro'yxatida ko'rinsin
      external_brigade_name: name || 'Boshqa',
      external_brigade_leader: leader || null,
      external_brigade_phone: phone || null,
    }
  }
  return {
    assigned_brigade_id: form.assigned_brigade_id
      ? Number(form.assigned_brigade_id)
      : null,
    external_brigade_name: null as string | null,
    external_brigade_leader: null as string | null,
    external_brigade_phone: null as string | null,
  }
}

/** "12.5 m" / "12.5 m²" → form number input uchun "12.5" */
function metersInputValue(raw: string | null | undefined): string {
  if (!raw) return ''
  const cleaned = raw
    .replace(/m²/gi, '')
    .replace(/m2/gi, '')
    .replace(/[mм]/gi, '')
    .replace(',', '.')
    .trim()
  const n = Number(cleaned)
  return Number.isFinite(n) && cleaned !== '' ? String(n) : cleaned
}

function formatRollMeters(input: number, tunikaMeter: number): string {
  if (!Number.isFinite(input) || input <= 0 || !Number.isFinite(tunikaMeter) || tunikaMeter <= 0) {
    return ''
  }
  const result = input / tunikaMeter
  return Number(result.toFixed(4)).toString()
}

const STATUSES = Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]

export function OrdersListPage() {
  const [params] = useSearchParams()
  const openNew = params.get('new') === '1'

  return (
    <div className="space-y-6">
      <PageHeader
        title="Buyurtmalar"
        subtitle="Holat bo'yicha filtrlash va buyurtmalarni tahrirlash."
      />
      <OrdersTab autoOpenNew={openNew} />
    </div>
  )
}

export function OrdersClientsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Mijozlar"
        subtitle="Mijozlar ro'yxati va kontakt ma'lumotlari."
      />
      <ClientsTab />
    </div>
  )
}

export function OrdersDebtsPage() {
  const { user } = useAuth()
  if (!canSeeDebtLedger(user)) {
    return <Navigate to="/" replace />
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Qarz daftari"
        subtitle="Mijoz qarzlari va to'lovlarni qayd etish."
      />
      <DebtsTab title="Qarz daftari" />
    </div>
  )
}

export function OrdersExternalPage() {
  const [editOrder, setEditOrder] = useState<Order | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const qc = useQueryClient()

  const { data, isLoading, error } = useQuery({
    queryKey: ['orders', 'external'],
    queryFn: () => fetchOrders({ awaiting_external: true }),
  })

  const orders = data ?? []

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tashqi brigada"
        subtitle="O'z brigadalariga berilmagan — tashqi jamoa kutilayotgan buyurtmalar."
      />
      <Card title="Kutilayotgan buyurtmalar">
        {isLoading ? (
          <Spinner label="Yuklanmoqda..." />
        ) : error ? (
          <p className="text-[var(--color-danger)]">{extractErrorMessage(error)}</p>
        ) : orders.length === 0 ? (
          <EmptyState title="Kutilayotgan buyurtma yo'q" />
        ) : (
          <DataTable className="min-w-[780px]">
            <DataTableHead>
              <tr>
                <th className="px-4 py-3">Raqam</th>
                <th className="px-4 py-3">Mijoz</th>
                <th className="px-4 py-3">Tashqi brigada</th>
                <th className="px-4 py-3">Holat</th>
                <th className="px-4 py-3">Muddat</th>
                <th className="px-4 py-3 text-right">Amallar</th>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {orders.map((o) => {
                const clientPhone = o.client_phone ?? o.client?.phone
                return (
                  <tr key={o.id}>
                    <td className="px-4 py-3 font-medium">{o.order_number}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium">
                        {o.client_name ?? o.client?.full_name ?? `ID ${o.client_id}`}
                      </p>
                      <p className="text-xs text-[var(--color-muted)]">
                        {clientPhone || '—'}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">
                        {o.external_brigade_leader ||
                          o.external_brigade_name ||
                          '—'}
                      </p>
                      {o.external_brigade_name && o.external_brigade_leader ? (
                        <p className="text-xs text-[var(--color-muted)]">
                          {o.external_brigade_name}
                        </p>
                      ) : null}
                      {o.external_brigade_phone ? (
                        <p className="text-xs text-[var(--color-muted)]">
                          {o.external_brigade_phone}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="info">
                        {ORDER_STATUS_LABELS[o.status] ?? o.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {formatDate(o.scheduled_start_date)} —{' '}
                      {formatDate(o.target_completion_date)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <RowActions>
                        <IconButton
                          label="Batafsil"
                          onClick={() => setSelectedId(o.id)}
                        >
                          <IconEye size={16} />
                        </IconButton>
                        <IconButton
                          label="Tahrirlash / biriktirish"
                          onClick={() => setEditOrder(o)}
                        >
                          <IconEdit size={16} />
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
      <EditOrderModal
        order={editOrder}
        onClose={() => {
          setEditOrder(null)
          void qc.invalidateQueries({ queryKey: ['orders'] })
        }}
      />
      <OrderDetailModal
        orderId={selectedId}
        onClose={() => setSelectedId(null)}
      />
    </div>
  )
}

function OrdersTab({ autoOpenNew }: { autoOpenNew?: boolean }) {
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'
  const [status, setStatus] = useState<OrderStatus | ''>('')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [financeOrder, setFinanceOrder] = useState<Order | null>(null)
  const [editOrder, setEditOrder] = useState<Order | null>(null)
  const [deleteOrderTarget, setDeleteOrderTarget] = useState<Order | null>(null)
  const [createOpen, setCreateOpen] = useState(Boolean(autoOpenNew))
  const qc = useQueryClient()

  const deleteOrderMut = useMutation({
    mutationFn: (id: number) => deleteOrder(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['orders'] })
      setDeleteOrderTarget(null)
    },
  })

  const { data, isLoading, error } = useQuery({
    queryKey: ['orders', status, search],
    queryFn: () =>
      fetchOrders({
        status: status || undefined,
        search: search || undefined,
      }),
  })

  const orders = data ?? []

  return (
    <div className="space-y-4 pt-4">
      <Card>
        <div className="grid grid-cols-1 gap-3 sm:flex sm:flex-wrap">
          <Select
            label="Holat"
            value={status}
            onChange={(e) => setStatus(e.target.value as OrderStatus | '')}
            className="w-full sm:w-auto sm:min-w-[200px]"
          >
            <option value="">Barchasi</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {ORDER_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
          <Input
            label="Qidiruv"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Mijoz, telefon, raqam"
            className="w-full sm:min-w-[200px] sm:flex-1"
          />
          <div className="flex items-end">
            <Button
              className="w-full sm:w-auto"
              onClick={() => setCreateOpen(true)}
            >
              + Yangi buyurtma
            </Button>
          </div>
        </div>
      </Card>

      <Card title="Buyurtmalar ro'yxati">
        {isLoading ? (
          <Spinner label="Buyurtmalar yuklanmoqda..." />
        ) : error ? (
          <p className="text-[var(--color-danger)]">{extractErrorMessage(error)}</p>
        ) : orders.length === 0 ? (
          <EmptyState title="Buyurtmalar topilmadi" />
        ) : (
          <ButtonScrollTable
            orders={orders}
            onSelect={setSelectedId}
            onFinance={isAdmin ? setFinanceOrder : undefined}
            onEdit={setEditOrder}
            onDelete={setDeleteOrderTarget}
          />
        )}
      </Card>

      <CreateOrderModal open={createOpen} onClose={() => setCreateOpen(false)} />
      <EditOrderModal order={editOrder} onClose={() => setEditOrder(null)} />
      <OrderFinanceModal
        orderId={financeOrder?.id ?? null}
        orderNumber={financeOrder?.order_number}
        onClose={() => setFinanceOrder(null)}
      />
      <ConfirmModal
        open={deleteOrderTarget != null}
        onClose={() => setDeleteOrderTarget(null)}
        title="Buyurtmani o'chirish"
        message={
          deleteOrderTarget
            ? `${deleteOrderTarget.order_number} o'chirilsinmi?`
            : ''
        }
        confirmLabel="O'chirish"
        loading={deleteOrderMut.isPending}
        onConfirm={() =>
          deleteOrderTarget && deleteOrderMut.mutate(deleteOrderTarget.id)
        }
      />
      <OrderDetailModal
        orderId={selectedId}
        onClose={() => setSelectedId(null)}
      />
    </div>
  )
}

function ButtonScrollTable({
  orders,
  onSelect,
  onFinance,
  onEdit,
  onDelete,
}: {
  orders: Order[]
  onSelect: (id: number) => void
  onFinance?: (order: Order) => void
  onEdit: (order: Order) => void
  onDelete: (order: Order) => void
}) {
  return (
    <DataTable className="min-w-[880px]">
      <DataTableHead>
        <tr>
          <th className="px-4 py-3">Raqam</th>
          <th className="px-4 py-3">Mijoz</th>
          <th className="px-4 py-3">Brigada</th>
          <th className="px-4 py-3">Holat</th>
          <th className="px-4 py-3">Jami</th>
          <th className="px-4 py-3">Avans</th>
          <th className="px-4 py-3">Qarz</th>
          <th className="px-4 py-3 text-right">Amallar</th>
        </tr>
      </DataTableHead>
      <DataTableBody>
        {orders.map((o) => (
          <tr key={o.id}>
            <td className="px-4 py-3 font-medium">{o.order_number}</td>
            <td className="px-4 py-3">
              {o.client_name ?? o.client?.full_name ?? `ID ${o.client_id}`}
            </td>
            <td className="px-4 py-3 text-sm">
              {o.brigade_name || o.assigned_brigade?.name ? (
                o.brigade_name || o.assigned_brigade?.name
              ) : o.awaiting_external_brigade ||
                o.external_brigade_name ||
                o.external_brigade_leader ||
                o.external_brigade_phone ? (
                <Badge tone="warning">Tashqi</Badge>
              ) : (
                '—'
              )}
            </td>
            <td className="px-4 py-3">
              <Badge tone="info">{ORDER_STATUS_LABELS[o.status]}</Badge>
            </td>
            <td className="px-4 py-3">{formatMoney(o.total_amount)}</td>
            <td className="px-4 py-3">{formatMoney(o.advance_amount)}</td>
            <td className="px-4 py-3">
              <Badge tone={o.debt_amount > 0 ? 'warning' : 'success'}>
                {formatMoney(o.debt_amount)}
              </Badge>
            </td>
            <td className="px-4 py-3 text-right">
              <RowActions>
                {onFinance ? (
                  <IconButton label="Moliya" onClick={() => onFinance(o)}>
                    <IconPay size={16} />
                  </IconButton>
                ) : null}
                <IconButton label="Batafsil" onClick={() => onSelect(o.id)}>
                  <IconEye size={16} />
                </IconButton>
                <IconButton label="Tahrirlash" onClick={() => onEdit(o)}>
                  <IconEdit size={16} />
                </IconButton>
                <IconButton
                  label="O'chirish"
                  tone="danger"
                  onClick={() => onDelete(o)}
                >
                  <IconTrash size={16} />
                </IconButton>
              </RowActions>
            </td>
          </tr>
        ))}
      </DataTableBody>
    </DataTable>
  )
}

function OrderFormFields({
  form,
  setForm,
  brigades,
  statusLabel = 'Holat',
}: {
  form: OrderFormState
  setForm: (value: OrderFormState | ((prev: OrderFormState) => OrderFormState)) => void
  brigades: Brigade[]
  statusLabel?: string
}) {
  const { data: styles } = useQuery({
    queryKey: ['styles', 'active'],
    queryFn: () => fetchStyles(true),
  })
  const { data: receiptSettings } = useQuery({
    queryKey: ['settings', 'receipt'],
    queryFn: fetchReceiptSettings,
  })
  const tunikaMeter =
    Number(receiptSettings?.tunika_meter_m || 1.25) || 1.25
  const tunikaPrice =
    Number(receiptSettings?.tunika_price || 0) || 0
  const inputMeters = Number(
    String(form.measurements_summary).replace(',', '.'),
  )
  const rollMeters = formatRollMeters(inputMeters, tunikaMeter)
  const rollQty =
    Number.isFinite(inputMeters) && inputMeters > 0 && tunikaMeter > 0
      ? inputMeters / tunikaMeter
      : 0
  const estimatedPrice =
    rollQty > 0 && tunikaPrice > 0 ? Math.round(rollQty * tunikaPrice) : 0

  const selectedBrigadeId =
    form.brigade_mode === 'internal' && form.assigned_brigade_id
      ? Number(form.assigned_brigade_id)
      : null

  const { data: brigadeOrders } = useQuery({
    queryKey: ['brigade-active-orders', selectedBrigadeId],
    queryFn: () => fetchBrigadeActiveOrders(selectedBrigadeId!),
    enabled: selectedBrigadeId != null,
  })

  useEffect(() => {
    if (!styles?.length || form.style_id) return
    if (!form.style_name && !form.style_reference_url) return
    const match = styles.find((s) => {
      const imgs = styleImageList(s)
      return (
        s.name === form.style_name ||
        (form.style_reference_url != null &&
          form.style_reference_url !== '' &&
          imgs.includes(form.style_reference_url))
      )
    })
    if (match) {
      const imgs = styleImageList(match)
      setForm((prev) => ({
        ...prev,
        style_id: String(match.id),
        style_name: match.name,
        style_reference_url: imgs[0] ?? '',
      }))
    }
  }, [
    styles,
    form.style_id,
    form.style_name,
    form.style_reference_url,
    setForm,
  ])

  const selectedBrigade = brigades.find(
    (b) => String(b.id) === form.assigned_brigade_id,
  )

  function onBrigadeChange(brigadeId: string) {
    const next: OrderFormState = {
      ...form,
      brigade_mode: 'internal',
      assigned_brigade_id: brigadeId,
      external_brigade_name: '',
      external_brigade_leader: '',
      external_brigade_phone: '',
    }
    if (brigadeId && !form.scheduled_start_date) {
      const brigade = brigades.find((b) => String(b.id) === brigadeId)
      if (brigade?.free_from) {
        next.scheduled_start_date = toDateInputValue(brigade.free_from)
      }
    }
    setForm(next)
  }

  function onStyleChange(styleId: string) {
    if (!styleId) {
      setForm({
        ...form,
        style_id: '',
        style_name: '',
        style_reference_url: '',
      })
      return
    }
    const style = styles?.find((s) => String(s.id) === styleId)
    const imgs = style ? styleImageList(style) : []
    setForm({
      ...form,
      style_id: styleId,
      style_name: style?.name ?? '',
      style_reference_url: imgs[0] ?? '',
    })
  }

  return (
    <>
      <Select
        label="Fason"
        value={form.style_id}
        onChange={(e) => onStyleChange(e.target.value)}
      >
        <option value="">Tanlanmagan</option>
        {(styles ?? []).map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>
      <div className="space-y-2">
        <Input
          label="O'lchov (m)"
          type="number"
          step="0.01"
          min={0}
          value={form.measurements_summary}
          onChange={(e) =>
            setForm({ ...form, measurements_summary: e.target.value })
          }
          required
        />
        <div className="rounded-xl border border-[var(--color-border)] bg-white px-3 py-2 text-sm">
          <p className="text-xs text-[var(--color-muted)]">
            Sozlama eni:{' '}
            <span className="font-medium text-[var(--color-ink)]">
              {tunikaMeter} m
            </span>
            {tunikaPrice > 0 ? (
              <>
                {' '}
                · Narx:{' '}
                <span className="font-medium text-[var(--color-ink)]">
                  {formatMoney(tunikaPrice)}
                </span>
              </>
            ) : null}
          </p>
          <p className="mt-1 font-medium text-[var(--color-ink)]">
            Chiqadi: {rollMeters ? `${rollMeters} m` : '—'}
            {rollMeters ? (
              <span className="ml-1 text-xs font-normal text-[var(--color-muted)]">
                ({form.measurements_summary || '0'} ÷ {tunikaMeter})
              </span>
            ) : null}
          </p>
          {estimatedPrice > 0 ? (
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border)] pt-1.5">
              <p className="font-medium text-[var(--color-accent)]">
                Taxminiy narx: {formatMoney(estimatedPrice)}
              </p>
              <button
                type="button"
                className="text-xs font-medium text-[var(--color-accent)] hover:underline"
                onClick={() =>
                  setForm({ ...form, total_amount: String(estimatedPrice) })
                }
              >
                Jami summaga qo&apos;llash
              </button>
            </div>
          ) : null}
        </div>
      </div>
      <MoneyInput
        label="Jami summa"
        value={form.total_amount}
        onValueChange={(raw) => setForm({ ...form, total_amount: raw })}
      />
      <MoneyInput
        label="Avans"
        value={form.advance_amount}
        onValueChange={(raw) => setForm({ ...form, advance_amount: raw })}
      />

      <div className="sm:col-span-2 space-y-3 rounded-2xl border border-[var(--color-border)] bg-stone-50/70 p-4">
        <div>
          <p className="text-sm font-semibold text-[var(--color-ink)]">
            Brigadaga biriktirish
          </p>
          <p className="text-xs text-[var(--color-muted)]">
            Avval brigadani tanlang — keyin boshlash va yakunlash sanalari ochiladi
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              setForm({
                ...form,
                brigade_mode: 'internal',
                external_brigade_name: '',
                external_brigade_leader: '',
                external_brigade_phone: '',
              })
            }
            className={`rounded-xl px-3 py-2 text-sm font-medium ring-1 transition ${
              form.brigade_mode === 'internal'
                ? 'bg-[var(--color-ink)] text-white ring-[var(--color-ink)]'
                : 'bg-white text-[var(--color-ink)] ring-[var(--color-border)]'
            }`}
          >
            O&apos;z brigadalari
          </button>
          <button
            type="button"
            onClick={() =>
              setForm({
                ...form,
                brigade_mode: 'external',
                assigned_brigade_id: '',
              })
            }
            className={`rounded-xl px-3 py-2 text-sm font-medium ring-1 transition ${
              form.brigade_mode === 'external'
                ? 'bg-[var(--color-ink)] text-white ring-[var(--color-ink)]'
                : 'bg-white text-[var(--color-ink)] ring-[var(--color-border)]'
            }`}
          >
            Boshqa brigada
          </button>
        </div>

        {form.brigade_mode === 'internal' ? (
          <>
            <Select
              label="Brigada"
              value={form.assigned_brigade_id}
              onChange={(e) => onBrigadeChange(e.target.value)}
            >
              <option value="">Hali biriktirilmagan</option>
              {brigades.map((b) => (
                <option key={b.id} value={b.id}>
                  {brigadeSelectLabel(b)}
                </option>
              ))}
            </Select>
            {selectedBrigade ? (
              <div className="space-y-2 rounded-xl border border-[var(--color-border)] bg-white p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={selectedBrigade.is_busy ? 'warning' : 'success'}>
                    {selectedBrigade.is_busy ? 'Band' : "Bo'sh"}
                  </Badge>
                  <span className="text-sm text-[var(--color-muted)]">
                    {brigadeAvailabilityLabel(selectedBrigade)}
                  </span>
                </div>
                {selectedBrigade.leader_name || selectedBrigade.phone ? (
                  <p className="text-sm text-[var(--color-ink)]">
                    {[selectedBrigade.leader_name, selectedBrigade.phone]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                ) : null}
                <div>
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-[var(--color-muted)]">
                    Joriy buyurtmalar (
                    {selectedBrigade.active_orders_count ??
                      brigadeOrders?.length ??
                      0}
                    )
                  </p>
                  {(brigadeOrders?.length ?? 0) === 0 ? (
                    <p className="text-sm text-[var(--color-muted)]">
                      Faol buyurtma yo&apos;q
                    </p>
                  ) : (
                    <ul className="max-h-36 space-y-1.5 overflow-y-auto text-sm">
                      {brigadeOrders!.map((o) => (
                        <li
                          key={o.id}
                          className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg bg-stone-50 px-2.5 py-1.5"
                        >
                          <span>
                            <span className="font-medium">{o.order_number}</span>
                            {o.client_name ? ` · ${o.client_name}` : ''}
                            {o.style_name ? ` · ${o.style_name}` : ''}
                          </span>
                          <span className="text-xs text-[var(--color-muted)]">
                            {formatDate(o.scheduled_start_date)} —{' '}
                            {formatDate(o.target_completion_date)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Brigadir F.I.Sh. (ixtiyoriy)"
              value={form.external_brigade_leader}
              onChange={(e) =>
                setForm({ ...form, external_brigade_leader: e.target.value })
              }
              placeholder="Ism familiya — bilmasangiz bo'sh qoldiring"
            />
            <Input
              label="Telefon (ixtiyoriy)"
              value={form.external_brigade_phone}
              onChange={(e) =>
                setForm({ ...form, external_brigade_phone: e.target.value })
              }
              placeholder="+998..."
            />
            <div className="sm:col-span-2">
              <Input
                label="Brigada nomi (ixtiyoriy)"
                value={form.external_brigade_name}
                onChange={(e) =>
                  setForm({ ...form, external_brigade_name: e.target.value })
                }
                placeholder="Masalan: Tashqi jamoa"
              />
            </div>
            <p className="sm:col-span-2 text-xs text-[var(--color-muted)]">
              Ma&apos;lumot bo&apos;lmasa ham buyurtma &quot;Tashqi
              brigada&quot; ro&apos;yxatida kutiladi — keyin ism/telefon
              qo&apos;shib yoki o&apos;z brigadangizga biriktirishingiz mumkin.
            </p>
          </div>
        )}
      </div>

      {form.brigade_mode === 'external' || Boolean(form.assigned_brigade_id) ? (
        <>
          <Input
            label="Boshlash sanasi"
            type="date"
            value={form.scheduled_start_date}
            onChange={(e) =>
              setForm({ ...form, scheduled_start_date: e.target.value })
            }
            required
          />
          <Input
            label="Yakunlash sanasi"
            type="date"
            value={form.target_completion_date}
            onChange={(e) =>
              setForm({ ...form, target_completion_date: e.target.value })
            }
            required
          />
        </>
      ) : (
        <p className="sm:col-span-2 rounded-xl border border-dashed border-[var(--color-border)] bg-stone-50/60 px-3 py-2.5 text-xs text-[var(--color-muted)]">
          Boshlash va yakunlash sanalarini belgilash uchun avval brigadani tanlang.
        </p>
      )}

      <Select
        label={statusLabel}
        value={form.status}
        onChange={(e) =>
          setForm({ ...form, status: e.target.value as OrderStatus })
        }
      >
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {ORDER_STATUS_LABELS[s]}
          </option>
        ))}
      </Select>
    </>
  )
}

function CreateOrderModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const qc = useQueryClient()
  const { data: brigades } = useQuery({
    queryKey: ['brigades'],
    queryFn: fetchBrigades,
  })
  const [clientSearch, setClientSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [selectedClient, setSelectedClient] = useState<Client | null>(null)
  const [form, setForm] = useState<OrderFormState>(emptyOrderForm())
  const [newClient, setNewClient] = useState({ full_name: '', phone: '' })

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(clientSearch), 300)
    return () => clearTimeout(t)
  }, [clientSearch])

  useEffect(() => {
    if (!open) {
      setClientSearch('')
      setDebouncedSearch('')
      setSelectedClient(null)
      setNewClient({ full_name: '', phone: '' })
      setForm(emptyOrderForm())
    }
  }, [open])

  const { data: searchResults, isFetching: searchLoading } = useQuery({
    queryKey: ['clients', 'search', debouncedSearch],
    queryFn: () => fetchClients(debouncedSearch),
    enabled: open && debouncedSearch.trim().length >= 1 && selectedClient == null,
  })

  const showNoMatch =
    selectedClient == null &&
    debouncedSearch.trim().length >= 2 &&
    !searchLoading &&
    (searchResults?.length ?? 0) === 0

  useEffect(() => {
    if (!showNoMatch) return
    setNewClient((prev) =>
      prev.full_name.trim()
        ? prev
        : { ...prev, full_name: debouncedSearch.trim() },
    )
  }, [showNoMatch, debouncedSearch])

  const mut = useMutation({
    mutationFn: async () => {
      let clientId = selectedClient?.id
      if (!clientId && newClient.full_name) {
        const c = await createClient({
          full_name: newClient.full_name,
          phone: newClient.phone,
          source: 'walk_in',
        })
        clientId = c.id
      }
      if (!clientId) {
        throw new Error('Mijozni tanlang yoki yangisini qo\'shing')
      }
      if (!form.scheduled_start_date || !form.target_completion_date) {
        throw new Error('Boshlash va yakunlash sanalarini kiriting')
      }
      const brigade = brigadePayload(form)
      const measureIn = Number(
        String(form.measurements_summary).replace(',', '.'),
      )
      return createOrder({
        client_id: clientId,
        ...brigade,
        style_name: form.style_name || null,
        style_reference_url: form.style_reference_url || null,
        measurement_input_m: Number.isFinite(measureIn) ? measureIn : null,
        measurements_summary: form.measurements_summary
          ? String(form.measurements_summary)
          : null,
        scheduled_start_date: form.scheduled_start_date,
        target_completion_date: form.target_completion_date,
        total_amount: Number(form.total_amount) || 0,
        advance_amount: Number(form.advance_amount) || 0,
        paid_amount: Number(form.advance_amount) || 0,
        debt_amount:
          (Number(form.total_amount) || 0) -
          (Number(form.advance_amount) || 0),
        status: form.status,
      })
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['orders'] })
      void qc.invalidateQueries({ queryKey: ['brigades'] })
      onClose()
    },
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Yangi buyurtma"
      size="xl"
      footer={
        <>
          <Button variant="secondary" type="button" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" form="create-order" loading={mut.isPending}>
            Yaratish
          </Button>
        </>
      }
    >
      <form
        id="create-order"
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          mut.mutate()
        }}
      >
        <div className="sm:col-span-2 space-y-3 rounded-2xl border border-[var(--color-border)] bg-gradient-to-b from-white to-[var(--color-primary-soft)] p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-[var(--color-ink)]">
                Mijoz
              </p>
              <p className="text-xs text-[var(--color-muted)]">
                Ism yoki telefon bo‘yicha qidiring
              </p>
            </div>
            {selectedClient && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200">
                <IconCheck size={12} />
                Tanlandi
              </span>
            )}
          </div>

          {selectedClient ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--color-border)] bg-white px-3 py-3 shadow-sm">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent-soft)] text-sm font-semibold text-[var(--color-accent)]">
                  {selectedClient.full_name.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate font-medium text-[var(--color-ink)]">
                    {selectedClient.full_name}
                  </p>
                  <p className="text-sm text-[var(--color-muted)]">
                    {selectedClient.phone}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setSelectedClient(null)
                  setClientSearch('')
                  setNewClient({ full_name: '', phone: '' })
                }}
              >
                O&apos;zgartirish
              </Button>
            </div>
          ) : (
            <>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-[var(--color-muted)]">
                  <IconSearch size={16} />
                </span>
                <input
                  value={clientSearch}
                  onChange={(e) => {
                    setClientSearch(e.target.value)
                    setSelectedClient(null)
                  }}
                  placeholder="Masalan: Botir yoki +998..."
                  className="w-full rounded-xl border border-[var(--color-border)] bg-white py-2.5 pl-10 pr-3 text-sm text-[var(--color-ink)] outline-none transition placeholder:text-[var(--color-muted)] focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-soft)]"
                />
              </div>

              {searchLoading && debouncedSearch.trim() && (
                <p className="text-sm text-[var(--color-muted)]">
                  Qidirilmoqda...
                </p>
              )}

              {(searchResults?.length ?? 0) > 0 && (
                <ul className="max-h-48 space-y-1.5 overflow-y-auto">
                  {searchResults!.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        className="flex w-full items-center gap-3 rounded-xl border border-transparent bg-white/80 px-3 py-2.5 text-left transition hover:border-[var(--color-border)] hover:bg-white hover:shadow-sm"
                        onClick={() => {
                          setSelectedClient(c)
                          setClientSearch('')
                          setNewClient({ full_name: '', phone: '' })
                        }}
                      >
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-stone-100 text-sm font-semibold text-[var(--color-ink)]">
                          {c.full_name.slice(0, 1).toUpperCase()}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-[var(--color-ink)]">
                            {c.full_name}
                          </span>
                          <span className="block text-xs text-[var(--color-muted)]">
                            {c.phone}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {showNoMatch && (
                <div className="space-y-3 rounded-xl border border-dashed border-amber-300/80 bg-amber-50/60 p-3">
                  <div className="flex items-start gap-2">
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-[var(--color-accent)] shadow-sm">
                      <IconUser size={16} />
                    </span>
                    <div>
                      <p className="text-sm font-medium text-amber-950">
                        Mijoz topilmadi
                      </p>
                      <p className="text-xs text-amber-900/80">
                        Yangi mijoz sifatida qo‘shing — buyurtma bilan birga
                        saqlanadi.
                      </p>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      label="F.I.Sh."
                      value={newClient.full_name}
                      onChange={(e) =>
                        setNewClient({
                          ...newClient,
                          full_name: e.target.value,
                        })
                      }
                      placeholder={debouncedSearch || 'Ism familiya'}
                      required
                    />
                    <Input
                      label="Telefon"
                      value={newClient.phone}
                      onChange={(e) =>
                        setNewClient({ ...newClient, phone: e.target.value })
                      }
                      placeholder="+998..."
                      required
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </div>
        <OrderFormFields
          form={form}
          setForm={setForm}
          brigades={brigades ?? []}
          statusLabel="Boshlang'ich holat"
        />
        {mut.isError && (
          <p className="sm:col-span-2 text-sm text-[var(--color-danger)]">
            {extractErrorMessage(mut.error)}
          </p>
        )}
      </form>
    </Modal>
  )
}

function EditOrderModal({
  order,
  onClose,
}: {
  order: Order | null
  onClose: () => void
}) {
  const qc = useQueryClient()
  const open = order != null
  const { data: brigades } = useQuery({
    queryKey: ['brigades'],
    queryFn: fetchBrigades,
    enabled: open,
  })
  const [form, setForm] = useState<OrderFormState>(emptyOrderForm())

  useEffect(() => {
    if (order) setForm(orderToForm(order))
  }, [order])

  const mut = useMutation({
    mutationFn: () => {
      if (!order) throw new Error('Buyurtma topilmadi')
      if (!form.scheduled_start_date || !form.target_completion_date) {
        throw new Error('Sanalar majburiy')
      }
      const total = Number(form.total_amount) || 0
      const advance = Number(form.advance_amount) || 0
      const brigade = brigadePayload(form)
      const measureIn = Number(
        String(form.measurements_summary).replace(',', '.'),
      )
      return updateOrder(order.id, {
        ...brigade,
        style_name: form.style_name || null,
        style_reference_url: form.style_reference_url || null,
        measurement_input_m: Number.isFinite(measureIn) ? measureIn : null,
        measurements_summary: form.measurements_summary
          ? String(form.measurements_summary)
          : null,
        scheduled_start_date: form.scheduled_start_date,
        target_completion_date: form.target_completion_date,
        total_amount: total,
        advance_amount: advance,
        debt_amount: Math.max(0, total - advance),
        status: form.status,
      })
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['orders'] })
      void qc.invalidateQueries({ queryKey: ['order', order?.id] })
      void qc.invalidateQueries({ queryKey: ['brigades'] })
      onClose()
    },
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        order ? `Buyurtmani tahrirlash — ${order.order_number}` : 'Tahrirlash'
      }
      size="xl"
      footer={
        <>
          <Button variant="secondary" type="button" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" form="edit-order" loading={mut.isPending}>
            Saqlash
          </Button>
        </>
      }
    >
      <form
        id="edit-order"
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          mut.mutate()
        }}
      >
        {order && (
          <div className="sm:col-span-2 rounded-lg border border-[var(--color-border)] bg-stone-50/80 px-3 py-2 text-sm">
            Mijoz:{' '}
            <span className="font-medium">
              {order.client?.full_name ?? `ID ${order.client_id}`}
            </span>
            {order.client?.phone ? ` — ${order.client.phone}` : ''}
          </div>
        )}
        <OrderFormFields
          form={form}
          setForm={setForm}
          brigades={brigades ?? []}
        />
        {mut.isError && (
          <p className="sm:col-span-2 text-sm text-[var(--color-danger)]">
            {extractErrorMessage(mut.error)}
          </p>
        )}
      </form>
    </Modal>
  )
}

function ClientsTab() {
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [editClient, setEditClient] = useState<Client | null>(null)
  const [deleteClientTarget, setDeleteClientTarget] = useState<Client | null>(
    null,
  )

  const { data, isLoading, error } = useQuery({
    queryKey: ['clients', search],
    queryFn: () => fetchClients(search || undefined),
  })

  const deleteMut = useMutation({
    mutationFn: (id: number) => deleteClient(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['clients'] })
      setDeleteClientTarget(null)
    },
  })

  const clients = data ?? []

  return (
    <div className="space-y-4 pt-4">
      <Card>
        <div className="flex flex-wrap gap-3">
          <Input
            label="Qidiruv"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Ism yoki telefon"
            className="min-w-[200px] flex-1"
          />
          <div className="flex items-end">
            <Button onClick={() => setCreateOpen(true)}>
              <span className="inline-flex items-center gap-2">
                <IconPlus size={16} />
                Yangi mijoz
              </span>
            </Button>
          </div>
        </div>
      </Card>

      <Card title="Mijozlar ro'yxati">
        {isLoading ? (
          <Spinner label="Mijozlar yuklanmoqda..." />
        ) : error ? (
          <p className="text-[var(--color-danger)]">
            {extractErrorMessage(error)}
          </p>
        ) : clients.length === 0 ? (
          <EmptyState title="Mijozlar topilmadi" />
        ) : (
          <DataTable>
            <DataTableHead>
              <tr>
                <th className="px-4 py-3">F.I.Sh.</th>
                <th className="px-4 py-3">Telefon</th>
                <th className="px-4 py-3">Manzil</th>
                <th className="px-4 py-3">Manba</th>
                <th className="px-4 py-3 text-right">Amallar</th>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {clients.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-medium">{c.full_name}</td>
                  <td className="px-4 py-3">{c.phone}</td>
                  <td className="px-4 py-3">{c.address ?? '—'}</td>
                  <td className="px-4 py-3">{c.source}</td>
                  <td className="px-4 py-3 text-right">
                    <RowActions>
                      <IconButton
                        label="Tahrirlash"
                        onClick={() => setEditClient(c)}
                      >
                        <IconEdit size={16} />
                      </IconButton>
                      <IconButton
                        label="O'chirish"
                        tone="danger"
                        onClick={() => setDeleteClientTarget(c)}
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

      <ClientFormModal
        open={createOpen}
        title="Yangi mijoz"
        onClose={() => setCreateOpen(false)}
        onSave={async (body) => {
          await createClient(body)
          void qc.invalidateQueries({ queryKey: ['clients'] })
          setCreateOpen(false)
        }}
      />
      <ClientFormModal
        open={editClient != null}
        title="Mijozni tahrirlash"
        initial={editClient ?? undefined}
        onClose={() => setEditClient(null)}
        onSave={async (body) => {
          if (!editClient) return
          await updateClient(editClient.id, body)
          void qc.invalidateQueries({ queryKey: ['clients'] })
          setEditClient(null)
        }}
      />
      <ConfirmModal
        open={deleteClientTarget != null}
        onClose={() => setDeleteClientTarget(null)}
        title="Mijozni o'chirish"
        message={
          deleteClientTarget
            ? `${deleteClientTarget.full_name} o'chirilsinmi?`
            : ''
        }
        confirmLabel="O'chirish"
        loading={deleteMut.isPending}
        onConfirm={() =>
          deleteClientTarget && deleteMut.mutate(deleteClientTarget.id)
        }
      />
    </div>
  )
}

function ClientFormModal({
  open,
  title,
  initial,
  onClose,
  onSave,
}: {
  open: boolean
  title: string
  initial?: Client
  onClose: () => void
  onSave: (data: {
    full_name: string
    phone: string
    address?: string | null
    source: string
    notes?: string | null
  }) => Promise<void>
}) {
  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    address: '',
    source: 'walk_in',
    notes: '',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (open) {
      setForm({
        full_name: initial?.full_name ?? '',
        phone: initial?.phone ?? '',
        address: initial?.address ?? '',
        source: initial?.source ?? 'walk_in',
        notes: initial?.notes ?? '',
      })
      setError('')
    }
  }, [open, initial])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      await onSave({
        full_name: form.full_name.trim(),
        phone: form.phone.trim(),
        address: form.address.trim() || null,
        source: form.source,
        notes: form.notes.trim() || null,
      })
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
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" form="client-form" loading={saving}>
            Saqlash
          </Button>
        </>
      }
    >
      <form id="client-form" className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => void submit(e)}>
        <Input
          label="F.I.Sh."
          value={form.full_name}
          onChange={(e) => setForm({ ...form, full_name: e.target.value })}
          required
        />
        <Input
          label="Telefon"
          value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value })}
          required
        />
        <Input
          label="Manzil"
          value={form.address}
          onChange={(e) => setForm({ ...form, address: e.target.value })}
          className="sm:col-span-2"
        />
        <Select
          label="Manba"
          value={form.source}
          onChange={(e) => setForm({ ...form, source: e.target.value })}
        >
          <option value="walk_in">Do&apos;kondan</option>
          <option value="referral">Tavsiya</option>
          <option value="social">Ijtimoiy tarmoq</option>
          <option value="other">Boshqa</option>
        </Select>
        <Input
          label="Izoh"
          value={form.notes}
          onChange={(e) => setForm({ ...form, notes: e.target.value })}
          className="sm:col-span-2"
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

function OrderDetailModal({
  orderId,
  onClose,
}: {
  orderId: number | null
  onClose: () => void
}) {
  const qc = useQueryClient()
  const { user } = useAuth()
  const open = orderId != null
  const { data: order, isLoading } = useQuery({
    queryKey: ['order', orderId],
    queryFn: () => fetchOrder(orderId!),
    enabled: open,
  })
  const { data: photos } = useQuery({
    queryKey: ['order', orderId, 'photos'],
    queryFn: () => fetchOrderPhotos(orderId!),
    enabled: open,
  })
  const { data: payments, isLoading: paymentsLoading } = useQuery({
    queryKey: ['order', orderId, 'payments'],
    queryFn: () => fetchOrderPayments(orderId!),
    enabled: open,
  })
  const [status, setStatus] = useState<OrderStatus | ''>('')
  const [paymentOpen, setPaymentOpen] = useState(false)

  const updateMut = useMutation({
    mutationFn: () =>
      updateOrder(orderId!, { status: status || order!.status }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['orders'] })
      void qc.invalidateQueries({ queryKey: ['order', orderId] })
    },
  })

  async function onPhoto(stage: 'before' | 'after', file: File) {
    try {
      await uploadOrderPhoto(orderId!, stage, file)
      void qc.invalidateQueries({ queryKey: ['order', orderId, 'photos'] })
    } catch (err) {
      window.alert(extractErrorMessage(err))
      throw err
    }
  }

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={order ? `Buyurtma ${order.order_number}` : 'Buyurtma'}
        size="xl"
        footer={
          <>
            {user?.role === 'admin' && order && (
              <Button onClick={() => setPaymentOpen(true)}>
                To&apos;lov qabul qilish
              </Button>
            )}
            <Button variant="secondary" onClick={onClose}>
              Yopish
            </Button>
          </>
        }
      >
        {isLoading || !order ? (
          <Spinner label="Yuklanmoqda..." />
        ) : (
          <SnapshotDetail
            order={order}
            photos={photos ?? []}
            payments={payments ?? []}
            paymentsLoading={paymentsLoading}
            status={status}
            setStatus={setStatus}
            onStatusSave={() => updateMut.mutate()}
            statusSaving={updateMut.isPending}
            onPhoto={onPhoto}
          />
        )}
      </Modal>
      {order && (
        <OrderPaymentModal
          open={paymentOpen}
          order={order}
          onClose={() => setPaymentOpen(false)}
        />
      )}
    </>
  )
}

function SnapshotDetail({
  order,
  photos,
  payments,
  paymentsLoading,
  status,
  setStatus,
  onStatusSave,
  statusSaving,
  onPhoto,
}: {
  order: Order
  photos: Awaited<ReturnType<typeof fetchOrderPhotos>>
  payments: OrderPayment[]
  paymentsLoading: boolean
  status: OrderStatus | ''
  setStatus: (s: OrderStatus | '') => void
  onStatusSave: () => void
  statusSaving: boolean
  onPhoto: (stage: 'before' | 'after', file: File) => Promise<void>
}) {
  const [tab, setTab] = useState('overview')

  useEffect(() => {
    setTab('overview')
  }, [order.id])

  const detailTabs = [
    { id: 'overview', label: 'Umumiy' },
    {
      id: 'payments',
      label: `To'lovlar${payments.length ? ` (${payments.length})` : ''}`,
    },
    { id: 'photos', label: 'Rasmlar' },
  ]

  return (
    <div className="space-y-4">
      <Tabs tabs={detailTabs} active={tab} onChange={setTab} />

      {tab === 'overview' ? (
        <div className="space-y-5">
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-[var(--color-muted)]">Mijoz</dt>
              <dd>
                {order.client_name ??
                  order.client?.full_name ??
                  `ID ${order.client_id}`}
                {order.client_phone ? (
                  <span className="text-[var(--color-muted)]">
                    {' '}
                    · {order.client_phone}
                  </span>
                ) : null}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">Holat</dt>
              <dd>{ORDER_STATUS_LABELS[order.status]}</dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">Jami / Qarz</dt>
              <dd className="flex flex-wrap items-center gap-1.5">
                <Badge tone="info">{formatMoney(order.total_amount)}</Badge>
                <span className="text-[var(--color-muted)]">/</span>
                <Badge tone={order.debt_amount > 0 ? 'warning' : 'success'}>
                  {formatMoney(order.debt_amount)}
                </Badge>
              </dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">Brigada</dt>
              <dd>
                {order.brigade_name || order.assigned_brigade?.name ? (
                  order.brigade_name || order.assigned_brigade?.name
                ) : order.awaiting_external_brigade ||
                  order.external_brigade_name ||
                  order.external_brigade_leader ||
                  order.external_brigade_phone ? (
                  <span>
                    Tashqi:{' '}
                    {[
                      order.external_brigade_leader,
                      order.external_brigade_name,
                      order.external_brigade_phone,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'kutilmoqda'}
                  </span>
                ) : (
                  '—'
                )}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">O&apos;lchov</dt>
              <dd>
                {order.measurement_input_m != null
                  ? `${order.measurement_input_m} m`
                  : '—'}
                {order.measurements_summary ? (
                  <span className="text-[var(--color-muted)]">
                    {' '}
                    → chiqadi {order.measurements_summary}
                    {order.tunika_meter_m
                      ? ` (eni ${order.tunika_meter_m} m)`
                      : ''}
                  </span>
                ) : null}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">Reja sanasi</dt>
              <dd>
                {formatDate(order.scheduled_start_date)} —{' '}
                {formatDate(order.target_completion_date)}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap gap-2">
            <Select
              label="Holatni yangilash"
              value={status || order.status}
              onChange={(e) => setStatus(e.target.value as OrderStatus)}
              className="min-w-[200px]"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {ORDER_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
            <div className="flex items-end">
              <Button loading={statusSaving} onClick={onStatusSave}>
                Saqlash
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {tab === 'payments' ? (
        <div className="space-y-3">
          {paymentsLoading ? (
            <Spinner label="To'lovlar yuklanmoqda..." />
          ) : payments.length === 0 ? (
            <EmptyState title="Hali to'lov qayd etilmagan" />
          ) : (
            <ul className="divide-y divide-[var(--color-border)] overflow-hidden rounded-xl border border-[var(--color-border)]">
              {payments.map((p) => (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[var(--color-ink)]">
                      {formatDateTime(p.created_at)}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--color-muted)]">
                      <Badge tone="info">
                        {paymentMethodLabel(p.payment_method)}
                      </Badge>
                      <Badge>{paymentKindLabel(p.payment_kind)}</Badge>
                      {p.notes ? <span>· {p.notes}</span> : null}
                    </p>
                  </div>
                  <Badge tone="success">{formatMoney(p.amount)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {tab === 'photos' ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <PhotoSection
            title="Oldingi holat (Before)"
            stage="before"
            photos={photos.filter((p) => p.stage === 'before')}
            onUpload={onPhoto}
          />
          <PhotoSection
            title="Keyingi holat (After)"
            stage="after"
            photos={photos.filter((p) => p.stage === 'after')}
            onUpload={onPhoto}
          />
        </div>
      ) : null}
    </div>
  )
}

function PhotoSection({
  title,
  stage,
  photos,
  onUpload,
}: {
  title: string
  stage: 'before' | 'after'
  photos: Awaited<ReturnType<typeof fetchOrderPhotos>>
  onUpload: (stage: 'before' | 'after', file: File) => Promise<void>
}) {
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)

  async function handleFiles(list: FileList | File[] | null) {
    const file = list?.[0]
    if (!file || !file.type.startsWith('image/')) return
    const url = URL.createObjectURL(file)
    setPreview(url)
    setUploading(true)
    try {
      await onUpload(stage, file)
      setPreview(null)
    } catch {
      /* error surfaced by parent */
    } finally {
      URL.revokeObjectURL(url)
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium text-[var(--color-ink)]">{title}</p>

      {photos.length > 0 ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {photos.map((p) => (
            <a
              key={p.id}
              href={p.file_url}
              target="_blank"
              rel="noreferrer"
              className="group relative aspect-square overflow-hidden rounded-xl border border-[var(--color-border)] bg-stone-50"
            >
              <img
                src={p.file_url}
                alt={p.caption ?? title}
                className="size-full object-cover transition group-hover:scale-[1.03]"
              />
            </a>
          ))}
          {preview ? (
            <div className="relative aspect-square overflow-hidden rounded-xl border border-dashed border-[var(--color-accent)] bg-stone-50">
              <img src={preview} alt="" className="size-full object-cover opacity-70" />
              <span className="absolute inset-0 flex items-center justify-center bg-black/25 text-xs font-medium text-white">
                Yuklanmoqda…
              </span>
            </div>
          ) : null}
        </div>
      ) : preview ? (
        <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border border-dashed border-[var(--color-accent)] bg-stone-50">
          <img src={preview} alt="" className="size-full object-cover opacity-70" />
          <span className="absolute inset-0 flex items-center justify-center bg-black/25 text-sm font-medium text-white">
            Yuklanmoqda…
          </span>
        </div>
      ) : null}

      <label
        htmlFor={inputId}
        onDragEnter={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={(e) => {
          e.preventDefault()
          setDragging(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          if (!uploading) void handleFiles(e.dataTransfer.files)
        }}
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-7 text-center transition ${
          uploading
            ? 'pointer-events-none opacity-60'
            : dragging
              ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
              : 'border-[var(--color-border)] bg-gradient-to-b from-white to-[var(--color-primary-soft)] hover:border-[var(--color-accent)]'
        }`}
      >
        <span className="flex size-11 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-[var(--color-border)]">
          <IconUpload size={20} />
        </span>
        <span className="text-sm font-medium text-[var(--color-ink)]">
          {uploading
            ? 'Yuklanmoqda…'
            : photos.length
              ? 'Yana rasm qo‘shish'
              : 'Rasmni bu yerga tashlang'}
        </span>
        <span className="text-xs text-[var(--color-muted)]">
          yoki bosing · JPG, PNG, WEBP · max 10 MB
        </span>
        <input
          id={inputId}
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          disabled={uploading}
          onChange={(e) => void handleFiles(e.target.files)}
        />
      </label>
    </div>
  )
}

export function DebtsTab({ title = 'Qarz daftari' }: { title?: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['debts'],
    queryFn: fetchDebts,
  })
  const [selectedDebt, setSelectedDebt] = useState<DebtRecord | null>(null)
  const [debtTab, setDebtTab] = useState('pay')

  const sorted = useMemo(() => {
    const list = [...(data ?? [])]
    list.sort((a, b) => b.remaining_amount - a.remaining_amount)
    return list
  }, [data])

  useEffect(() => {
    if (!selectedDebt || !data) return
    const fresh = data.find((d) => d.id === selectedDebt.id)
    if (!fresh || fresh.is_paid_off) {
      setSelectedDebt(null)
      return
    }
    if (
      fresh.remaining_amount !== selectedDebt.remaining_amount ||
      fresh.original_amount !== selectedDebt.original_amount
    ) {
      setSelectedDebt(fresh)
    }
  }, [data, selectedDebt])

  function openDebt(debt: DebtRecord, tab: 'pay' | 'history' = 'pay') {
    setDebtTab(tab)
    setSelectedDebt(debt)
  }

  return (
    <div className="space-y-4 pt-4">
      <Card title={title}>
        {isLoading ? (
          <Spinner />
        ) : error ? (
          <p className="text-[var(--color-danger)]">{extractErrorMessage(error)}</p>
        ) : sorted.length === 0 ? (
          <EmptyState title="To'lanmagan qarzlar yo'q" />
        ) : (
          <DataTable>
            <DataTableHead>
              <tr>
                <th className="px-4 py-3">Mijoz</th>
                <th className="px-4 py-3">Telefon</th>
                <th className="px-4 py-3">Buyurtma / manba</th>
                <th className="px-4 py-3">Qolgan qarz</th>
                <th className="px-4 py-3 text-right">Amallar</th>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {sorted.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-3">{d.client_name ?? `ID ${d.client_id}`}</td>
                  <td className="px-4 py-3">{d.client_phone ?? '—'}</td>
                  <td className="px-4 py-3">
                    {d.order_number ? (
                      <button
                        type="button"
                        className="font-medium text-[var(--color-accent)] hover:underline"
                        onClick={() => openDebt(d, 'history')}
                      >
                        #{d.order_number}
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
                        label="To'lov"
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
      </Card>
      <DebtDetailModal
        debt={selectedDebt}
        initialTab={debtTab}
        onClose={() => setSelectedDebt(null)}
      />
    </div>
  )
}

function DebtDetailModal({
  debt,
  initialTab,
  onClose,
}: {
  debt: DebtRecord | null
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

  const orderId = debt?.order_id ?? null
  const clientId = debt?.client_id ?? null
  const { data: payments, isLoading: paymentsLoading } = useQuery({
    queryKey: orderId
      ? ['order', orderId, 'payments']
      : ['client', clientId, 'payments'],
    queryFn: () =>
      orderId != null
        ? fetchOrderPayments(orderId)
        : fetchClientPayments(clientId!),
    enabled: open && (orderId != null || clientId != null),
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
      return recordDebtPayment({
        debt_id: debt!.id,
        amount: paymentAmount,
        payment_method: method,
        allocations: [],
      })
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['debts'] })
      void qc.invalidateQueries({ queryKey: ['orders'] })
      if (orderId) {
        void qc.invalidateQueries({ queryKey: ['order', orderId, 'payments'] })
      }
      if (clientId) {
        void qc.invalidateQueries({ queryKey: ['client', clientId, 'payments'] })
      }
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
          ? `Qarz · ${debt.client_name ?? `Mijoz #${debt.client_id}`}`
          : "Qarz to'lovi"
      }
      size="lg"
      footer={
        tab === 'pay' ? (
          <>
            <Button variant="secondary" onClick={onClose}>
              Yopish
            </Button>
            <Button
              type="submit"
              form="debt-pay"
              loading={mut.isPending}
              disabled={remaining <= 0}
            >
              Tasdiqlash
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Yopish
          </Button>
        )
      }
    >
      {debt ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--color-border)] bg-stone-50 px-3 py-2.5 text-sm">
            <p className="font-medium text-[var(--color-ink)]">
              {debt.client_name}
              {debt.order_number ? ` · #${debt.order_number}` : ''}
            </p>
            <p className="mt-1 text-[var(--color-muted)]">
              {debt.client_phone ?? '—'}
            </p>
            <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[var(--color-muted)]">
              Qolgan qarz:{' '}
              <Badge tone={remaining > 0 ? 'warning' : 'success'}>
                {formatMoney(remaining)}
              </Badge>
              {debt.original_amount != null ? (
                <span className="text-xs">
                  · boshlang‘ich {formatMoney(debt.original_amount)}
                </span>
              ) : null}
            </p>
            {debt.notes ? (
              <p className="mt-1 text-xs text-[var(--color-muted)]">{debt.notes}</p>
            ) : null}
          </div>

          <Tabs tabs={tabs} active={tab} onChange={setTab} />

          {tab === 'pay' ? (
            <form
              id="debt-pay"
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault()
                setFormError('')
                mut.mutate()
              }}
            >
              <MoneyInput
                label="To'lov summasi"
                value={amount}
                onValueChange={setAmount}
                required
              />
              <Select
                label="To'lov usuli (qayerda)"
                value={method}
                onChange={(e) => setMethod(e.target.value)}
              >
                {Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
              <p className="text-xs text-[var(--color-muted)]">
                Standart — to&apos;liq qolgan qarz. Kerak bo&apos;lsa kamroq
                summa kiriting.
              </p>
              {(formError || mut.isError) && (
                <p className="text-sm text-[var(--color-danger)]">
                  {formError || extractErrorMessage(mut.error)}
                </p>
              )}
            </form>
          ) : null}

          {tab === 'history' ? (
            <div className="space-y-3">
              {orderId == null && clientId == null ? (
                <EmptyState title="To'lovlar tarixi mavjud emas" />
              ) : paymentsLoading ? (
                <Spinner label="To'lovlar yuklanmoqda..." />
              ) : (payments?.length ?? 0) === 0 ? (
                <EmptyState title="Hali to'lov qayd etilmagan" />
              ) : (
                <ul className="divide-y divide-[var(--color-border)] overflow-hidden rounded-xl border border-[var(--color-border)]">
                  {payments!.map((p) => (
                    <li
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-2.5 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[var(--color-ink)]">
                          {formatDateTime(p.created_at)}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--color-muted)]">
                          <Badge tone="info">
                            {paymentMethodLabel(p.payment_method)}
                          </Badge>
                          <Badge>{paymentKindLabel(p.payment_kind)}</Badge>
                          {p.notes ? <span>· {p.notes}</span> : null}
                        </p>
                      </div>
                      <Badge tone="success">{formatMoney(p.amount)}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  )
}

function OrderPaymentModal({
  open,
  order,
  onClose,
}: {
  open: boolean
  order: Order
  onClose: () => void
}) {
  const qc = useQueryClient()
  const remaining = Number(order.debt_amount) || 0
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('cash')
  const [formError, setFormError] = useState('')
  const paymentAmount = Number(amount) || 0

  useEffect(() => {
    if (!open) {
      setAmount('')
      setMethod('cash')
      setFormError('')
      return
    }
    setAmount(remaining > 0 ? String(Math.round(remaining)) : '')
    setMethod('cash')
    setFormError('')
  }, [open, remaining, order.id])

  const mut = useMutation({
    mutationFn: () => {
      if (paymentAmount <= 0) {
        throw new Error("Summa 0 dan katta bo'lishi kerak")
      }
      if (remaining <= 0) {
        throw new Error("Bu buyurtmada qarz qolmagan")
      }
      if (paymentAmount > remaining + 0.01) {
        throw new Error(
          `Qolgan qarz: ${formatMoney(remaining)}. Undan ko'p to'lab bo'lmaydi.`,
        )
      }
      return createPayment({
        order_id: order.id,
        client_id: order.client_id,
        amount: paymentAmount,
        payment_method: method,
        payment_kind: 'payment',
        allocations: [],
      })
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['orders'] })
      void qc.invalidateQueries({ queryKey: ['order', order.id] })
      void qc.invalidateQueries({ queryKey: ['order', order.id, 'payments'] })
      void qc.invalidateQueries({ queryKey: ['debts'] })
      onClose()
    },
    onError: (err) => setFormError(extractErrorMessage(err)),
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="To'lov qabul qilish"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button
            type="submit"
            form="order-payment"
            loading={mut.isPending}
            disabled={remaining <= 0}
          >
            Saqlash
          </Button>
        </>
      }
    >
      <form
        id="order-payment"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          setFormError('')
          mut.mutate()
        }}
      >
        <div className="rounded-xl border border-[var(--color-border)] bg-stone-50 px-3 py-2.5 text-sm">
          <p className="font-medium">Buyurtma #{order.order_number}</p>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[var(--color-muted)]">
            Qolgan qarz:{' '}
            <Badge tone={remaining > 0 ? 'warning' : 'success'}>
              {formatMoney(remaining)}
            </Badge>
          </p>
          <p className="mt-1 text-xs text-[var(--color-muted)]">
            Jami {formatMoney(order.total_amount)} · To&apos;langan{' '}
            {formatMoney(order.paid_amount)}
          </p>
        </div>
        <MoneyInput
          label="To'lov summasi"
          value={amount}
          onValueChange={setAmount}
          required
        />
        <Select
          label="To'lov usuli (qayerda)"
          value={method}
          onChange={(e) => setMethod(e.target.value)}
        >
          {Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <p className="text-xs text-[var(--color-muted)]">
          Standart — to&apos;liq qolgan qarz. Kerak bo&apos;lsa kamroq summa
          kiriting.
        </p>
        {(formError || mut.isError) && (
          <p className="text-sm text-[var(--color-danger)]">
            {formError || extractErrorMessage(mut.error)}
          </p>
        )}
      </form>
    </Modal>
  )
}
