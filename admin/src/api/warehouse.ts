import { apiRequest } from './client'
import type {
  AreaCalculationResult,
  StockMovement,
  Supplier,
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
  supplier_id?: number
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
  /** Kirimda chiqim (sotuv) narxini yangilash */
  sell_price?: number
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

export async function updateStockMovement(
  id: number,
  data: {
    item_id?: number
    supplier_id?: number
    input_qty?: number
    total_qty?: number
    unit_price?: number
    total_amount?: number
    sell_price?: number
    notes?: string | null
  },
): Promise<StockMovement> {
  return apiRequest<StockMovement>(`/warehouse/movements/${id}`, {
    method: 'PATCH',
    body: data,
  })
}

export async function deleteStockMovement(id: number): Promise<void> {
  await apiRequest(`/warehouse/movements/${id}`, { method: 'DELETE' })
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
  supplier_id?: number
  limit?: number
}): Promise<StockMovement[]> {
  const q = new URLSearchParams()
  if (params?.date_from) q.set('date_from', params.date_from)
  if (params?.date_to) q.set('date_to', params.date_to)
  if (params?.movement_type) q.set('movement_type', params.movement_type)
  if (params?.supplier_id != null) q.set('supplier_id', String(params.supplier_id))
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

export interface WarehouseStatsBalance {
  orders_paid_total: number
  orders_warehouse_cost: number
  orders_manual_expenses: number
  orders_surplus: number
  pos_paid_total: number
  manual_in_total: number
  manual_out_total: number
  current_balance: number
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
    order_advance_total?: number
    open_debt_total: number
    open_debt_count: number
    debt_repaid_period: number
    low_stock_count: number
    active_items: number
    balance_in_total?: number
    balance_out_total?: number
  }
  balance?: WarehouseStatsBalance | null
  by_movement_type: WarehouseStatsBucket[]
  by_payment_type: WarehouseStatsBucket[]
  top_items_out: WarehouseStatsItemRow[]
  low_stock_items: WarehouseStatsItemRow[]
  stock_items: WarehouseStatsItemRow[]
  open_debts: WarehouseStatsDebtRow[]
}

export async function fetchWarehouseStats(params?: {
  period?: WarehouseStatsPeriod
  date_from?: string
  date_to?: string
}): Promise<WarehouseStats> {
  const q = new URLSearchParams()
  const period = params?.period ?? 'today'
  if (params?.date_from || params?.date_to) {
    if (params.date_from) q.set('date_from', params.date_from)
    if (params.date_to) q.set('date_to', params.date_to)
  } else {
    q.set('period', period)
  }
  return apiRequest<WarehouseStats>(`/warehouse/stats?${q.toString()}`)
}

export async function fetchSuppliers(): Promise<Supplier[]> {
  return apiRequest<Supplier[]>('/warehouse/suppliers')
}

export async function createSupplier(data: {
  name: string
  phone?: string | null
}): Promise<Supplier> {
  return apiRequest<Supplier>('/warehouse/suppliers', {
    method: 'POST',
    body: data,
  })
}

export async function updateSupplier(
  id: number,
  data: { name?: string; phone?: string | null },
): Promise<Supplier> {
  return apiRequest<Supplier>(`/warehouse/suppliers/${id}`, {
    method: 'PATCH',
    body: data,
  })
}

export async function deleteSupplier(id: number): Promise<void> {
  await apiRequest(`/warehouse/suppliers/${id}`, { method: 'DELETE' })
}

export interface SupplierDebt {
  id: number
  supplier_id: number
  supplier_name: string | null
  supplier_phone: string | null
  stock_movement_id: number | null
  receipt_number: string | null
  item_name: string | null
  original_amount: number
  remaining_amount: number
  is_paid_off: boolean
  notes: string | null
  created_at: string
  last_payment_at: string | null
}

export interface SupplierDebtPayment {
  id: number
  amount: number
  payment_method: string
  payment_kind: string
  notes: string | null
  created_at: string
}

export async function fetchSupplierDebts(
  unpaidOnly = true,
): Promise<SupplierDebt[]> {
  return apiRequest<SupplierDebt[]>(
    `/warehouse/supplier-debts?unpaid_only=${unpaidOnly}`,
  )
}

export async function fetchSupplierDebtPayments(
  debtId: number,
): Promise<SupplierDebtPayment[]> {
  return apiRequest<SupplierDebtPayment[]>(
    `/warehouse/supplier-debts/${debtId}/payments`,
  )
}

export async function repaySupplierDebt(data: {
  debt_id: number
  amount: number
  payment_method?: string
  notes?: string
}): Promise<SupplierDebtPayment> {
  return apiRequest<SupplierDebtPayment>(
    `/warehouse/supplier-debts/${data.debt_id}/repay`,
    {
      method: 'POST',
      body: {
        amount: data.amount,
        payment_method: data.payment_method ?? 'cash',
        notes: data.notes,
      },
    },
  )
}

export interface MaterialRequestLine {
  id: number
  item_id: number
  item_name: string | null
  item_unit: string | null
  qty: number
  unit_price: number
  line_total: number
  returned_qty?: number
  returnable_qty?: number
}

export interface MaterialRequest {
  id: number
  order_id: number
  order_number: string | null
  client_name: string | null
  client_phone: string | null
  assigned_brigade_id: number | null
  brigade_name: string | null
  scheduled_start_date: string | null
  target_completion_date: string | null
  status: 'pending' | 'confirmed' | 'cancelled' | 'returned' | string
  notes: string | null
  receipt_number: string | null
  created_at: string
  confirmed_at: string | null
  lines: MaterialRequestLine[]
  total_amount: number
  returned_amount?: number
  order_total_amount?: number | null
}

export async function createMaterialRequest(data: {
  order_id: number
  notes?: string
  lines: Array<{ item_id: number; qty: number; unit_price?: number }>
}): Promise<MaterialRequest> {
  return apiRequest<MaterialRequest>('/warehouse/material-requests', {
    method: 'POST',
    body: data,
  })
}

export async function updateMaterialRequest(
  id: number,
  data: {
    notes?: string | null
    lines: Array<{ item_id: number; qty: number; unit_price?: number }>
  },
): Promise<MaterialRequest> {
  return apiRequest<MaterialRequest>(`/warehouse/material-requests/${id}`, {
    method: 'PATCH',
    body: data,
  })
}

export async function fetchMaterialRequests(params?: {
  status?: string
  order_id?: number
  limit?: number
}): Promise<MaterialRequest[]> {
  const q = new URLSearchParams()
  if (params?.status) q.set('status_filter', params.status)
  if (params?.order_id != null) q.set('order_id', String(params.order_id))
  if (params?.limit != null) q.set('limit', String(params.limit))
  const suffix = q.toString() ? `?${q}` : ''
  return apiRequest<MaterialRequest[]>(`/warehouse/material-requests${suffix}`)
}

export async function confirmMaterialRequest(
  id: number,
): Promise<MaterialRequest> {
  return apiRequest<MaterialRequest>(
    `/warehouse/material-requests/${id}/confirm`,
    { method: 'POST' },
  )
}

export async function cancelMaterialRequest(
  id: number,
): Promise<MaterialRequest> {
  return apiRequest<MaterialRequest>(
    `/warehouse/material-requests/${id}/cancel`,
    { method: 'POST' },
  )
}

export async function returnMaterialRequest(
  id: number,
  data: {
    lines: Array<{ item_id: number; qty: number; unit_price?: number }>
    notes?: string
  },
): Promise<MaterialRequest> {
  return apiRequest<MaterialRequest>(
    `/warehouse/material-requests/${id}/return`,
    { method: 'POST', body: data },
  )
}