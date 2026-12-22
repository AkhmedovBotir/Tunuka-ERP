import { apiRequest } from './client'
import type { FinanceSplitRule, FinanceTransaction } from '../types'
import type { AllocationLine } from './orders'

export interface ApiSplitRule {
  id: number
  category_key: string
  category_label: string
  percentage: number
  is_active: boolean
  sort_order?: number
}

function mapRule(r: ApiSplitRule): FinanceSplitRule {
  return {
    id: r.id,
    category_key: r.category_key,
    label: r.category_label,
    percent: Number(r.percentage),
    is_active: r.is_active,
  }
}

export async function fetchSplitRules(): Promise<FinanceSplitRule[]> {
  const rows = await apiRequest<ApiSplitRule[]>('/finance/split-rules')
  return rows.map(mapRule)
}

export async function updateSplitRules(
  rules: Array<{
    id?: number
    category_key: string
    label: string
    percent: number
    is_active: boolean
    sort_order?: number
  }>,
): Promise<FinanceSplitRule[]> {
  const rows = await apiRequest<ApiSplitRule[]>('/finance/split-rules', {
    method: 'PUT',
    body: {
      rules: rules.map((r) => ({
        category_key: r.category_key,
        label: r.label,
        category_label: r.label,
        percent: r.percent,
        percentage: r.percent,
        is_active: r.is_active,
        sort_order: r.sort_order,
      })),
    },
  })
  return rows.map(mapRule)
}

export async function previewSplit(amount: number): Promise<
  Array<{ label: string; percent: number; amount: number; category_key?: string }>
> {
  const res = await apiRequest<{
    amount: number
    splits: Array<{
      category_key: string
      label?: string
      percent?: number
      amount: number
    }>
  }>('/finance/split-preview', {
    method: 'POST',
    body: { amount },
  })
  return res.splits.map((s) => ({
    category_key: s.category_key,
    label: s.label ?? s.category_key,
    percent: Number(s.percent ?? 0),
    amount: Number(s.amount),
  }))
}

export async function fetchTransactions(params?: {
  date_from?: string
  date_to?: string
  type?: string
}): Promise<FinanceTransaction[]> {
  const q = new URLSearchParams()
  if (params?.date_from) q.set('date_from', params.date_from)
  if (params?.date_to) q.set('date_to', params.date_to)
  if (params?.type) q.set('type', params.type)
  const suffix = q.toString() ? `?${q}` : ''
  const rows = await apiRequest<
    Array<{
      id: number
      transaction_type: string
      category_key: string | null
      amount: number
      description: string | null
      created_at: string
    }>
  >(`/finance/transactions${suffix}`)
  return rows.map((r) => ({
    id: r.id,
    transaction_type: r.transaction_type as 'inflow' | 'outflow',
    category: r.category_key ?? '',
    amount: Number(r.amount),
    description: r.description,
    created_at: r.created_at,
  }))
}

export async function createTransaction(data: {
  transaction_type: 'inflow' | 'outflow'
  category: string
  amount: number
  description?: string
}): Promise<FinanceTransaction> {
  const row = await apiRequest<{
    id: number
    transaction_type: string
    category_key: string | null
    amount: number
    description: string | null
    created_at: string
  }>('/finance/transactions', {
    method: 'POST',
    body: {
      transaction_type: data.transaction_type,
      category_key: data.category,
      amount: data.amount,
      description: data.description,
    },
  })
  return {
    id: row.id,
    transaction_type: row.transaction_type as 'inflow' | 'outflow',
    category: row.category_key ?? '',
    amount: Number(row.amount),
    description: row.description,
    created_at: row.created_at,
  }
}

export async function fetchFinanceReport(params: {
  period?: 'day' | 'month' | 'range'
  date_from?: string
  date_to?: string
}): Promise<Record<string, number | Record<string, number>>> {
  const q = new URLSearchParams()
  if (params.date_from) q.set('from_date', params.date_from)
  if (params.date_to) q.set('to_date', params.date_to)
  const suffix = q.toString() ? `?${q}` : ''
  return apiRequest(`/finance/reports/summary${suffix}`)
}

export async function fetchUnallocatedPayments(): Promise<
  Array<{
    id: number
    amount: number
    order_id: number | null
    client_id: number | null
    payment_kind: string
    created_at: string
  }>
> {
  return apiRequest('/finance/payments/unallocated')
}

export async function allocatePayment(
  paymentId: number,
  allocations: AllocationLine[],
): Promise<unknown> {
  return apiRequest(`/finance/payments/${paymentId}/allocate`, {
    method: 'POST',
    body: { allocations },
  })
}

export interface FinanceBalanceSummary {
  orders_paid_total: number
  orders_warehouse_cost: number
  orders_manual_expenses: number
  orders_surplus: number
  pos_paid_total: number
  manual_in_total: number
  manual_out_total: number
  current_balance: number
}

export interface OrderFinanceDetail {
  order: {
    id: number
    order_number: string
    client_id: number | null
    client_name: string | null
    client_phone: string | null
    status: string
    total_amount: number
    advance_amount: number
    paid_amount: number
    debt_amount: number
  }
  payments: Array<{
    id: number
    amount: number
    payment_method: string
    payment_kind: string
    notes: string | null
    created_at: string
  }>
  warehouse_items: Array<{
    id: number
    item_name: string
    unit: string
    total_qty: number
    unit_price: number
    total_amount: number
    receipt_number: string | null
    created_at: string
  }>
  warehouse_total: number
  expenses: Array<{
    id: number
    amount: number
    category_key: string
    description: string | null
    created_at: string
  }>
  expenses_total: number
  total_cost: number
  net_surplus: number
  expected_surplus: number
}

export type FinanceStatsPeriod = 'today' | 'week' | 'month' | 'all'

export interface FinanceStatsResponse {
  period: FinanceStatsPeriod
  balance: FinanceBalanceSummary
  orders_count: number
  orders_total_amount: number
  orders_paid_amount: number
  orders_debt_amount: number
  orders_warehouse_cost: number
  orders_manual_expenses: number
  orders_surplus: number
  pos_sales_count: number
  pos_total_amount: number
  pos_paid_amount: number
  pos_debt_amount: number
  manual_in_amount: number
  manual_out_amount: number
  expenses_by_category: Array<{
    category_key: string
    transaction_type: string
    count: number
    amount: number
  }>
}

export interface FinanceOrderSummaryRow {
  id: number
  order_number: string
  client_name: string | null
  client_phone: string | null
  status: string
  created_at: string
  total_amount: number
  advance_amount: number
  paid_amount: number
  debt_amount: number
  warehouse_cost: number
  manual_expenses: number
  total_cost: number
  net_surplus: number
}

export interface FinancePosSaleRow {
  receipt_number: string
  created_at: string
  client_name: string | null
  payment_type: string | null
  items_summary: string[]
  items_count: number
  total_amount: number
  paid_amount: number
  debt_amount: number
}

export interface FinanceOrdersSummaryResponse {
  orders: FinanceOrderSummaryRow[]
  orders_totals: {
    count: number
    total_amount: number
    paid_amount: number
    debt_amount: number
    warehouse_cost: number
    manual_expenses: number
    total_cost: number
    net_surplus: number
  }
  pos_sales: FinancePosSaleRow[]
  pos_totals: {
    count: number
    total_amount: number
    paid_amount: number
    debt_amount: number
  }
}

export interface CashflowEntry {
  id: number
  transaction_type: string
  amount: number
  category_key: string | null
  description: string | null
  created_at: string
}

export interface FinanceCashflowResponse {
  balance: FinanceBalanceSummary
  in_entries: CashflowEntry[]
  out_entries: CashflowEntry[]
}

export async function fetchOrderFinance(
  orderId: number,
): Promise<OrderFinanceDetail> {
  return apiRequest<OrderFinanceDetail>(`/finance/orders/${orderId}`)
}

export async function createOrderExpense(
  orderId: number,
  body: { amount: number; category_key: string; description?: string },
): Promise<CashflowEntry> {
  return apiRequest<CashflowEntry>(`/finance/orders/${orderId}/expenses`, {
    method: 'POST',
    body,
  })
}

export async function deleteFinanceTransaction(txId: number): Promise<void> {
  await apiRequest(`/finance/transactions/${txId}`, { method: 'DELETE' })
}

export async function fetchFinanceStats(
  period: FinanceStatsPeriod = 'all',
): Promise<FinanceStatsResponse> {
  return apiRequest<FinanceStatsResponse>(`/finance/stats?period=${period}`)
}

export async function fetchFinanceOrdersSummary(): Promise<FinanceOrdersSummaryResponse> {
  return apiRequest<FinanceOrdersSummaryResponse>('/finance/orders-summary')
}

export async function fetchFinanceCashflow(): Promise<FinanceCashflowResponse> {
  return apiRequest<FinanceCashflowResponse>('/finance/cashflow')
}

export async function createCashflowEntry(body: {
  entry_type: 'in' | 'out'
  amount: number
  category_key: string
  description?: string
}): Promise<CashflowEntry> {
  return apiRequest<CashflowEntry>('/finance/cashflow', {
    method: 'POST',
    body,
  })
}
