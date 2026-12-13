import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchFullStats } from '../api/stats'
import { extractErrorMessage } from '../api/client'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { DataTable, DataTableBody, DataTableHead } from '../components/ui/DataTable'
import { EmptyState } from '../components/ui/EmptyState'
import { Input } from '../components/ui/Input'
import { PageHeader } from '../components/ui/PageHeader'
import { Select } from '../components/ui/Select'
import { Spinner } from '../components/ui/Spinner'
import { Tabs } from '../components/ui/Tabs'
import { exportSheetsToExcel, exportTableToCsv } from '../utils/excelExport'
import { formatDateTime, formatMoney, formatQty } from '../utils/format'
import { ORDER_STATUS_LABELS } from '../utils/roles'
import type { OrderStatus } from '../types'

type QuickPreset = 'all' | 'today' | 'week' | 'month' | 'this_month' | 'custom'

const PAYMENT_LABELS: Record<string, string> = {
  cash: 'Naqd',
  transfer: "O'tkazma",
  nasiya: 'Nasiya',
}

const TX_TYPE_LABELS: Record<string, string> = {
  order_expense: 'Buyurtma harajati',
  balance_in: 'Balansga kirim',
  balance_out: 'Balansdan chiqim',
}

function isoDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function presetDates(preset: QuickPreset): { from: string; to: string } {
  const now = new Date()
  const today = isoDate(now)
  if (preset === 'today') return { from: today, to: today }
  if (preset === 'week') {
    const start = new Date(now)
    start.setDate(now.getDate() - 6)
    return { from: isoDate(start), to: today }
  }
  if (preset === 'month') {
    const start = new Date(now)
    start.setDate(now.getDate() - 29)
    return { from: isoDate(start), to: today }
  }
  if (preset === 'this_month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1)
    return { from: isoDate(start), to: today }
  }
  return { from: '', to: '' }
}

export function StatsPage() {
  const [preset, setPreset] = useState<QuickPreset>('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [orderStatus, setOrderStatus] = useState('')
  const [paymentType, setPaymentType] = useState('')
  const [search, setSearch] = useState('')
  const [tab, setTab] = useState<'overview' | 'orders' | 'pos' | 'transactions'>('overview')

  function applyPreset(next: QuickPreset) {
    setPreset(next)
    if (next !== 'custom') {
      const range = presetDates(next)
      setFromDate(range.from)
      setToDate(range.to)
    }
  }

  function resetFilters() {
    setPreset('all')
    setFromDate('')
    setToDate('')
    setOrderStatus('')
    setPaymentType('')
    setSearch('')
  }

  const { data, isLoading, error } = useQuery({
    queryKey: ['stats', 'overview', fromDate, toDate, orderStatus, paymentType],
    queryFn: () =>
      fetchFullStats({
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        order_status: orderStatus || undefined,
        payment_type: paymentType || undefined,
      }),
  })

  const q = search.trim().toLowerCase()

  const filteredOrders = useMemo(() => {
    if (!data) return []
    if (!q) return data.orders
    return data.orders.filter(
      (o) =>
        o.order_number.toLowerCase().includes(q) ||
        (o.client_name ?? '').toLowerCase().includes(q) ||
        (o.client_phone ?? '').toLowerCase().includes(q) ||
        (o.brigade_name ?? '').toLowerCase().includes(q),
    )
  }, [data, q])

  const filteredPos = useMemo(() => {
    if (!data) return []
    if (!q) return data.pos_sales
    return data.pos_sales.filter(
      (s) =>
        s.receipt_number.toLowerCase().includes(q) ||
        (s.client_name ?? '').toLowerCase().includes(q) ||
        s.items_summary.join(' ').toLowerCase().includes(q),
    )
  }, [data, q])

  const filteredTx = useMemo(() => {
    if (!data) return []
    if (!q) return data.transactions
    return data.transactions.filter(
      (t) =>
        t.category_key.toLowerCase().includes(q) ||
        (t.description ?? '').toLowerCase().includes(q),
    )
  }, [data, q])

  function handleExportAllExcel() {
    if (!data) return
    const stamp = isoDate(new Date())
    exportSheetsToExcel(`tunika-statistika-${stamp}.xls`, [
      {
        name: 'Umumiy',
        headers: ["Ko'rsatkich", 'Qiymat'],
        rows: [
          ['Joriy balans', Number(data.balance.current_balance)],
          ['Buyurtmalar soni', data.summary.orders_count],
          ['Buyurtmalar jami summasi', Number(data.summary.orders_total)],
          ["Buyurtmalardan to'langan", Number(data.summary.orders_paid)],
          ['Buyurtmalar qarzi', Number(data.summary.orders_debt)],
          ['Ombor harajati (buyurtmalar)', Number(data.summary.orders_warehouse_cost)],
          ["Qo'shimcha harajatlar (buyurtmalar)", Number(data.summary.orders_manual_expenses)],
          ['Buyurtmalardan sof foyda', Number(data.summary.orders_surplus)],
          ['Sotuv (POS) cheklari soni', data.summary.pos_count],
          ['Sotuv (POS) jami', Number(data.summary.pos_total)],
          ["Sotuv (POS) to'langan", Number(data.summary.pos_paid)],
          ['Sotuv (POS) nasiya', Number(data.summary.pos_debt)],
          ['Omborga kirim summasi', Number(data.summary.warehouse_in_total)],
          ["Balansga qo'shimcha kirim", Number(data.summary.balance_in_total)],
          ['Balansdan chiqim (rosxod)', Number(data.summary.balance_out_total)],
          ['Mijozlar soni', data.summary.clients_count],
          ['Brigadalar soni', data.summary.brigades_count],
          ['Kam zaxira mahsulotlar', data.summary.low_stock_count],
        ],
      },
      {
        name: 'Buyurtmalar',
        headers: [
          'Raqam',
          'Sana',
          'Mijoz',
          'Telefon',
          'Brigada',
          'Holat',
          'Jami',
          'Avans',
          "To'langan",
          'Qarz',
          'Ombor harajati',
          "Qo'shimcha harajat",
          'Oshib qolgan',
        ],
        rows: filteredOrders.map((o) => [
          o.order_number,
          formatDateTime(o.created_at),
          o.client_name ?? '',
          o.client_phone ?? '',
          o.brigade_name ?? '',
          ORDER_STATUS_LABELS[o.status as OrderStatus] ?? o.status,
          Number(o.total_amount),
          Number(o.advance_amount),
          Number(o.paid_amount),
          Number(o.debt_amount),
          Number(o.warehouse_cost),
          Number(o.manual_expenses),
          Number(o.net_surplus),
        ]),
      },
      {
        name: 'Sotuv POS',
        headers: [
          'Chek',
          'Sana',
          'Mijoz',
          'Mahsulotlar',
          "To'lov usuli",
          'Jami',
          "To'landi",
          'Qarz',
        ],
        rows: filteredPos.map((s) => [
          s.receipt_number,
          formatDateTime(s.created_at),
          s.client_name ?? '',
          s.items_summary.join(', '),
          PAYMENT_LABELS[s.payment_type ?? ''] ?? s.payment_type ?? '',
          Number(s.total_amount),
          Number(s.paid_amount),
          Number(s.debt_amount),
        ]),
      },
      {
        name: 'Harajat va Balans',
        headers: ['Sana', 'Turi', 'Kategoriya', 'Summa', 'Izoh'],
        rows: filteredTx.map((t) => [
          formatDateTime(t.created_at),
          TX_TYPE_LABELS[t.transaction_type] ?? t.transaction_type,
          t.category_key,
          Number(t.amount),
          t.description ?? '',
        ]),
      },
    ])
  }

  function handleExportActiveCsv() {
    if (!data) return
    const stamp = isoDate(new Date())
    if (tab === 'pos') {
      exportTableToCsv(
        `tunika-sotuv-pos-${stamp}.csv`,
        ['Chek', 'Sana', 'Mijoz', 'Mahsulotlar', "To'lov", 'Jami', "To'landi", 'Qarz'],
        filteredPos.map((s) => [
          s.receipt_number,
          formatDateTime(s.created_at),
          s.client_name ?? '',
          s.items_summary.join(', '),
          PAYMENT_LABELS[s.payment_type ?? ''] ?? s.payment_type ?? '',
          Number(s.total_amount),
          Number(s.paid_amount),
          Number(s.debt_amount),
        ]),
      )
      return
    }
    if (tab === 'transactions') {
      exportTableToCsv(
        `tunika-harajatlar-${stamp}.csv`,
        ['Sana', 'Turi', 'Kategoriya', 'Summa', 'Izoh'],
        filteredTx.map((t) => [
          formatDateTime(t.created_at),
          TX_TYPE_LABELS[t.transaction_type] ?? t.transaction_type,
          t.category_key,
          Number(t.amount),
          t.description ?? '',
        ]),
      )
      return
    }
    exportTableToCsv(
      `tunika-buyurtmalar-${stamp}.csv`,
      [
        'Raqam',
        'Sana',
        'Mijoz',
        'Telefon',
        'Holat',
        'Jami',
        "To'langan",
        'Qarz',
        'Ombor harajati',
        "Qo'shimcha harajat",
        'Oshib qolgan',
      ],
      filteredOrders.map((o) => [
        o.order_number,
        formatDateTime(o.created_at),
        o.client_name ?? '',
        o.client_phone ?? '',
        ORDER_STATUS_LABELS[o.status as OrderStatus] ?? o.status,
        Number(o.total_amount),
        Number(o.paid_amount),
        Number(o.debt_amount),
        Number(o.warehouse_cost),
        Number(o.manual_expenses),
        Number(o.net_surplus),
      ]),
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="To'laqonli statistika"
        subtitle="Buyurtmalar, sotuv (POS), ombor, moliya va balans bo'yicha to'liq tahlil hamda Excel eksport."
        actions={
          <>
            <Button
              variant="secondary"
              disabled={!data}
              onClick={handleExportActiveCsv}
            >
              CSV yuklab olish
            </Button>
            <Button disabled={!data} onClick={handleExportAllExcel}>
              Excel yuklab olish (.xls)
            </Button>
          </>
        }
      />

      {/* Filter panel */}
      <Card title="Filterlar">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['all', 'Hammasi'],
                ['today', 'Bugun'],
                ['week', 'Oxirgi 7 kun'],
                ['month', 'Oxirgi 30 kun'],
                ['this_month', 'Shu oy'],
              ] as Array<[QuickPreset, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  preset === key
                    ? 'bg-[var(--color-accent)] text-white'
                    : 'bg-stone-100 text-[var(--color-ink)] hover:bg-stone-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <Input
              type="date"
              label="Boshlanish sanasi"
              value={fromDate}
              onChange={(e) => {
                setPreset('custom')
                setFromDate(e.target.value)
              }}
            />
            <Input
              type="date"
              label="Tugash sanasi"
              value={toDate}
              onChange={(e) => {
                setPreset('custom')
                setToDate(e.target.value)
              }}
            />
            <Select
              label="Buyurtma holati"
              value={orderStatus}
              onChange={(e) => setOrderStatus(e.target.value)}
            >
              <option value="">Barchasi</option>
              {Object.entries(ORDER_STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
            <Select
              label="POS to'lov usuli"
              value={paymentType}
              onChange={(e) => setPaymentType(e.target.value)}
            >
              <option value="">Barchasi</option>
              <option value="cash">Naqd</option>
              <option value="transfer">O&apos;tkazma</option>
              <option value="nasiya">Nasiya</option>
            </Select>
            <Input
              label="Qidirish"
              placeholder="Mijoz, raqam, chek..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="flex items-end">
              <Button
                variant="secondary"
                className="w-full"
                onClick={resetFilters}
              >
                Tozalash
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {isLoading ? (
        <Spinner label="Statistika hisoblanmoqda..." />
      ) : error || !data ? (
        <p className="text-sm text-[var(--color-danger)]">
          {error ? extractErrorMessage(error) : "Ma'lumot topilmadi"}
        </p>
      ) : (
        <>
          <Tabs
            active={tab}
            onChange={(v) =>
              setTab(v as 'overview' | 'orders' | 'pos' | 'transactions')
            }
            tabs={[
              { id: 'overview', label: 'Umumiy tahlil' },
              { id: 'orders', label: `Buyurtmalar (${filteredOrders.length})` },
              { id: 'pos', label: `Sotuv POS (${filteredPos.length})` },
              {
                id: 'transactions',
                label: `Harajat va Balans (${filteredTx.length})`,
              },
            ]}
          />

          {tab === 'overview' ? (
            <div className="space-y-6">
              {/* Top KPIs */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card>
                  <p className="text-xs text-[var(--color-muted)]">Joriy balans</p>
                  <p
                    className={`mt-1 text-2xl font-bold ${
                      data.balance.current_balance >= 0
                        ? 'text-emerald-700'
                        : 'text-[var(--color-danger)]'
                    }`}
                  >
                    {formatMoney(data.balance.current_balance)}
                  </p>
                  <p className="mt-1 text-xs text-[var(--color-muted)]">
                    Barcha tushumlar − barcha chiqimlar
                  </p>
                </Card>

                <Card>
                  <p className="text-xs text-[var(--color-muted)]">
                    Buyurtmalar ({data.summary.orders_count} ta)
                  </p>
                  <p className="mt-1 text-2xl font-bold text-[var(--color-ink)]">
                    {formatMoney(data.summary.orders_total)}
                  </p>
                  <p className="mt-1 text-xs text-[var(--color-muted)]">
                    Tushgan: {formatMoney(data.summary.orders_paid)} · Qarz:{' '}
                    {formatMoney(data.summary.orders_debt)}
                  </p>
                </Card>

                <Card>
                  <p className="text-xs text-[var(--color-muted)]">
                    Buyurtmalardan sof foyda
                  </p>
                  <p
                    className={`mt-1 text-2xl font-bold ${
                      data.summary.orders_surplus >= 0
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {formatMoney(data.summary.orders_surplus)}
                  </p>
                  <p className="mt-1 text-xs text-[var(--color-muted)]">
                    Ombor: {formatMoney(data.summary.orders_warehouse_cost)} ·
                    Boshqa: {formatMoney(data.summary.orders_manual_expenses)}
                  </p>
                </Card>

                <Card>
                  <p className="text-xs text-[var(--color-muted)]">
                    Sotuv POS ({data.summary.pos_count} ta)
                  </p>
                  <p className="mt-1 text-2xl font-bold text-sky-700">
                    {formatMoney(data.summary.pos_total)}
                  </p>
                  <p className="mt-1 text-xs text-[var(--color-muted)]">
                    To&apos;landi: {formatMoney(data.summary.pos_paid)} · Nasiya:{' '}
                    {formatMoney(data.summary.pos_debt)}
                  </p>
                </Card>
              </div>

              <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                <Card>
                  <p className="text-xs text-[var(--color-muted)]">Omborga kirim</p>
                  <p className="mt-1 text-lg font-bold">
                    {formatMoney(data.summary.warehouse_in_total)}
                  </p>
                </Card>
                <Card>
                  <p className="text-xs text-[var(--color-muted)]">
                    Balansga kirim
                  </p>
                  <p className="mt-1 text-lg font-bold text-emerald-700">
                    +{formatMoney(data.summary.balance_in_total)}
                  </p>
                </Card>
                <Card>
                  <p className="text-xs text-[var(--color-muted)]">
                    Balansdan rosxod
                  </p>
                  <p className="mt-1 text-lg font-bold text-rose-700">
                    -{formatMoney(data.summary.balance_out_total)}
                  </p>
                </Card>
                <Card>
                  <p className="text-xs text-[var(--color-muted)]">
                    Mijozlar / Brigadalar
                  </p>
                  <p className="mt-1 text-lg font-bold">
                    {data.summary.clients_count} / {data.summary.brigades_count}
                  </p>
                </Card>
                <Card>
                  <p className="text-xs text-[var(--color-muted)]">
                    Kam zaxira ogohlantirish
                  </p>
                  <p className="mt-1 text-lg font-bold text-amber-700">
                    {data.summary.low_stock_count} ta
                  </p>
                </Card>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Card title="Buyurtmalar holat bo'yicha">
                  {data.orders_by_status.length === 0 ? (
                    <EmptyState title="Buyurtmalar yo'q" />
                  ) : (
                    <DataTable>
                      <DataTableHead>
                        <tr>
                          <th className="px-3 py-2">Holat</th>
                          <th className="px-3 py-2">Soni</th>
                          <th className="px-3 py-2">Jami</th>
                          <th className="px-3 py-2">Qarz</th>
                        </tr>
                      </DataTableHead>
                      <DataTableBody>
                        {data.orders_by_status.map((s) => (
                          <tr key={s.status}>
                            <td className="px-3 py-2">
                              <Badge tone="info">
                                {ORDER_STATUS_LABELS[s.status as OrderStatus] ??
                                  s.status}
                              </Badge>
                            </td>
                            <td className="px-3 py-2 font-semibold">
                              {s.count}
                            </td>
                            <td className="px-3 py-2">
                              {formatMoney(s.total_amount)}
                            </td>
                            <td className="px-3 py-2 text-amber-700">
                              {formatMoney(s.debt_amount)}
                            </td>
                          </tr>
                        ))}
                      </DataTableBody>
                    </DataTable>
                  )}
                </Card>

                <Card title="Eng ko'p chiqqan mahsulotlar (Top 10)">
                  {data.top_items.length === 0 ? (
                    <EmptyState title="Ma'lumot yo'q" />
                  ) : (
                    <DataTable>
                      <DataTableHead>
                        <tr>
                          <th className="px-3 py-2">Mahsulot</th>
                          <th className="px-3 py-2">Miqdor</th>
                          <th className="px-3 py-2 text-right">Summa</th>
                        </tr>
                      </DataTableHead>
                      <DataTableBody>
                        {data.top_items.map((item) => (
                          <tr key={item.item_name}>
                            <td className="px-3 py-2 font-medium">
                              {item.item_name}
                            </td>
                            <td className="px-3 py-2">
                              {formatQty(item.total_qty, item.unit)}
                            </td>
                            <td className="px-3 py-2 text-right font-semibold">
                              {formatMoney(item.total_amount)}
                            </td>
                          </tr>
                        ))}
                      </DataTableBody>
                    </DataTable>
                  )}
                </Card>
              </div>
            </div>
          ) : tab === 'orders' ? (
            <Card title={`Buyurtmalar ro'yxati (${filteredOrders.length})`}>
              {filteredOrders.length === 0 ? (
                <EmptyState title="Filter bo'yicha buyurtma topilmadi" />
              ) : (
                <DataTable className="min-w-[980px]">
                  <DataTableHead>
                    <tr>
                      <th className="px-3 py-2.5">Raqam</th>
                      <th className="px-3 py-2.5">Sana</th>
                      <th className="px-3 py-2.5">Mijoz</th>
                      <th className="px-3 py-2.5">Brigada</th>
                      <th className="px-3 py-2.5">Holat</th>
                      <th className="px-3 py-2.5">Jami</th>
                      <th className="px-3 py-2.5">To&apos;langan</th>
                      <th className="px-3 py-2.5">Qarz</th>
                      <th className="px-3 py-2.5">Harajat</th>
                      <th className="px-3 py-2.5">Foyda</th>
                    </tr>
                  </DataTableHead>
                  <DataTableBody>
                    {filteredOrders.map((o) => (
                      <tr key={o.id}>
                        <td className="px-3 py-2.5 font-semibold">
                          {o.order_number}
                        </td>
                        <td className="px-3 py-2.5 text-xs text-[var(--color-muted)]">
                          {formatDateTime(o.created_at)}
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-medium">{o.client_name || '—'}</p>
                          {o.client_phone ? (
                            <p className="text-xs text-[var(--color-muted)]">
                              {o.client_phone}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5 text-sm">
                          {o.brigade_name || '—'}
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge tone="info">
                            {ORDER_STATUS_LABELS[o.status as OrderStatus] ??
                              o.status}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5">
                          {formatMoney(o.total_amount)}
                        </td>
                        <td className="px-3 py-2.5 text-emerald-700">
                          {formatMoney(o.paid_amount)}
                        </td>
                        <td className="px-3 py-2.5 text-amber-700">
                          {formatMoney(o.debt_amount)}
                        </td>
                        <td className="px-3 py-2.5 text-rose-700">
                          {formatMoney(o.warehouse_cost + o.manual_expenses)}
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge
                            tone={o.net_surplus >= 0 ? 'success' : 'danger'}
                          >
                            {formatMoney(o.net_surplus)}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </DataTableBody>
                </DataTable>
              )}
            </Card>
          ) : tab === 'pos' ? (
            <Card title={`Sotuv POS (${filteredPos.length})`}>
              {filteredPos.length === 0 ? (
                <EmptyState title="Filter bo'yicha sotuv topilmadi" />
              ) : (
                <DataTable className="min-w-[820px]">
                  <DataTableHead>
                    <tr>
                      <th className="px-3 py-2.5">Chek</th>
                      <th className="px-3 py-2.5">Sana</th>
                      <th className="px-3 py-2.5">Mijoz</th>
                      <th className="px-3 py-2.5">Mahsulotlar</th>
                      <th className="px-3 py-2.5">To&apos;lov</th>
                      <th className="px-3 py-2.5">Jami</th>
                      <th className="px-3 py-2.5">To&apos;landi</th>
                      <th className="px-3 py-2.5">Qarz</th>
                    </tr>
                  </DataTableHead>
                  <DataTableBody>
                    {filteredPos.map((s) => (
                      <tr key={s.receipt_number}>
                        <td className="px-3 py-2.5 font-semibold">
                          {s.receipt_number}
                        </td>
                        <td className="px-3 py-2.5 text-xs text-[var(--color-muted)]">
                          {formatDateTime(s.created_at)}
                        </td>
                        <td className="px-3 py-2.5">{s.client_name || '—'}</td>
                        <td className="px-3 py-2.5 text-xs text-[var(--color-muted)]">
                          {s.items_summary.join(', ')}
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge
                            tone={
                              s.payment_type === 'nasiya' ? 'warning' : 'info'
                            }
                          >
                            {PAYMENT_LABELS[s.payment_type ?? ''] ??
                              s.payment_type ??
                              '—'}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5">
                          {formatMoney(s.total_amount)}
                        </td>
                        <td className="px-3 py-2.5 text-emerald-700">
                          {formatMoney(s.paid_amount)}
                        </td>
                        <td className="px-3 py-2.5 text-amber-700">
                          {formatMoney(s.debt_amount)}
                        </td>
                      </tr>
                    ))}
                  </DataTableBody>
                </DataTable>
              )}
            </Card>
          ) : (
            <Card title={`Harajat va balans harakatlari (${filteredTx.length})`}>
              {filteredTx.length === 0 ? (
                <EmptyState title="Harakatlar topilmadi" />
              ) : (
                <DataTable>
                  <DataTableHead>
                    <tr>
                      <th className="px-3 py-2.5">Sana</th>
                      <th className="px-3 py-2.5">Turi</th>
                      <th className="px-3 py-2.5">Kategoriya</th>
                      <th className="px-3 py-2.5">Summa</th>
                      <th className="px-3 py-2.5">Izoh</th>
                    </tr>
                  </DataTableHead>
                  <DataTableBody>
                    {filteredTx.map((t) => (
                      <tr key={t.id}>
                        <td className="px-3 py-2.5 text-xs text-[var(--color-muted)]">
                          {formatDateTime(t.created_at)}
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge
                            tone={
                              t.transaction_type === 'balance_in'
                                ? 'success'
                                : 'warning'
                            }
                          >
                            {TX_TYPE_LABELS[t.transaction_type] ??
                              t.transaction_type}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5">{t.category_key}</td>
                        <td
                          className={`px-3 py-2.5 font-semibold ${
                            t.transaction_type === 'balance_in'
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {t.transaction_type === 'balance_in' ? '+' : '-'}
                          {formatMoney(t.amount)}
                        </td>
                        <td className="px-3 py-2.5 text-xs text-[var(--color-muted)]">
                          {t.description || '—'}
                        </td>
                      </tr>
                    ))}
                  </DataTableBody>
                </DataTable>
              )}
            </Card>
          )}
        </>
      )}
    </div>
  )
}
