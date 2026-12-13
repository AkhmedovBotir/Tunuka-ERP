import { apiRequest } from './client'
import type { FinanceBalanceSummary } from './finance'

export interface FullStatsFilters {
  from_date?: string
  to_date?: string
  order_status?: string
  payment_type?: string
}

export interface FullStatsResponse {
  balance: FinanceBalanceSummary
  summary: {
    orders_count: number
    orders_total: number
    orders_paid: number
    orders_debt: number
    orders_warehouse_cost: number
    orders_manual_expenses: number
    orders_surplus: number
    pos_count: number
    pos_total: number
    pos_paid: number
    pos_debt: number
    warehouse_in_total: number
    low_stock_count: number
    clients_count: number
    brigades_count: number
    balance_in_total: number
    balance_out_total: number
  }
  orders_by_status: Array<{
    status: string
    count: number
    total_amount: number
    paid_amount: number
    debt_amount: number
  }>
  top_items: Array<{
    item_name: string
    unit: string
    total_qty: number
    total_amount: number
  }>
  expenses_by_category: Array<{
    category_key: string
    transaction_type: string
    count: number
    amount: number
  }>
  orders: Array<{
    id: number
    order_number: string
    created_at: string
    client_name: string | null
    client_phone: string | null
    brigade_name: string | null
    status: string
    total_amount: number
    advance_amount: number
    paid_amount: number
    debt_amount: number
    warehouse_cost: number
    manual_expenses: number
    net_surplus: number
  }>
  pos_sales: Array<{
    receipt_number: string
    created_at: string
    client_name: string | null
    payment_type: string | null
    items_summary: string[]
    total_amount: number
    paid_amount: number
    debt_amount: number
  }>
  transactions: Array<{
    id: number
    created_at: string
    transaction_type: string
    category_key: string
    amount: number
    description: string | null
  }>
}

export async function fetchFullStats(
  filters: FullStatsFilters = {},
): Promise<FullStatsResponse> {
  const q = new URLSearchParams()
  if (filters.from_date) q.set('from_date', filters.from_date)
  if (filters.to_date) q.set('to_date', filters.to_date)
  if (filters.order_status) q.set('order_status', filters.order_status)
  if (filters.payment_type) q.set('payment_type', filters.payment_type)
  const suffix = q.toString() ? `?${q.toString()}` : ''
  return apiRequest<FullStatsResponse>(`/stats/overview${suffix}`)
}
