import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { IconPay, IconTrash } from '../components/icons'
import {
  createCashflowEntry,
  deleteFinanceTransaction,
  fetchFinanceCashflow,
  fetchFinanceOrdersSummary,
  fetchFinanceStats,
  type FinanceBalanceSummary,
  type FinanceStatsPeriod,
} from '../api/finance'
import { extractErrorMessage } from '../api/client'
import { OrderFinanceModal } from '../components/OrderFinanceModal'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { DataTable, DataTableBody, DataTableHead } from '../components/ui/DataTable'
import { EmptyState } from '../components/ui/EmptyState'
import { IconButton } from '../components/ui/IconButton'
import { Input } from '../components/ui/Input'
import { MoneyInput } from '../components/ui/MoneyInput'
import { PageHeader } from '../components/ui/PageHeader'
import { Select } from '../components/ui/Select'
import { Spinner } from '../components/ui/Spinner'
import { Tabs } from '../components/ui/Tabs'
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
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">
            Joriy balans
          </p>
          <p
            className={`font-display mt-1 text-3xl font-bold ${
              balance.current_balance >= 0
                ? 'text-emerald-700'
                : 'text-[var(--color-danger)]'
            }`}
          >
            {formatMoney(balance.current_balance)}
          </p>
          <p className="mt-1 text-xs text-[var(--color-muted)]">
            Buyurtmalardan oshib qolgan summa + Sotuv (POS) tushumi + Qo&apos;shimcha
            kirim − Chiqimlar
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-emerald-50/70 px-3 py-2.5">
            <p className="text-[11px] text-emerald-900/70">Buyurtmadan qoldiq</p>
            <p className="mt-0.5 text-sm font-bold text-emerald-800">
              +{formatMoney(balance.orders_surplus)}
            </p>
          </div>
          <div className="rounded-xl bg-sky-50/70 px-3 py-2.5">
            <p className="text-[11px] text-sky-900/70">Sotuv (POS)</p>
            <p className="mt-0.5 text-sm font-bold text-sky-800">
              +{formatMoney(balance.pos_paid_total)}
            </p>
          </div>
          <div className="rounded-xl bg-indigo-50/70 px-3 py-2.5">
            <p className="text-[11px] text-indigo-900/70">Qo&apos;shimcha kirim</p>
            <p className="mt-0.5 text-sm font-bold text-indigo-800">
              +{formatMoney(balance.manual_in_total)}
            </p>
          </div>
          <div className="rounded-xl bg-rose-50/70 px-3 py-2.5">
            <p className="text-[11px] text-rose-900/70">Balansdan chiqim</p>
            <p className="mt-0.5 text-sm font-bold text-rose-800">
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageHeader
          title="Moliyaviy statistika"
          subtitle="Balans, buyurtma foydasi, sotuv tushumi va harajatlar ko'rsatkichlari."
        />
        <div className="flex items-center gap-1 rounded-xl border border-[var(--color-border)] bg-white p-1">
          {PERIODS.map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => setPeriod(p.value)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                period === p.value
                  ? 'bg-[var(--color-primary)] text-white'
                  : 'text-[var(--color-muted)] hover:bg-stone-100 hover:text-[var(--color-ink)]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <Spinner label="Statistika yuklanmoqda..." />
      ) : error || !data ? (
        <p className="text-sm text-[var(--color-danger)]">
          {error ? extractErrorMessage(error) : "Ma'lumot topilmadi"}
        </p>
      ) : (
        <>
          <BalanceBanner balance={data.balance} />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <p className="text-xs text-[var(--color-muted)]">
                Buyurtmalardan tushum ({data.orders_count} ta)
              </p>
              <p className="mt-1 text-xl font-bold text-[var(--color-ink)]">
                {formatMoney(data.orders_paid_amount)}
              </p>
              <p className="mt-1 text-xs text-[var(--color-muted)]">
                Umumiy: {formatMoney(data.orders_total_amount)} · Qarz:{' '}
                {formatMoney(data.orders_debt_amount)}
              </p>
            </Card>

            <Card>
              <p className="text-xs text-[var(--color-muted)]">
                Buyurtma harajatlari
              </p>
              <p className="mt-1 text-xl font-bold text-rose-700">
                {formatMoney(
                  data.orders_warehouse_cost + data.orders_manual_expenses,
                )}
              </p>
              <p className="mt-1 text-xs text-[var(--color-muted)]">
                Ombor: {formatMoney(data.orders_warehouse_cost)} · Boshqa:{' '}
                {formatMoney(data.orders_manual_expenses)}
              </p>
            </Card>

            <Card>
              <p className="text-xs text-[var(--color-muted)]">
                Buyurtmalardan oshib qolgan
              </p>
              <p
                className={`mt-1 text-xl font-bold ${
                  data.orders_surplus >= 0
                    ? 'text-emerald-700'
                    : 'text-[var(--color-danger)]'
                }`}
              >
                {formatMoney(data.orders_surplus)}
              </p>
              <p className="mt-1 text-xs text-[var(--color-muted)]">
                Tushum − barcha buyurtma harajatlari
              </p>
            </Card>

            <Card>
              <p className="text-xs text-[var(--color-muted)]">
                Sotuv (POS) tushumi ({data.pos_sales_count} ta)
              </p>
              <p className="mt-1 text-xl font-bold text-sky-700">
                {formatMoney(data.pos_paid_amount)}
              </p>
              <p className="mt-1 text-xs text-[var(--color-muted)]">
                Jami: {formatMoney(data.pos_total_amount)} · Nasiya:{' '}
                {formatMoney(data.pos_debt_amount)}
              </p>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card title="Kirim / Chiqim (tanlangan davr)">
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between rounded-xl bg-stone-50 px-3.5 py-2.5">
                  <span className="text-[var(--color-muted)]">
                    Qo&apos;shimcha balans kirimlari
                  </span>
                  <span className="font-semibold text-emerald-700">
                    +{formatMoney(data.manual_in_amount)}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-stone-50 px-3.5 py-2.5">
                  <span className="text-[var(--color-muted)]">
                    Balansdan chiqimlar (rosxod)
                  </span>
                  <span className="font-semibold text-rose-700">
                    -{formatMoney(data.manual_out_amount)}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-stone-50 px-3.5 py-2.5">
                  <span className="text-[var(--color-muted)]">
                    Buyurtma qo&apos;shimcha harajatlari
                  </span>
                  <span className="font-semibold text-rose-700">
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
    <div className="space-y-6">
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
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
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

              <Card title="Buyurtmalar bo'yicha jamlanma">
                {data.orders.length === 0 ? (
                  <EmptyState title="Buyurtmalar yo'q" />
                ) : (
                  <DataTable className="min-w-[960px]">
                    <DataTableHead>
                      <tr>
                        <th className="px-4 py-3">Raqam</th>
                        <th className="px-4 py-3">Mijoz</th>
                        <th className="px-4 py-3">Holat</th>
                        <th className="px-4 py-3">Jami</th>
                        <th className="px-4 py-3">Tushgan</th>
                        <th className="px-4 py-3">Ombor</th>
                        <th className="px-4 py-3">Harajat</th>
                        <th className="px-4 py-3">Oshib qolgan</th>
                        <th className="px-4 py-3 text-right">Moliya</th>
                      </tr>
                    </DataTableHead>
                    <DataTableBody>
                      {data.orders.map((o) => (
                        <tr key={o.id}>
                          <td className="px-4 py-3 font-medium">
                            {o.order_number}
                          </td>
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
                              {ORDER_STATUS_LABELS[o.status as OrderStatus] ??
                                o.status}
                            </Badge>
                          </td>
                          <td className="px-4 py-3">
                            {formatMoney(o.total_amount)}
                          </td>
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
                            <Badge
                              tone={o.net_surplus >= 0 ? 'success' : 'danger'}
                            >
                              {formatMoney(o.net_surplus)}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <IconButton
                              label="Buyurtma moliyasi"
                              onClick={() =>
                                setFinanceOrder({
                                  id: o.id,
                                  order_number: o.order_number,
                                })
                              }
                            >
                              <IconPay size={16} />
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

              <Card title="Sotuv (POS) jarayonlari">
                {data.pos_sales.length === 0 ? (
                  <EmptyState title="Sotuvlar hali yo'q" />
                ) : (
                  <DataTable className="min-w-[820px]">
                    <DataTableHead>
                      <tr>
                        <th className="px-4 py-3">Chek</th>
                        <th className="px-4 py-3">Sana</th>
                        <th className="px-4 py-3">Mijoz</th>
                        <th className="px-4 py-3">Mahsulotlar</th>
                        <th className="px-4 py-3">To&apos;lov</th>
                        <th className="px-4 py-3">Jami</th>
                        <th className="px-4 py-3">To&apos;landi</th>
                        <th className="px-4 py-3">Qarz</th>
                      </tr>
                    </DataTableHead>
                    <DataTableBody>
                      {data.pos_sales.map((s) => (
                        <tr key={s.receipt_number}>
                          <td className="px-4 py-3 font-medium">
                            {s.receipt_number}
                          </td>
                          <td className="px-4 py-3 text-xs text-[var(--color-muted)]">
                            {formatDateTime(s.created_at)}
                          </td>
                          <td className="px-4 py-3">{s.client_name || '—'}</td>
                          <td className="px-4 py-3 text-xs text-[var(--color-muted)]">
                            {s.items_summary.join(', ')} ({s.items_count})
                          </td>
                          <td className="px-4 py-3">
                            <Badge
                              tone={
                                s.payment_type === 'nasiya' ? 'warning' : 'info'
                              }
                            >
                              {PAYMENT_TYPE_LABELS[s.payment_type ?? ''] ??
                                s.payment_type ??
                                '—'}
                            </Badge>
                          </td>
                          <td className="px-4 py-3">
                            {formatMoney(s.total_amount)}
                          </td>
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
                )}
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
    <div className="space-y-6">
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
                            <button
                              type="button"
                              title="O'chirish"
                              onClick={() => deleteMutation.mutate(entry.id)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--color-muted)] hover:bg-red-50 hover:text-[var(--color-danger)]"
                            >
                              <IconTrash size={15} />
                            </button>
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
                            <button
                              type="button"
                              title="O'chirish"
                              onClick={() => deleteMutation.mutate(entry.id)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--color-muted)] hover:bg-red-50 hover:text-[var(--color-danger)]"
                            >
                              <IconTrash size={15} />
                            </button>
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
