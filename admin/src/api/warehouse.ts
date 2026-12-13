import { apiRequest } from './client'
import type {
  AreaCalculationResult,
  StockMovement,
  WarehouseItem,
} from '../types'
import type { ApiRequestOptions } from './client'

export async function fetchWarehouseItems(): Promise<WarehouseItem[]> {
  return apiRequest<WarehouseItem[]>('/warehouse/items')
}

export async function createWarehouseItem(
  data: Partial<WarehouseItem>,
  opts?: Pick<ApiRequestOptions, 'clientRequestId'>,
): Promise<WarehouseItem> {
  return apiRequest<WarehouseItem>('/warehouse/items', {
    method: 'POST',
    body: data,
    ...opts,
  })
}

export async function updateWarehouseItem(
  id: number,
  data: Partial<WarehouseItem>,
): Promise<WarehouseItem> {
  return apiRequest<WarehouseItem>(`/warehouse/items/${id}`, {
    method: 'PATCH',
    body: data,
  })
}

export async function deleteWarehouseItem(id: number): Promise<void> {
  await apiRequest(`/warehouse/items/${id}`, { method: 'DELETE' })
}

export interface CalculateAreaInput {
  item_id?: number
  length_m?: number
  width_m?: number
  raw_area_m2?: number
  fold_allowance_percent?: number
  cutting_waste_percent?: number
}

export async function calculateArea(
  data: CalculateAreaInput,
): Promise<AreaCalculationResult> {
  return apiRequest<AreaCalculationResult>('/warehouse/calculate-area', {
    method: 'POST',
    body: data,
  })
}

export interface CreateMovementInput {
  movement_type: string
  item_id: number
  client_id?: number
  order_id?: number
  figure_or_cut_spec?: string
  dimensions_text?: string
  input_qty: number
  waste_qty?: number
  total_qty: number
  unit_price: number
  total_amount: number
  paid_amount: number
  debt_amount?: number
  payment_type: string
  notes?: string
  client_request_id?: string
}

export async function createStockMovement(
  data: CreateMovementInput,
  opts?: Pick<ApiRequestOptions, 'clientRequestId'>,
): Promise<StockMovement> {
  return apiRequest<StockMovement>('/warehouse/movements', {
    method: 'POST',
    body: data,
    ...opts,
  })
}

export interface OrderStockOutLineInput {
  item_id: number
  qty: number
  unit_price: number
  line_total?: number | null
}

export interface OrderStockOutResult {
  receipt_number: string
  order_id: number
  total_amount: number
  paid_amount: number
  debt_amount: number
  payment_type: string
  movements: StockMovement[]
}

export async function createOrderStockOut(
  data: {
    order_id: number
    lines: OrderStockOutLineInput[]
    total_amount?: number | null
    payment_type?: string
    paid_amount?: number | null
    notes?: string
  },
  opts?: Pick<ApiRequestOptions, 'clientRequestId'>,
): Promise<OrderStockOutResult> {
  return apiRequest<OrderStockOutResult>('/warehouse/movements/out-order', {
    method: 'POST',
    body: data,
    ...opts,
  })
}

export interface DirectSaleResult {
  receipt_number: string
  total_amount: number
  paid_amount: number
  debt_amount: number
  customer_name: string | null
  customer_phone: string | null
  payment_type: string
  movements: StockMovement[]
}

export async function createDirectSale(
  data: {
    lines: OrderStockOutLineInput[]
    customer_name?: string
    customer_phone?: string
    payment_type?: string
    paid_amount?: number | null
    total_amount?: number | null
    notes?: string
  },
  opts?: Pick<ApiRequestOptions, 'clientRequestId'>,
): Promise<DirectSaleResult> {
  return apiRequest<DirectSaleResult>('/warehouse/movements/direct-sale', {
    method: 'POST',
    body: data,
    ...opts,
  })
}

export async function fetchStockMovements(params?: {
  date_from?: string
  date_to?: string
  movement_type?: string
  limit?: number
}): Promise<StockMovement[]> {
  const q = new URLSearchParams()
  if (params?.date_from) q.set('date_from', params.date_from)
  if (params?.date_to) q.set('date_to', params.date_to)
  if (params?.movement_type) q.set('movement_type', params.movement_type)
  if (params?.limit != null) q.set('limit', String(params.limit))
  const suffix = q.toString() ? `?${q}` : ''
  return apiRequest<StockMovement[]>(`/warehouse/movements${suffix}`)
}

export type WarehouseStatsPeriod = 'today' | 'week' | 'month' | 'all'

export interface WarehouseStatsBucket {
  key: string
  label: string
  count: number
  qty: number
  total_amount: number
  paid_amount: number
  debt_amount: number
}

export interface WarehouseStatsItemRow {
  item_id: number
  name: string
  unit: string
  category: string
  qty_out: number
  amount_out: number
  stock_qty: number
  min_stock_alert: number
  is_low: boolean
}

export interface WarehouseStatsDebtRow {
  id: number
  client_id: number
  client_name: string | null
  client_phone: string | null
  order_number: string | null
  original_amount: number
  remaining_amount: number
  notes: string | null
  created_at: string
}

export interface WarehouseStats {
  period: WarehouseStatsPeriod | string
  date_from: string | null
  date_to: string | null
  overview: {
    receipt_count: number
    movement_count: number
    stock_in_qty: number
    stock_in_amount: number
    order_out_qty: number
    order_out_amount: number
    pos_qty: number
    pos_amount: number
    total_sales_amount: number
    paid_amount: number
    debt_amount: number
    open_debt_total: number
    open_debt_count: number
    debt_repaid_period: number
    low_stock_count: number
    active_items: number
  }
  by_movement_type: WarehouseStatsBucket[]
  by_payment_type: WarehouseStatsBucket[]
  top_items_out: WarehouseStatsItemRow[]
  low_stock_items: WarehouseStatsItemRow[]
  open_debts: WarehouseStatsDebtRow[]
}

export async function fetchWarehouseStats(
  period: WarehouseStatsPeriod = 'today',
): Promise<WarehouseStats> {
  return apiRequest<WarehouseStats>(`/warehouse/stats?period=${period}`)
}