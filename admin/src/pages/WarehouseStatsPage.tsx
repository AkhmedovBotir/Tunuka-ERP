import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  fetchWarehouseStats,
  type WarehouseStats,
  type WarehouseStatsPeriod,
} from '../api/warehouse'
import { extractErrorMessage } from '../api/client'
import { Badge } from '../components/ui/Badge'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader } from '../components/ui/PageHeader'
import { Spinner } from '../components/ui/Spinner'
import { Tabs } from '../components/ui/Tabs'
import { DataTable, DataTableBody, DataTableHead } from '../components/ui/DataTable'
import { formatMoney, formatQty } from '../utils/format'

const PERIODS: { id: WarehouseStatsPeriod; label: string }[] = [
  { id: 'today', label: 'Bugun' },
  { id: 'week', label: '7 kun' },
  { id: 'month', label: 'Oy' },
  { id: 'all', label: 'Hammasi' },
]

const TABS = [
  { id: 'overview', label: 'Umumiy' },
  { id: 'flow', label: 'Kirim / Chiqim' },
  { id: 'payments', label: "To'lovlar" },
  { id: 'nasiya', label: 'Nasiya' },
  { id: 'stock', label: 'Zaxira' },
]

export function WarehouseStatsPage() {
  const [period, setPeriod] = useState<WarehouseStatsPeriod>('today')
  const [tab, setTab] = useState('overview')

  const { data, isLoading, error, isFetching } = useQuery({
    queryKey: ['warehouse', 'stats', period],
    queryFn: () => fetchWarehouseStats(period),
  })

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ombor statistikasi"
        subtitle="Kirim, chiqim, sotuv, to‘lov va nasiya bo‘yicha umumiy ko‘rinish."
        actions={
          <div className="flex flex-wrap gap-1 rounded-xl border border-[var(--color-border)] bg-white p-1">
            {PERIODS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`rounded-lg px-3 py-1.5 text-sm transition ${
                  period === p.id
                    ? 'bg-[var(--color-accent)] text-white'
                    : 'text-[var(--color-muted)] hover:bg-stone-50 hover:text-[var(--color-ink)]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        }
      />

      <Tabs tabs={TABS} active={tab} onChange={setTab} />

      {isLoading ? (
        <Spinner label="Statistika yuklanmoqda..." />
      ) : error ? (
        <Card>
          <p className="text-sm text-[var(--color-danger)]">
            {extractErrorMessage(error)}
          </p>
        </Card>
      ) : data ? (
        <div className={isFetching ? 'opacity-70 transition' : ''}>
          {tab === 'overview' ? <OverviewTab data={data} /> : null}
          {tab === 'flow' ? <FlowTab data={data} /> : null}
          {tab === 'payments' ? <PaymentsTab data={data} /> : null}
          {tab === 'nasiya' ? <NasiyaTab data={data} /> : null}
          {tab === 'stock' ? <StockTab data={data} /> : null}
        </div>
      ) : null}
    </div>
  )
}

function OverviewTab({ data }: { data: WarehouseStats }) {
  const o = data.overview
  const remaining = Math.max(0, o.total_sales_amount - o.paid_amount)

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Nakladnoylar" value={String(o.receipt_count)} />
        <StatCard label="Harakatlar" value={String(o.movement_count)} />
        <StatCard label="Sotuv jami" value={formatMoney(o.total_sales_amount)} />
        <StatCard label="Qabul qilingan" value={formatMoney(o.paid_amount)} tone="success" />
        <StatCard label="Davr qarz (chiqim)" value={formatMoney(o.debt_amount)} tone="warn" />
        <StatCard
          label="Qolgan (sotuv − to‘lov)"
          value={formatMoney(remaining)}
          tone={remaining > 0 ? 'warn' : 'success'}
        />
        <StatCard
          label="Ochiq nasiya"
          value={formatMoney(o.open_debt_total)}
          hint={`${o.open_debt_count} ta qarz`}
          tone="warn"
        />
        <StatCard
          label="Davrda qaytarilgan qarz"
          value={formatMoney(o.debt_repaid_period)}
          tone="success"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Buyurtma chiqimi">
          <p className="font-display text-2xl font-semibold text-[var(--color-ink)]">
            {formatMoney(o.order_out_amount)}
          </p>
          <p className="mt-1 text-sm text-[var(--color-muted)]">
            Miqdor: {formatQty(o.order_out_qty)}
          </p>
        </Card>
        <Card title="Sotuv (POS)">
          <p className="font-display text-2xl font-semibold text-[var(--color-ink)]">
            {formatMoney(o.pos_amount)}
          </p>
          <p className="mt-1 text-sm text-[var(--color-muted)]">
            Miqdor: {formatQty(o.pos_qty)}
          </p>
        </Card>
        <Card title="Kirim">
          <p className="font-display text-2xl font-semibold text-[var(--color-ink)]">
            {formatMoney(o.stock_in_amount)}
          </p>
          <p className="mt-1 text-sm text-[var(--color-muted)]">
            Miqdor: {formatQty(o.stock_in_qty)}
          </p>
        </Card>
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        <Link className="text-[var(--color-accent)] hover:underline" to="/warehouse/nasiya">
          Nasiya daftari →
        </Link>
        <Link className="text-[var(--color-accent)] hover:underline" to="/warehouse/journal">
          Harakat jurnali →
        </Link>
        <Link className="text-[var(--color-accent)] hover:underline" to="/warehouse/pos">
          Sotuv →
        </Link>
      </div>
    </div>
  )
}

function FlowTab({ data }: { data: WarehouseStats }) {
  const rows = data.by_movement_type
  return (
    <div className="space-y-4">
      <Card title="Harakat turlari bo‘yicha">
        {rows.length === 0 ? (
          <EmptyState title="Bu davrda harakat yo‘q" />
        ) : (
          <DataTable>
            <DataTableHead>
              <tr>
                <th className="px-4 py-3">Tur</th>
                <th className="px-4 py-3">Soni</th>
                <th className="px-4 py-3">Miqdor</th>
                <th className="px-4 py-3">Summa</th>
                <th className="px-4 py-3">To‘langan</th>
                <th className="px-4 py-3">Qarz</th>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className="px-4 py-3 font-medium">{r.label}</td>
                  <td className="px-4 py-3">{r.count}</td>
                  <td className="px-4 py-3">{formatQty(r.qty)}</td>
                  <td className="px-4 py-3">{formatMoney(r.total_amount)}</td>
                  <td className="px-4 py-3">{formatMoney(r.paid_amount)}</td>
                  <td className="px-4 py-3">
                    <Badge tone={r.debt_amount > 0 ? 'warning' : 'success'}>
                      {formatMoney(r.debt_amount)}
                    </Badge>
                  </td>
                </tr>
              ))}
            </DataTableBody>
          </DataTable>
        )}
      </Card>

      <Card title="Eng ko‘p chiqilgan mahsulotlar">
        {data.top_items_out.length === 0 ? (
          <EmptyState title="Chiqim yo‘q" />
        ) : (
          <DataTable>
            <DataTableHead>
              <tr>
                <th className="px-4 py-3">Mahsulot</th>
                <th className="px-4 py-3">Kategoriya</th>
                <th className="px-4 py-3">Chiqim</th>
                <th className="px-4 py-3">Summa</th>
                <th className="px-4 py-3">Zaxira</th>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {data.top_items_out.map((r) => (
                <tr key={r.item_id}>
                  <td className="px-4 py-3 font-medium">{r.name}</td>
                  <td className="px-4 py-3 text-[var(--color-muted)]">{r.category}</td>
                  <td className="px-4 py-3">{formatQty(r.qty_out, r.unit)}</td>
                  <td className="px-4 py-3">{formatMoney(r.amount_out)}</td>
                  <td className="px-4 py-3">
                    <Badge tone={r.is_low ? 'warning' : 'default'}>
                      {formatQty(r.stock_qty, r.unit)}
                    </Badge>
                  </td>
                </tr>
              ))}
            </DataTableBody>
          </DataTable>
        )}
      </Card>
    </div>
  )
}

function PaymentsTab({ data }: { data: WarehouseStats }) {
  const o = data.overview
  const rows = data.by_payment_type
  const paidPct =
    o.total_sales_amount > 0
      ? Math.min(100, Math.round((o.paid_amount / o.total_sales_amount) * 100))
      : 0

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Sotuv jami" value={formatMoney(o.total_sales_amount)} />
        <StatCard
          label="To‘langan (avans / to‘lov)"
          value={formatMoney(o.paid_amount)}
          hint={`${paidPct}%`}
          tone="success"
        />
        <StatCard
          label="Qarz qoldi (davr)"
          value={formatMoney(o.debt_amount)}
          tone={o.debt_amount > 0 ? 'warn' : 'success'}
        />
      </div>

      <Card title="To‘lov usuli bo‘yicha (chiqim / sotuv)">
        {rows.length === 0 ? (
          <EmptyState title="To‘lovlar yo‘q" />
        ) : (
          <DataTable>
            <DataTableHead>
              <tr>
                <th className="px-4 py-3">Usul</th>
                <th className="px-4 py-3">Qatorlar</th>
                <th className="px-4 py-3">Summa</th>
                <th className="px-4 py-3">To‘langan</th>
                <th className="px-4 py-3">Nasiya / qarz</th>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className="px-4 py-3 font-medium">{r.label}</td>
                  <td className="px-4 py-3">{r.count}</td>
                  <td className="px-4 py-3">{formatMoney(r.total_amount)}</td>
                  <td className="px-4 py-3">{formatMoney(r.paid_amount)}</td>
                  <td className="px-4 py-3">
                    <Badge tone={r.debt_amount > 0 ? 'warning' : 'success'}>
                      {formatMoney(r.debt_amount)}
                    </Badge>
                  </td>
                </tr>
              ))}
            </DataTableBody>
          </DataTable>
        )}
      </Card>
    </div>
  )
}

function NasiyaTab({ data }: { data: WarehouseStats }) {
  const o = data.overview
  const debts = data.open_debts
  const nasiyaBucket = useMemo(
    () => data.by_payment_type.find((p) => p.key === 'nasiya'),
    [data.by_payment_type],
  )

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Ochiq nasiya jami"
          value={formatMoney(o.open_debt_total)}
          hint={`${o.open_debt_count} ta`}
          tone="warn"
        />
        <StatCard
          label="Davrda yangi qarz (chiqim)"
          value={formatMoney(o.debt_amount)}
          tone="warn"
        />
        <StatCard
          label="Davrda qaytarilgan"
          value={formatMoney(o.debt_repaid_period)}
          tone="success"
        />
        <StatCard
          label="Nasiya sotuv (davr)"
          value={formatMoney(nasiyaBucket?.total_amount ?? 0)}
          hint={nasiyaBucket ? `${nasiyaBucket.count} qator` : undefined}
        />
      </div>

      <Card
        title="Ochiq qarzlar"
        action={
          <Link
            to="/warehouse/nasiya"
            className="text-sm text-[var(--color-accent)] hover:underline"
          >
            To‘liq daftar →
          </Link>
        }
      >
        {debts.length === 0 ? (
          <EmptyState title="Ochiq qarz yo‘q" />
        ) : (
          <DataTable>
            <DataTableHead>
              <tr>
                <th className="px-4 py-3">Mijoz</th>
                <th className="px-4 py-3">Telefon</th>
                <th className="px-4 py-3">Manba</th>
                <th className="px-4 py-3">Boshlang‘ich</th>
                <th className="px-4 py-3">Qolgan</th>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {debts.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-3 font-medium">
                    {d.client_name ?? `Mijoz #${d.client_id}`}
                  </td>
                  <td className="px-4 py-3">{d.client_phone ?? '—'}</td>
                  <td className="px-4 py-3 text-sm text-[var(--color-muted)]">
                    {d.order_number
                      ? `#${d.order_number}`
                      : d.notes ?? '—'}
                  </td>
                  <td className="px-4 py-3">{formatMoney(d.original_amount)}</td>
                  <td className="px-4 py-3">
                    <Badge tone="warning">{formatMoney(d.remaining_amount)}</Badge>
                  </td>
                </tr>
              ))}
            </DataTableBody>
          </DataTable>
        )}
      </Card>
    </div>
  )
}

function StockTab({ data }: { data: WarehouseStats }) {
  const o = data.overview
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <StatCard label="Faol mahsulotlar" value={String(o.active_items)} />
        <StatCard
          label="Kam zaxira"
          value={String(o.low_stock_count)}
          tone={o.low_stock_count > 0 ? 'warn' : 'success'}
        />
      </div>

      <Card title="Kam zaxira ogohlantirishlari">
        {data.low_stock_items.length === 0 ? (
          <EmptyState title="Kam zaxira yo‘q" />
        ) : (
          <DataTable>
            <DataTableHead>
              <tr>
                <th className="px-4 py-3">Mahsulot</th>
                <th className="px-4 py-3">Kategoriya</th>
                <th className="px-4 py-3">Zaxira</th>
                <th className="px-4 py-3">Min.</th>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {data.low_stock_items.map((r) => (
                <tr key={r.item_id}>
                  <td className="px-4 py-3 font-medium">{r.name}</td>
                  <td className="px-4 py-3 text-[var(--color-muted)]">{r.category}</td>
                  <td className="px-4 py-3">
                    <Badge tone="warning">{formatQty(r.stock_qty, r.unit)}</Badge>
                  </td>
                  <td className="px-4 py-3">{formatQty(r.min_stock_alert, r.unit)}</td>
                </tr>
              ))}
            </DataTableBody>
          </DataTable>
        )}
      </Card>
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
        ? 'text-amber-800'
        : 'text-[var(--color-accent)]'

  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
        {label}
      </p>
      <p className={`mt-2 font-display text-xl font-semibold ${valueClass}`}>{value}</p>
      {hint ? (
        <p className="mt-1 text-xs text-[var(--color-muted)]">{hint}</p>
      ) : null}
    </div>
  )
}
