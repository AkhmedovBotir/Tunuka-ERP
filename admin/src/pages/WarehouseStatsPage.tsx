import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import {
  fetchWarehouseStats,
  type WarehouseStats,
  type WarehouseStatsBalance,
  type WarehouseStatsPeriod,
} from '../api/warehouse'
import { extractErrorMessage } from '../api/client'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { FilterTh } from '../components/ui/FilterTh'
import { Input } from '../components/ui/Input'
import { PageHeader } from '../components/ui/PageHeader'
import { SortTh } from '../components/ui/SortTh'
import { Spinner } from '../components/ui/Spinner'
import { DataTable, DataTableBody, DataTableHead } from '../components/ui/DataTable'
import { useClientTable } from '../hooks/useClientTable'
import { formatMoney, formatQty } from '../utils/format'

type StatsPreset = WarehouseStatsPeriod | 'custom'

const PERIODS: { id: WarehouseStatsPeriod; label: string }[] = [
  { id: 'today', label: 'Bugun' },
  { id: 'week', label: '7 kun' },
  { id: 'month', label: 'Oy' },
  { id: 'all', label: 'Hammasi' },
]

function todayIso(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function WarehouseStatsPage() {
  const [preset, setPreset] = useState<StatsPreset>('today')
  const [fromDate, setFromDate] = useState(todayIso)
  const [toDate, setToDate] = useState(todayIso)

  const { data, isLoading, error, isFetching } = useQuery({
    queryKey: ['warehouse', 'stats', preset, fromDate, toDate],
    queryFn: () =>
      preset === 'custom'
        ? fetchWarehouseStats({
            date_from: fromDate || undefined,
            date_to: toDate || undefined,
          })
        : fetchWarehouseStats({ period: preset }),
    staleTime: 0,
    refetchOnMount: 'always',
  })

  function applyPreset(id: WarehouseStatsPeriod) {
    setPreset(id)
    const today = todayIso()
    if (id === 'today') {
      setFromDate(today)
      setToDate(today)
    } else if (id === 'week') {
      const d = new Date()
      d.setDate(d.getDate() - 6)
      setFromDate(todayIsoFrom(d))
      setToDate(today)
    } else if (id === 'month') {
      const d = new Date()
      setFromDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`)
      setToDate(today)
    } else {
      setFromDate('')
      setToDate('')
    }
  }

  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <PageHeader
        title="Ombor statistikasi"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1 rounded-xl border border-[var(--color-border)] bg-white p-1">
              {PERIODS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition sm:text-sm ${
                    preset === p.id
                      ? 'bg-[var(--color-accent)] text-white'
                      : 'text-[var(--color-muted)] hover:bg-stone-50 hover:text-[var(--color-ink)]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <input
              type="date"
              aria-label="Boshlanish sanasi"
              value={fromDate}
              onChange={(e) => {
                setPreset('custom')
                setFromDate(e.target.value)
              }}
              className="h-10 rounded-xl border border-[var(--color-border)] bg-white px-3 text-sm text-[var(--color-ink)] shadow-[0_1px_2px_rgba(1,43,96,0.03)] outline-none transition hover:border-[var(--color-border-strong)] focus:border-[var(--color-accent)] focus:ring-3 focus:ring-[var(--color-accent-soft)]"
            />
            <span className="text-sm text-[var(--color-muted)]">—</span>
            <input
              type="date"
              aria-label="Tugash sanasi"
              value={toDate}
              onChange={(e) => {
                setPreset('custom')
                setToDate(e.target.value)
              }}
              className="h-10 rounded-xl border border-[var(--color-border)] bg-white px-3 text-sm text-[var(--color-ink)] shadow-[0_1px_2px_rgba(1,43,96,0.03)] outline-none transition hover:border-[var(--color-border-strong)] focus:border-[var(--color-accent)] focus:ring-3 focus:ring-[var(--color-accent-soft)]"
            />
          </div>
        }
      />

      {isLoading ? (
        <Spinner label="Statistika yuklanmoqda..." />
      ) : error ? (
        <Card>
          <p className="text-sm text-[var(--color-danger)]">
            {extractErrorMessage(error)}
          </p>
        </Card>
      ) : data ? (
        <div
          className={`space-y-8 ${isFetching ? 'opacity-70 transition' : ''}`}
        >
          <BalanceBanner
            balance={data.balance}
            posNasiyaSum={
              (() => {
                const n = (data.by_payment_type ?? []).find((r) => r.key === 'nasiya')
                return n?.debt_amount ?? n?.total_amount ?? 0
              })()
            }
          />
          <StockSection data={data} />
        </div>
      ) : null}
    </div>
  )
}

function todayIsoFrom(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const EMPTY_BALANCE: WarehouseStatsBalance = {
  orders_paid_total: 0,
  orders_warehouse_cost: 0,
  orders_manual_expenses: 0,
  orders_surplus: 0,
  pos_paid_total: 0,
  manual_in_total: 0,
  manual_out_total: 0,
  current_balance: 0,
}

function normalizeBalance(
  balance: WarehouseStatsBalance | null | undefined,
): WarehouseStatsBalance {
  if (!balance) return EMPTY_BALANCE
  return {
    orders_paid_total: Number(balance.orders_paid_total) || 0,
    orders_warehouse_cost: Number(balance.orders_warehouse_cost) || 0,
    orders_manual_expenses: Number(balance.orders_manual_expenses) || 0,
    orders_surplus: Number(balance.orders_surplus) || 0,
    pos_paid_total: Number(balance.pos_paid_total) || 0,
    manual_in_total: Number(balance.manual_in_total) || 0,
    manual_out_total: Number(balance.manual_out_total) || 0,
    current_balance: Number(balance.current_balance) || 0,
  }
}

function BalanceBanner({
  balance,
  posNasiyaSum,
}: {
  balance: WarehouseStatsBalance | null | undefined
  posNasiyaSum: number
}) {
  const b = normalizeBalance(balance)
  return (
    <Card>
      <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
            Joriy balans
          </p>
          <p
            className={`font-display mt-1 whitespace-nowrap text-2xl font-bold tabular-nums sm:text-3xl ${
              b.current_balance >= 0
                ? 'text-emerald-700'
                : 'text-[var(--color-danger)]'
            }`}
          >
            {formatMoney(b.current_balance)}
          </p>
          <p className="mt-1.5 text-xs text-[var(--color-muted)]">
            Buyurtma to‘lovlari + Tashqi sotuv + qo‘shimcha kirim − balans chiqimi
          </p>
        </div>

        <div className="grid w-full grid-cols-1 gap-2.5 min-[420px]:grid-cols-2 lg:w-auto lg:shrink-0 lg:grid-cols-5">
          <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-emerald-900/75">
              Buyurtmadan qoldiq
            </p>
            <p className="mt-1 whitespace-nowrap text-sm font-bold tabular-nums text-emerald-800">
              +{formatMoney(b.orders_surplus)}
            </p>
          </div>
          <div className="rounded-xl border border-sky-200/70 bg-sky-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-sky-900/75">Tashqi sotuv</p>
            <p className="mt-1 whitespace-nowrap text-sm font-bold tabular-nums text-sky-800">
              +{formatMoney(b.pos_paid_total)}
            </p>
          </div>
          <div className="rounded-xl border border-amber-200/70 bg-amber-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-amber-900/75">Nasiya</p>
            <p className="mt-1 whitespace-nowrap text-sm font-bold tabular-nums text-amber-800">
              {formatMoney(posNasiyaSum)}
            </p>
          </div>
          <div className="rounded-xl border border-indigo-200/70 bg-indigo-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-indigo-900/75">
              Qo&apos;shimcha kirim
            </p>
            <p className="mt-1 whitespace-nowrap text-sm font-bold tabular-nums text-indigo-800">
              +{formatMoney(b.manual_in_total)}
            </p>
          </div>
          <div className="rounded-xl border border-rose-200/70 bg-rose-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-rose-900/75">
              Balansdan chiqim
            </p>
            <p className="mt-1 whitespace-nowrap text-sm font-bold tabular-nums text-rose-800">
              -{formatMoney(b.manual_out_total)}
            </p>
          </div>
        </div>
      </div>
    </Card>
  )
}

function OverviewSection({ data }: { data: WarehouseStats }) {
  const o = data.overview ?? ({} as WarehouseStats['overview'])
  const b = normalizeBalance(data.balance)
  const payTypes = data.by_payment_type ?? []
  const cash = payTypes.find((r) => r.key === 'cash')
  const transfer = payTypes.find((r) => r.key === 'transfer')
  const nasiyaPos = payTypes.find((r) => r.key === 'nasiya')
  const naqdSum = cash?.paid_amount ?? cash?.total_amount ?? 0
  const transferSum = transfer?.paid_amount ?? transfer?.total_amount ?? 0
  const posNasiyaSum = nasiyaPos?.debt_amount ?? nasiyaPos?.total_amount ?? 0
  const avansSum = o.order_advance_total ?? 0

  return (
    <section className="space-y-4">
      <SectionTitle
        title="Umumiy ko‘rsatkichlar"
        subtitle="Balans tarkibi va davr bo‘yicha ombor harakati."
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Buyurtmalardan sof qoldiq"
          value={formatMoney(b.orders_surplus)}
          hint={`Ombor: ${formatMoney(b.orders_warehouse_cost)} · Boshqa: ${formatMoney(b.orders_manual_expenses)}`}
          tone={b.orders_surplus >= 0 ? 'success' : 'warn'}
        />
        <StatCard
          label="POS tushumi (to‘langan)"
          value={formatMoney(b.pos_paid_total)}
          hint={`Davr chiqimi: ${formatMoney(o.pos_amount ?? 0)}`}
        />
        <StatCard
          label="Avans"
          value={formatMoney(avansSum)}
          hint="Buyurtma avanslari (davr)"
        />
        <StatCard
          label="Chiqim summasi (ombor)"
          value={formatMoney(o.total_sales_amount ?? 0)}
          hint="Buyurtma + POS chiqim qiymati"
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          label="Omborga kirim"
          value={formatMoney(o.stock_in_amount ?? 0)}
          hint={`Miqdor: ${formatQty(o.stock_in_qty ?? 0)}`}
        />
        <StatCard
          label="Balansga kirim"
          value={`+${formatMoney(o.balance_in_total ?? 0)}`}
          tone="success"
        />
        <StatCard
          label="Balansdan chiqim"
          value={`-${formatMoney(o.balance_out_total ?? 0)}`}
          tone="warn"
        />
      </div>

      <SectionTitle title="POS to‘lovlari" subtitle="Faqat to‘g‘ri sotuv (davr)." />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Naqd" value={formatMoney(naqdSum)} tone="success" />
        <StatCard label="O‘tkazma" value={formatMoney(transferSum)} />
        <StatCard
          label="Nasiya"
          value={formatMoney(posNasiyaSum)}
          tone="warn"
        />
      </div>

      <SectionTitle title="Harakat" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard
          label="Tashqariga sotuv (POS)"
          value={formatMoney(o.pos_amount ?? 0)}
          hint={`Miqdor: ${formatQty(o.pos_qty ?? 0)} · Naqd+o‘tkazma: ${formatMoney(naqdSum + transferSum)}`}
        />
        <StatCard
          label="Buyurtmaga sotish"
          value={formatMoney(o.order_out_amount ?? 0)}
          hint={`Miqdor: ${formatQty(o.order_out_qty ?? 0)}`}
        />
        <StatCard
          label="Kirim"
          value={formatMoney(o.stock_in_amount ?? 0)}
          hint={`Miqdor: ${formatQty(o.stock_in_qty ?? 0)}`}
        />
      </div>
    </section>
  )
}

function TopItemsSection({ data }: { data: WarehouseStats }) {
  const rows = data.top_items_out ?? []
  const table = useClientTable({
    rows,
    filterFns: {
      name: (r, v) => r.name.toLowerCase().includes(v.toLowerCase()),
    },
    sortFns: {
      name: (a, b) => a.name.localeCompare(b.name),
      qty: (a, b) => Number(a.qty_out) - Number(b.qty_out),
      amount: (a, b) => Number(a.amount_out) - Number(b.amount_out),
      stock: (a, b) => Number(a.stock_qty) - Number(b.stock_qty),
    },
  })
  if (rows.length === 0) return null
  return (
    <section className="space-y-4">
      <SectionTitle title="Eng ko‘p chiqim" subtitle="Davr bo‘yicha top mahsulotlar." />
      <Card flushTable>
        {table.rows.length === 0 ? (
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
                  label="Mahsulot"
                  active={!!table.filters.name}
                  open={table.openFilter === 'name'}
                  onToggle={() => table.toggleFilter('name')}
                >
                  <Input
                    value={table.filters.name ?? ''}
                    onChange={(e) => table.setFilter('name', e.target.value)}
                    placeholder="Mahsulot..."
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
                <SortTh
                  label="Miqdor"
                  sortKey="qty"
                  activeKey={table.sortKey}
                  dir={table.sortDir}
                  onSort={table.onSort}
                />
                <SortTh
                  label="Summa"
                  sortKey="amount"
                  activeKey={table.sortKey}
                  dir={table.sortDir}
                  onSort={table.onSort}
                />
                <SortTh
                  label="Qoldiq"
                  sortKey="stock"
                  activeKey={table.sortKey}
                  dir={table.sortDir}
                  onSort={table.onSort}
                />
              </tr>
            </DataTableHead>
            <DataTableBody>
              {table.rows.map((r) => (
                <tr key={r.item_id}>
                  <td className="px-4 py-3 font-medium">{r.name}</td>
                  <td className="px-4 py-3">{formatQty(r.qty_out, r.unit)}</td>
                  <td className="px-4 py-3">{formatMoney(r.amount_out)}</td>
                  <td className="px-4 py-3">{formatQty(r.stock_qty, r.unit)}</td>
                </tr>
              ))}
            </DataTableBody>
          </DataTable>
        )}
      </Card>
    </section>
  )
}

function StockSection({ data }: { data: WarehouseStats }) {
  const stockRows = data.stock_items?.length
    ? data.stock_items
    : data.low_stock_items

  const table = useClientTable({
    rows: stockRows,
    filterFns: {
      name: (r, v) => r.name.toLowerCase().includes(v.toLowerCase()),
      category: (r, v) =>
        (r.category || '').toLowerCase().includes(v.toLowerCase()),
      status: (r, v) => {
        const q = Number(r.stock_qty) || 0
        if (v === 'yoq') return q <= 0
        if (v === 'kam') return q > 0 && q < 10
        if (v === 'yetarli') return q >= 10
        return true
      },
    },
    sortFns: {
      name: (a, b) => a.name.localeCompare(b.name),
      category: (a, b) => (a.category || '').localeCompare(b.category || ''),
      stock: (a, b) => Number(a.stock_qty) - Number(b.stock_qty),
    },
  })

  return (
    <section className="space-y-4">
      <SectionTitle
        title="Zaxira"
        subtitle="Har bir mahsulotdan qancha qolgani."
      />
      <Card title="Mahsulotlar zaxirasi" flushTable>
        {stockRows.length === 0 ? (
          <EmptyState title="Faol mahsulot yo‘q" />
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
                  label="Mahsulot"
                  active={!!table.filters.name}
                  open={table.openFilter === 'name'}
                  onToggle={() => table.toggleFilter('name')}
                >
                  <Input
                    value={table.filters.name ?? ''}
                    onChange={(e) => table.setFilter('name', e.target.value)}
                    placeholder="Mahsulot..."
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
                <SortTh
                  label="Qoldiq"
                  sortKey="stock"
                  activeKey={table.sortKey}
                  dir={table.sortDir}
                  onSort={table.onSort}
                />
                <FilterTh
                  label="Holat"
                  active={!!table.filters.status}
                  open={table.openFilter === 'status'}
                  onToggle={() => table.toggleFilter('status')}
                >
                  <select
                    value={table.filters.status ?? ''}
                    onChange={(e) => table.setFilter('status', e.target.value)}
                    className="w-full rounded-lg border border-[var(--color-border)] px-2 py-1.5 text-xs outline-none focus:border-[var(--color-accent)]"
                  >
                    <option value="">Barchasi</option>
                    <option value="yoq">Yo&apos;q</option>
                    <option value="kam">Kam</option>
                    <option value="yetarli">Yetarli</option>
                  </select>
                </FilterTh>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {table.rows.map((r) => (
                <tr key={r.item_id}>
                  <td className="px-4 py-3 font-medium">{r.name}</td>
                  <td className="px-4 py-3 text-[var(--color-muted)]">
                    {r.category}
                  </td>
                  <td className="px-4 py-3 font-semibold">
                    {formatQty(r.stock_qty, r.unit)}
                  </td>
                  <td className="px-4 py-3">
                    {(() => {
                      const q = Number(r.stock_qty) || 0
                      if (q <= 0) return <Badge tone="danger">Yo&apos;q</Badge>
                      if (q < 10) return <Badge tone="warning">Kam</Badge>
                      return <Badge tone="success">Yetarli</Badge>
                    })()}
                  </td>
                </tr>
              ))}
            </DataTableBody>
          </DataTable>
        )}
      </Card>
    </section>
  )
}

function SectionTitle({
  title,
  subtitle,
}: {
  title: string
  subtitle?: string
}) {
  return (
    <div>
      <h2 className="font-display text-lg font-bold text-[var(--color-ink)]">
        {title}
      </h2>
      {subtitle ? (
        <p className="mt-0.5 text-sm text-[var(--color-muted)]">{subtitle}</p>
      ) : null}
    </div>
  )
}

function StatCard({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string
  value: string
  hint?: string
  tone?: 'default' | 'success' | 'warn'
}) {
  const valueClass =
    tone === 'success'
      ? 'text-emerald-700'
      : tone === 'warn'
        ? 'text-amber-700'
        : 'text-[var(--color-primary)]'

  return (
    <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-[0_1px_2px_rgba(1,43,96,0.04),0_4px_12px_rgba(1,43,96,0.03)]">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
        {label}
      </p>
      <p
        className={`mt-2 whitespace-nowrap font-display text-xl font-bold tabular-nums ${valueClass}`}
      >
        {value}
      </p>
      {hint ? (
        <p className="mt-1.5 text-xs text-[var(--color-muted)]">{hint}</p>
      ) : null}
    </div>
  )
}
