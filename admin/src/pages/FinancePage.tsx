import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { IconPay, IconTrash } from '../components/icons'
import {
  createCashflowEntry,
  deleteFinanceTransaction,
  fetchFinanceCashflow,
  fetchFinanceOrdersSummary,
  fetchFinanceStats,
  fetchSplitRules,
  previewSplit,
  type FinanceBalanceSummary,
  type FinanceOrderSummaryRow,
  type FinancePosSaleRow,
  type FinanceStatsPeriod,
} from '../api/finance'
import { extractErrorMessage } from '../api/client'
import { OrderFinanceModal } from '../components/OrderFinanceModal'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { DataTable, DataTableBody, DataTableHead } from '../components/ui/DataTable'
import { EmptyState } from '../components/ui/EmptyState'
import { FilterTh } from '../components/ui/FilterTh'
import { IconButton } from '../components/ui/IconButton'
import { Input } from '../components/ui/Input'
import { MoneyInput } from '../components/ui/MoneyInput'
import { PageHeader } from '../components/ui/PageHeader'
import { Select } from '../components/ui/Select'
import { SortTh } from '../components/ui/SortTh'
import { Spinner } from '../components/ui/Spinner'
import { Tabs } from '../components/ui/Tabs'
import { useClientTable } from '../hooks/useClientTable'
import {
  formatDateTime,
  formatMoney,
  parseGroupedNumber,
} from '../utils/format'
import { ORDER_STATUS_LABELS } from '../utils/roles'
import type { OrderStatus } from '../types'

const PERIODS: Array<{ value: FinanceStatsPeriod; label: string }> = [
  { value: 'today', label: 'Bugun' },
  { value: 'week', label: '7 kun' },
  { value: 'month', label: '30 kun' },
  { value: 'all', label: 'Hammasi' },
]

const IN_CATEGORIES = [
  { value: 'sarmoya', label: "Qo'shimcha sarmoya / kassa" },
  { value: 'qaytarish', label: 'Qaytarilgan pul' },
  { value: 'boshqa', label: 'Boshqa kirim' },
]

const OUT_CATEGORIES = [
  { value: 'ijara', label: 'Ijara / kommunal' },
  { value: 'maosh', label: 'Oylik maosh' },
  { value: 'transport', label: 'Transport / yoqilgʻi' },
  { value: 'uskuna', label: 'Uskuna / taʼmirlash' },
  { value: 'reklama', label: 'Reklama / marketing' },
  { value: 'boshqa', label: 'Boshqa rosxod' },
]

const ALL_CATEGORY_LABELS: Record<string, string> = {
  brigada: 'Brigada / usta haqi',
  material: 'Tashqi material',
  transport: 'Transport / yetkazish',
  ovqat: 'Ovqat / kunlik',
  sarmoya: "Qo'shimcha sarmoya / kassa",
  qaytarish: 'Qaytarilgan pul',
  ijara: 'Ijara / kommunal',
  maosh: 'Oylik maosh',
  uskuna: 'Uskuna / taʼmirlash',
  reklama: 'Reklama / marketing',
  boshqa: 'Boshqa',
}

const PAYMENT_TYPE_LABELS: Record<string, string> = {
  cash: 'Naqd',
  transfer: "O'tkazma",
  nasiya: 'Nasiya',
}

function BalanceBanner({ balance }: { balance: FinanceBalanceSummary }) {
  return (
    <Card>
      <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
            Joriy balans
          </p>
          <p
            className={`font-display mt-1 whitespace-nowrap text-2xl font-bold tabular-nums sm:text-3xl ${
              balance.current_balance >= 0
                ? 'text-emerald-700'
                : 'text-[var(--color-danger)]'
            }`}
          >
            {formatMoney(balance.current_balance)}
          </p>
          <p className="mt-1.5 text-xs text-[var(--color-muted)]">
            Buyurtma to&apos;lovlari + Tashqi sotuv + Qo&apos;shimcha kirim − Chiqimlar
          </p>
        </div>

        <div className="grid w-full grid-cols-1 gap-2.5 min-[420px]:grid-cols-2 lg:w-auto lg:shrink-0 lg:grid-cols-4">
          <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-emerald-900/75">
              Buyurtmadan qoldiq
            </p>
            <p className="mt-1 whitespace-nowrap text-sm font-bold tabular-nums text-emerald-800">
              +{formatMoney(balance.orders_surplus)}
            </p>
          </div>
          <div className="rounded-xl border border-sky-200/70 bg-sky-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-sky-900/75">Tashqi sotuv</p>
            <p className="mt-1 whitespace-nowrap text-sm font-bold tabular-nums text-sky-800">
              +{formatMoney(balance.pos_paid_total)}
            </p>
          </div>
          <div className="rounded-xl border border-indigo-200/70 bg-indigo-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-indigo-900/75">
              Qo&apos;shimcha kirim
            </p>
            <p className="mt-1 whitespace-nowrap text-sm font-bold tabular-nums text-indigo-800">
              +{formatMoney(balance.manual_in_total)}
            </p>
          </div>
          <div className="rounded-xl border border-rose-200/70 bg-rose-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-rose-900/75">
              Balansdan chiqim
            </p>
            <p className="mt-1 whitespace-nowrap text-sm font-bold tabular-nums text-rose-800">
              -{formatMoney(balance.manual_out_total)}
            </p>
          </div>
        </div>
      </div>
    </Card>
  )
}

export function FinanceStatsPage() {
  const [period, setPeriod] = useState<FinanceStatsPeriod>('all')

  const { data, isLoading, error } = useQuery({
    queryKey: ['finance', 'stats', period],
    queryFn: () => fetchFinanceStats(period),
  })

  const surplus = data?.orders_surplus ?? 0
  const { data: surplusSplits } = useQuery({
    queryKey: ['finance', 'surplus-split', surplus],
    queryFn: () => previewSplit(Math.max(0, surplus)),
    enabled: data != null && surplus > 0,
  })
  const { data: splitRules } = useQuery({
    queryKey: ['finance', 'split-rules'],
    queryFn: fetchSplitRules,
  })
  const surplusRows = useMemo(() => {
    if (surplusSplits && surplusSplits.length > 0) return surplusSplits
    const active = (splitRules ?? []).filter((r) => r.is_active)
    if (active.length === 0 || surplus <= 0) return []
    let allocated = 0
    return active.map((r, i) => {
      let amount: number
      if (i === active.length - 1) {
        amount = Math.round(surplus - allocated)
      } else {
        amount = Math.round((surplus * r.percent) / 100)
        allocated += amount
      }
      return {
        category_key: r.category_key,
        label: r.label,
        percent: r.percent,
        amount,
      }
    })
  }, [surplusSplits, splitRules, surplus])

  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <PageHeader
        title="Moliyaviy statistika"
        subtitle="Balans, buyurtma foydasi, sotuv tushumi va harajatlar ko'rsatkichlari."
        actions={
          <div className="flex items-center gap-1 rounded-xl border border-[var(--color-border)] bg-white p-1 shadow-[0_1px_2px_rgba(1,43,96,0.04)]">
            {PERIODS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => setPeriod(p.value)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
                  period === p.value
                    ? 'bg-[var(--color-accent)] text-white shadow-xs'
                    : 'text-[var(--color-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        }
      />

      {isLoading ? (
        <Spinner label="Statistika yuklanmoqda..." />
      ) : error || !data ? (
        <Card className="border-rose-200 bg-rose-50/50">
          <p className="text-sm font-medium text-[var(--color-danger)]">
            {error ? extractErrorMessage(error) : "Ma'lumot topilmadi"}
          </p>
        </Card>
      ) : (
        <>
          <BalanceBanner balance={data.balance} />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <p className="text-xs font-medium text-[var(--color-muted)]">
                Buyurtmalardan tushum ({data.orders_count} ta)
              </p>
              <p className="font-display mt-1.5 whitespace-nowrap text-xl font-bold tabular-nums text-[var(--color-primary)]">
                {formatMoney(data.orders_paid_amount)}
              </p>
              <p className="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-[var(--color-muted)]">
                <span className="whitespace-nowrap">
                  Umumiy: {formatMoney(data.orders_total_amount)}
                </span>
                <span className="whitespace-nowrap">
                  Qarz: {formatMoney(data.orders_debt_amount)}
                </span>
              </p>
            </Card>

            <Card>
              <p className="text-xs font-medium text-[var(--color-muted)]">
                Buyurtma harajatlari
              </p>
              <p className="font-display mt-1.5 whitespace-nowrap text-xl font-bold tabular-nums text-rose-700">
                {formatMoney(
                  data.orders_warehouse_cost + data.orders_manual_expenses,
                )}
              </p>
              <p className="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-[var(--color-muted)]">
                <span className="whitespace-nowrap">
                  Ombor: {formatMoney(data.orders_warehouse_cost)}
                </span>
                <span className="whitespace-nowrap">
                  Boshqa: {formatMoney(data.orders_manual_expenses)}
                </span>
              </p>
            </Card>

            <Card>
              <p className="text-xs font-medium text-[var(--color-muted)]">
                Buyurtmalardan oshib qolgan
              </p>
              <p
                className={`font-display mt-1.5 whitespace-nowrap text-xl font-bold tabular-nums ${
                  data.orders_surplus >= 0
                    ? 'text-emerald-700'
                    : 'text-[var(--color-danger)]'
                }`}
              >
                {formatMoney(data.orders_surplus)}
              </p>
              <p className="mt-1.5 text-xs text-[var(--color-muted)]">
                Tushum − barcha buyurtma harajatlari
              </p>
            </Card>

            <Card>
              <p className="text-xs font-medium text-[var(--color-muted)]">
                Sotuv (POS) tushumi ({data.pos_sales_count} ta)
              </p>
              <p className="font-display mt-1.5 whitespace-nowrap text-xl font-bold tabular-nums text-sky-700">
                {formatMoney(data.pos_paid_amount)}
              </p>
              <p className="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-[var(--color-muted)]">
                <span className="whitespace-nowrap">
                  Jami: {formatMoney(data.pos_total_amount)}
                </span>
                <span className="whitespace-nowrap">
                  Nasiya: {formatMoney(data.pos_debt_amount)}
                </span>
              </p>
            </Card>
          </div>

          <Card
            title="Ortiqcha summa taqsimoti"
            action={
              <Link
                to="/finance/settings"
                className="text-xs font-medium text-[var(--color-accent)] hover:underline"
              >
                Foizlarni sozlash
              </Link>
            }
          >
            {surplus <= 0 ? (
              <EmptyState title="Hozircha taqsimlanadigan ortiqcha summa yo‘q" />
            ) : surplusRows.length === 0 ? (
              <EmptyState
                title="Foiz qoidalari yo‘q"
                description="Moliya → Sozlamalar bo‘limida foizlarni belgilang."
              />
            ) : (
              <div className="space-y-2.5">
                <p className="text-sm text-[var(--color-muted)]">
                  Buyurtmalardan oshib qolgan{' '}
                  <span className="font-semibold text-emerald-700">
                    {formatMoney(surplus)}
                  </span>{' '}
                  so‘m — sozlangan foizlar bo‘yicha:
                </p>
                {surplusRows.map((row) => (
                  <div
                    key={row.category_key ?? row.label}
                    className="flex items-center justify-between rounded-xl border border-[var(--color-border)] px-3.5 py-2.5 text-sm"
                  >
                    <div>
                      <p className="font-medium text-[var(--color-ink)]">
                        {row.label}
                      </p>
                      <p className="text-xs text-[var(--color-muted)]">
                        {row.percent}%
                      </p>
                    </div>
                    <span className="font-semibold text-[var(--color-accent)]">
                      {formatMoney(row.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card title="Kirim / Chiqim (tanlangan davr)">
              <div className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between rounded-xl border border-[var(--color-border)]/70 bg-[var(--color-surface-muted)] px-3.5 py-2.5">
                  <span className="text-[var(--color-muted)]">
                    Qo&apos;shimcha balans kirimlari
                  </span>
                  <span className="whitespace-nowrap font-semibold tabular-nums text-emerald-700">
                    +{formatMoney(data.manual_in_amount)}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-[var(--color-border)]/70 bg-[var(--color-surface-muted)] px-3.5 py-2.5">
                  <span className="text-[var(--color-muted)]">
                    Balansdan chiqimlar (rosxod)
                  </span>
                  <span className="whitespace-nowrap font-semibold tabular-nums text-rose-700">
                    -{formatMoney(data.manual_out_amount)}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-[var(--color-border)]/70 bg-[var(--color-surface-muted)] px-3.5 py-2.5">
                  <span className="text-[var(--color-muted)]">
                    Buyurtma qo&apos;shimcha harajatlari
                  </span>
                  <span className="whitespace-nowrap font-semibold tabular-nums text-rose-700">
                    -{formatMoney(data.orders_manual_expenses)}
                  </span>
                </div>
              </div>
            </Card>

            <Card title="Harajatlar kategoriya bo'yicha">
              {data.expenses_by_category.length === 0 ? (
                <EmptyState title="Tanlangan davrda harajat yo'q" />
              ) : (
                <div className="space-y-2.5">
                  {data.expenses_by_category.map((row) => (
                    <div
                      key={`${row.transaction_type}-${row.category_key}`}
                      className="flex items-center justify-between rounded-xl border border-[var(--color-border)] px-3.5 py-2.5 text-sm"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-[var(--color-ink)]">
                          {ALL_CATEGORY_LABELS[row.category_key] ??
                            row.category_key}
                        </span>
                        <Badge
                          tone={
                            row.transaction_type === 'order_expense'
                              ? 'info'
                              : 'warning'
                          }
                        >
                          {row.transaction_type === 'order_expense'
                            ? 'Buyurtma'
                            : 'Balans'}
                        </Badge>
                        <span className="text-xs text-[var(--color-muted)]">
                          ({row.count} ta)
                        </span>
                      </div>
                      <span className="font-semibold text-rose-700">
                        {formatMoney(row.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  )
}

export function FinanceOrdersSalesPage() {
  const [tab, setTab] = useState<'orders' | 'pos'>('orders')
  const [financeOrder, setFinanceOrder] = useState<{
    id: number
    order_number: string
  } | null>(null)

  const { data, isLoading, error } = useQuery({
    queryKey: ['finance', 'orders-summary'],
    queryFn: fetchFinanceOrdersSummary,
  })

  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <PageHeader
        title="Buyurtmalar va sotuv"
        subtitle="Buyurtmalar summalari, ulardan oshib qolayotgan qoldiqlar hamda sotuv (POS) jarayonlari."
      />

      {isLoading ? (
        <Spinner label="Yuklanmoqda..." />
      ) : error || !data ? (
        <p className="text-sm text-[var(--color-danger)]">
          {error ? extractErrorMessage(error) : "Ma'lumot topilmadi"}
        </p>
      ) : (
        <>
          <Tabs
            active={tab}
            onChange={(v) => setTab(v as 'orders' | 'pos')}
            tabs={[
              {
                id: 'orders',
                label: `Buyurtmalar (${data.orders_totals.count})`,
              },
              {
                id: 'pos',
                label: `Sotuv (POS) (${data.pos_totals.count})`,
              },
            ]}
          />

          {tab === 'orders' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-5">
                <Card>
                  <p className="text-xs text-[var(--color-muted)]">Jami summa</p>
                  <p className="mt-1 text-lg font-bold">
                    {formatMoney(data.orders_totals.total_amount)}
                  </p>
                </Card>
                <Card>
                  <p className="text-xs text-[var(--color-muted)]">
                    Mijozdan tushgan
                  </p>
                  <p className="mt-1 text-lg font-bold text-emerald-700">
                    {formatMoney(data.orders_totals.paid_amount)}
                  </p>
                </Card>
                <Card>
                  <p className="text-xs text-[var(--color-muted)]">Ombor harajati</p>
                  <p className="mt-1 text-lg font-bold text-rose-700">
                    {formatMoney(data.orders_totals.warehouse_cost)}
                  </p>
                </Card>
                <Card>
                  <p className="text-xs text-[var(--color-muted)]">
                    Qo&apos;shimcha harajat
                  </p>
                  <p className="mt-1 text-lg font-bold text-rose-700">
                    {formatMoney(data.orders_totals.manual_expenses)}
                  </p>
                </Card>
                <Card>
                  <p className="text-xs text-[var(--color-muted)]">
                    Jami oshib qolgan
                  </p>
                  <p
                    className={`mt-1 text-lg font-bold ${
                      data.orders_totals.net_surplus >= 0
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {formatMoney(data.orders_totals.net_surplus)}
                  </p>
                </Card>
              </div>

              <Card title="Buyurtmalar bo'yicha jamlanma" flushTable>
                <FinanceOrdersSummaryTable
                  orders={data.orders}
                  onFinance={(o) =>
                    setFinanceOrder({
                      id: o.id,
                      order_number: o.order_number,
                    })
                  }
                />
              </Card>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Card>
                  <p className="text-xs text-[var(--color-muted)]">
                    Jami sotuv ({data.pos_totals.count} ta chek)
                  </p>
                  <p className="mt-1 text-lg font-bold">
                    {formatMoney(data.pos_totals.total_amount)}
                  </p>
                </Card>
                <Card>
                  <p className="text-xs text-[var(--color-muted)]">
                    To&apos;langan (balansga)
                  </p>
                  <p className="mt-1 text-lg font-bold text-emerald-700">
                    {formatMoney(data.pos_totals.paid_amount)}
                  </p>
                </Card>
                <Card>
                  <p className="text-xs text-[var(--color-muted)]">
                    Nasiya qoldiq
                  </p>
                  <p className="mt-1 text-lg font-bold text-amber-700">
                    {formatMoney(data.pos_totals.debt_amount)}
                  </p>
                </Card>
              </div>

              <Card title="Sotuv (POS) jarayonlari" flushTable>
                <FinancePosSalesTable sales={data.pos_sales} />
              </Card>
            </div>
          )}
        </>
      )}

      <OrderFinanceModal
        orderId={financeOrder?.id ?? null}
        orderNumber={financeOrder?.order_number}
        onClose={() => setFinanceOrder(null)}
      />
    </div>
  )
}

function FinanceOrdersSummaryTable({
  orders,
  onFinance,
}: {
  orders: FinanceOrderSummaryRow[]
  onFinance: (o: FinanceOrderSummaryRow) => void
}) {
  const table = useClientTable({
    rows: orders,
    filterFns: {
      number: (o, v) =>
        o.order_number.toLowerCase().includes(v.toLowerCase()),
      client: (o, v) =>
        (o.client_name || '').toLowerCase().includes(v.toLowerCase()) ||
        (o.client_phone || '').toLowerCase().includes(v.toLowerCase()),
      status: (o, v) =>
        (ORDER_STATUS_LABELS[o.status as OrderStatus] ?? o.status)
          .toLowerCase()
          .includes(v.toLowerCase()),
    },
    sortFns: {
      number: (a, b) => a.order_number.localeCompare(b.order_number),
      client: (a, b) =>
        (a.client_name || '').localeCompare(b.client_name || ''),
      total: (a, b) => a.total_amount - b.total_amount,
      paid: (a, b) => a.paid_amount - b.paid_amount,
      surplus: (a, b) => a.net_surplus - b.net_surplus,
    },
  })

  if (orders.length === 0) return <EmptyState title="Buyurtmalar yo'q" />
  if (table.rows.length === 0) {
    return <EmptyState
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
  }

  return (
    <DataTable className="min-w-[960px]">
      <DataTableHead>
        <tr>
          <FilterTh
            label="Raqam"
            active={!!table.filters.number}
            open={table.openFilter === 'number'}
            onToggle={() => table.toggleFilter('number')}
          >
            <Input
              value={table.filters.number ?? ''}
              onChange={(e) => table.setFilter('number', e.target.value)}
              placeholder="#raqam..."
            />
            <div className="mt-1">
              <SortTh
                label="Saralash"
                sortKey="number"
                activeKey={table.sortKey}
                dir={table.sortDir}
                onSort={table.onSort}
                inline
              />
            </div>
          </FilterTh>
          <FilterTh
            label="Mijoz"
            active={!!table.filters.client}
            open={table.openFilter === 'client'}
            onToggle={() => table.toggleFilter('client')}
          >
            <Input
              value={table.filters.client ?? ''}
              onChange={(e) => table.setFilter('client', e.target.value)}
              placeholder="Mijoz..."
            />
          </FilterTh>
          <th className="px-4 py-3">Holat</th>
          <SortTh
            label="Jami"
            sortKey="total"
            activeKey={table.sortKey}
            dir={table.sortDir}
            onSort={table.onSort}
          />
          <SortTh
            label="Tushgan"
            sortKey="paid"
            activeKey={table.sortKey}
            dir={table.sortDir}
            onSort={table.onSort}
          />
          <th className="px-4 py-3">Ombor</th>
          <th className="px-4 py-3">Harajat</th>
          <SortTh
            label="Oshib qolgan"
            sortKey="surplus"
            activeKey={table.sortKey}
            dir={table.sortDir}
            onSort={table.onSort}
          />
          <th className="px-4 py-3 text-right">Moliya</th>
        </tr>
      </DataTableHead>
      <DataTableBody>
        {table.rows.map((o) => (
          <tr key={o.id}>
            <td className="px-4 py-3 font-medium">{o.order_number}</td>
            <td className="px-4 py-3">
              <p className="font-medium">{o.client_name || '—'}</p>
              {o.client_phone ? (
                <p className="text-xs text-[var(--color-muted)]">
                  {o.client_phone}
                </p>
              ) : null}
            </td>
            <td className="px-4 py-3">
              <Badge tone="info">
                {ORDER_STATUS_LABELS[o.status as OrderStatus] ?? o.status}
              </Badge>
            </td>
            <td className="px-4 py-3">{formatMoney(o.total_amount)}</td>
            <td className="px-4 py-3 font-medium text-emerald-700">
              {formatMoney(o.paid_amount)}
            </td>
            <td className="px-4 py-3 text-sm">
              {o.warehouse_cost > 0 ? (
                formatMoney(o.warehouse_cost)
              ) : (
                <span className="text-xs text-[var(--color-muted)]">
                  Olinmagan
                </span>
              )}
            </td>
            <td className="px-4 py-3 text-sm">
              {formatMoney(o.manual_expenses)}
            </td>
            <td className="px-4 py-3">
              <Badge tone={o.net_surplus >= 0 ? 'success' : 'danger'}>
                {formatMoney(o.net_surplus)}
              </Badge>
            </td>
            <td className="px-4 py-3 text-right">
              <IconButton
                label="Buyurtma moliyasi"
                onClick={() => onFinance(o)}
              >
                <IconPay size={16} />
              </IconButton>
            </td>
          </tr>
        ))}
      </DataTableBody>
    </DataTable>
  )
}

function FinancePosSalesTable({ sales }: { sales: FinancePosSaleRow[] }) {
  const table = useClientTable({
    rows: sales,
    filterFns: {
      receipt: (s, v) =>
        s.receipt_number.toLowerCase().includes(v.toLowerCase()),
      client: (s, v) =>
        (s.client_name || '').toLowerCase().includes(v.toLowerCase()),
    },
    sortFns: {
      receipt: (a, b) => a.receipt_number.localeCompare(b.receipt_number),
      date: (a, b) => a.created_at.localeCompare(b.created_at),
      total: (a, b) => a.total_amount - b.total_amount,
      paid: (a, b) => a.paid_amount - b.paid_amount,
      debt: (a, b) => a.debt_amount - b.debt_amount,
    },
    defaultSortKey: 'date',
    defaultSortDir: 'desc',
  })

  if (sales.length === 0) return <EmptyState title="Sotuvlar hali yo'q" />
  if (table.rows.length === 0) {
    return <EmptyState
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
  }

  return (
    <DataTable className="min-w-[820px]">
      <DataTableHead>
        <tr>
          <FilterTh
            label="Chek"
            active={!!table.filters.receipt}
            open={table.openFilter === 'receipt'}
            onToggle={() => table.toggleFilter('receipt')}
          >
            <Input
              value={table.filters.receipt ?? ''}
              onChange={(e) => table.setFilter('receipt', e.target.value)}
              placeholder="Chek..."
            />
          </FilterTh>
          <SortTh
            label="Sana"
            sortKey="date"
            activeKey={table.sortKey}
            dir={table.sortDir}
            onSort={table.onSort}
          />
          <FilterTh
            label="Mijoz"
            active={!!table.filters.client}
            open={table.openFilter === 'client'}
            onToggle={() => table.toggleFilter('client')}
          >
            <Input
              value={table.filters.client ?? ''}
              onChange={(e) => table.setFilter('client', e.target.value)}
              placeholder="Mijoz..."
            />
          </FilterTh>
          <th className="px-4 py-3">Mahsulotlar</th>
          <th className="px-4 py-3">To&apos;lov</th>
          <SortTh
            label="Jami"
            sortKey="total"
            activeKey={table.sortKey}
            dir={table.sortDir}
            onSort={table.onSort}
          />
          <SortTh
            label="To'landi"
            sortKey="paid"
            activeKey={table.sortKey}
            dir={table.sortDir}
            onSort={table.onSort}
          />
          <SortTh
            label="Qarz"
            sortKey="debt"
            activeKey={table.sortKey}
            dir={table.sortDir}
            onSort={table.onSort}
          />
        </tr>
      </DataTableHead>
      <DataTableBody>
        {table.rows.map((s) => (
          <tr key={s.receipt_number}>
            <td className="px-4 py-3 font-medium">{s.receipt_number}</td>
            <td className="px-4 py-3 text-xs text-[var(--color-muted)]">
              {formatDateTime(s.created_at)}
            </td>
            <td className="px-4 py-3">{s.client_name || '—'}</td>
            <td className="px-4 py-3 text-xs text-[var(--color-muted)] break-words">
              {s.items_summary.join(', ')} ({s.items_count})
            </td>
            <td className="px-4 py-3">
              <Badge
                tone={s.payment_type === 'nasiya' ? 'warning' : 'info'}
              >
                {PAYMENT_TYPE_LABELS[s.payment_type ?? ''] ??
                  s.payment_type ??
                  '—'}
              </Badge>
            </td>
            <td className="px-4 py-3">{formatMoney(s.total_amount)}</td>
            <td className="px-4 py-3 font-medium text-emerald-700">
              {formatMoney(s.paid_amount)}
            </td>
            <td className="px-4 py-3">
              <Badge tone={s.debt_amount > 0 ? 'warning' : 'success'}>
                {formatMoney(s.debt_amount)}
              </Badge>
            </td>
          </tr>
        ))}
      </DataTableBody>
    </DataTable>
  )
}

export function FinanceCashflowPage() {
  const qc = useQueryClient()
  const [tab, setTab] = useState<'in' | 'out'>('in')

  const [inAmount, setInAmount] = useState('')
  const [inCategory, setInCategory] = useState('sarmoya')
  const [inDesc, setInDesc] = useState('')
  const [inErr, setInErr] = useState('')

  const [outAmount, setOutAmount] = useState('')
  const [outCategory, setOutCategory] = useState('ijara')
  const [outDesc, setOutDesc] = useState('')
  const [outErr, setOutErr] = useState('')

  const { data, isLoading, error } = useQuery({
    queryKey: ['finance', 'cashflow'],
    queryFn: fetchFinanceCashflow,
  })

  const addMutation = useMutation({
    mutationFn: (entryType: 'in' | 'out') => {
      const raw = entryType === 'in' ? inAmount : outAmount
      const amount = parseGroupedNumber(raw)
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error("Summani to'g'ri kiriting")
      }
      return createCashflowEntry({
        entry_type: entryType,
        amount,
        category_key: entryType === 'in' ? inCategory : outCategory,
        description: (entryType === 'in' ? inDesc : outDesc).trim() || undefined,
      })
    },
    onSuccess: (_res, entryType) => {
      if (entryType === 'in') {
        setInAmount('')
        setInDesc('')
        setInErr('')
      } else {
        setOutAmount('')
        setOutDesc('')
        setOutErr('')
      }
      qc.invalidateQueries({ queryKey: ['finance'] })
    },
    onError: (e, entryType) => {
      if (entryType === 'in') setInErr(extractErrorMessage(e))
      else setOutErr(extractErrorMessage(e))
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteFinanceTransaction(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['finance'] }),
  })

  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <PageHeader
        title="Kirim / Chiqim"
        subtitle="Balansga qo'shimcha kirim qo'shish va balansdan rosxodlarni kiritib borish."
      />

      {isLoading ? (
        <Spinner label="Balans yuklanmoqda..." />
      ) : error || !data ? (
        <p className="text-sm text-[var(--color-danger)]">
          {error ? extractErrorMessage(error) : "Ma'lumot topilmadi"}
        </p>
      ) : (
        <>
          <BalanceBanner balance={data.balance} />

          <Tabs
            active={tab}
            onChange={(v) => setTab(v as 'in' | 'out')}
            tabs={[
              {
                id: 'in',
                label: `Kirim (${data.in_entries.length})`,
              },
              {
                id: 'out',
                label: `Chiqim / Rosxod (${data.out_entries.length})`,
              },
            ]}
          />

          {tab === 'in' ? (
            <div className="space-y-4">
              <Card title="Balansga qo'shimcha kirim qo'shish">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <Select
                    label="Manba"
                    value={inCategory}
                    onChange={(e) => setInCategory(e.target.value)}
                  >
                    {IN_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                  <MoneyInput
                    label="Summa (so'm)"
                    value={inAmount}
                    onValueChange={setInAmount}
                    placeholder="1 000 000"
                  />
                  <Input
                    label="Izoh"
                    value={inDesc}
                    onChange={(e) => setInDesc(e.target.value)}
                    placeholder="Ixtiyoriy izoh"
                  />
                  <div className="flex items-end">
                    <Button
                      className="w-full"
                      loading={addMutation.isPending}
                      onClick={() => addMutation.mutate('in')}
                    >
                      Balansga qo&apos;shish
                    </Button>
                  </div>
                </div>
                {inErr ? (
                  <p className="mt-2 text-xs text-[var(--color-danger)]">
                    {inErr}
                  </p>
                ) : null}
              </Card>

              <Card title="Qo'shimcha kirimlar tarixi">
                {data.in_entries.length === 0 ? (
                  <EmptyState title="Hali qo'shimcha kirim kiritilmagan" />
                ) : (
                  <DataTable>
                    <DataTableHead>
                      <tr>
                        <th className="px-4 py-3">Sana</th>
                        <th className="px-4 py-3">Manba</th>
                        <th className="px-4 py-3">Summa</th>
                        <th className="px-4 py-3">Izoh</th>
                        <th className="px-4 py-3 text-right">Amal</th>
                      </tr>
                    </DataTableHead>
                    <DataTableBody>
                      {data.in_entries.map((entry) => (
                        <tr key={entry.id}>
                          <td className="px-4 py-3 text-xs text-[var(--color-muted)]">
                            {formatDateTime(entry.created_at)}
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone="success">
                              {ALL_CATEGORY_LABELS[entry.category_key ?? ''] ??
                                entry.category_key ??
                                'Boshqa'}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 font-semibold text-emerald-700">
                            +{formatMoney(entry.amount)}
                          </td>
                          <td className="px-4 py-3 text-sm text-[var(--color-muted)]">
                            {entry.description || '—'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <IconButton
                              label="O'chirish"
                              tone="danger"
                              onClick={() => deleteMutation.mutate(entry.id)}
                            >
                              <IconTrash size={15} />
                            </IconButton>
                          </td>
                        </tr>
                      ))}
                    </DataTableBody>
                  </DataTable>
                )}
              </Card>
            </div>
          ) : (
            <div className="space-y-4">
              <Card title="Balansdan chiqim (rosxod) kiritish">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <Select
                    label="Qayerga rosxod"
                    value={outCategory}
                    onChange={(e) => setOutCategory(e.target.value)}
                  >
                    {OUT_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                  <MoneyInput
                    label="Summa (so'm)"
                    value={outAmount}
                    onValueChange={setOutAmount}
                    placeholder="500 000"
                  />
                  <Input
                    label="Izoh"
                    value={outDesc}
                    onChange={(e) => setOutDesc(e.target.value)}
                    placeholder="Masalan: elektr to'lovi"
                  />
                  <div className="flex items-end">
                    <Button
                      className="w-full"
                      loading={addMutation.isPending}
                      onClick={() => addMutation.mutate('out')}
                    >
                      Chiqim kiritish
                    </Button>
                  </div>
                </div>
                {outErr ? (
                  <p className="mt-2 text-xs text-[var(--color-danger)]">
                    {outErr}
                  </p>
                ) : null}
              </Card>

              <Card title="Balansdan chiqimlar tarixi">
                {data.out_entries.length === 0 ? (
                  <EmptyState title="Hali chiqim kiritilmagan" />
                ) : (
                  <DataTable>
                    <DataTableHead>
                      <tr>
                        <th className="px-4 py-3">Sana</th>
                        <th className="px-4 py-3">Kategoriya</th>
                        <th className="px-4 py-3">Summa</th>
                        <th className="px-4 py-3">Izoh</th>
                        <th className="px-4 py-3 text-right">Amal</th>
                      </tr>
                    </DataTableHead>
                    <DataTableBody>
                      {data.out_entries.map((entry) => (
                        <tr key={entry.id}>
                          <td className="px-4 py-3 text-xs text-[var(--color-muted)]">
                            {formatDateTime(entry.created_at)}
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone="warning">
                              {ALL_CATEGORY_LABELS[entry.category_key ?? ''] ??
                                entry.category_key ??
                                'Boshqa'}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 font-semibold text-rose-700">
                            -{formatMoney(entry.amount)}
                          </td>
                          <td className="px-4 py-3 text-sm text-[var(--color-muted)]">
                            {entry.description || '—'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <IconButton
                              label="O'chirish"
                              tone="danger"
                              onClick={() => deleteMutation.mutate(entry.id)}
                            >
                              <IconTrash size={15} />
                            </IconButton>
                          </td>
                        </tr>
                      ))}
                    </DataTableBody>
                  </DataTable>
                )}
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  )
}

export function FinancePage() {
  return <FinanceStatsPage />
}
