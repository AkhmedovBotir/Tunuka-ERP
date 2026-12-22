export type UserRole = 'admin' | 'warehouse' | 'brigadier'

export interface User {
  id: number
  full_name: string
  phone: string | null
  username: string
  role: UserRole
  brigade_id: number | null
  is_active: boolean
}

export interface AuthTokens {
  access_token: string
  refresh_token: string
  token_type: string
}

export interface LoginResponse extends AuthTokens {
  user: User
}

export type OrderStatus =
  | 'new_measurement'
  | 'advance_paid'
  | 'cutting_in_warehouse'
  | 'installing'
  | 'completed'
  | 'debt_pending'

export interface Client {
  id: number
  full_name: string
  phone: string
  address: string | null
  source: string
  notes: string | null
  total_debt?: number
  created_at: string
}

export interface Order {
  id: number
  order_number: string
  client_id: number
  client?: Client
  client_name?: string | null
  client_phone?: string | null
  client_address?: string | null
  assigned_brigade_id: number | null
  assigned_brigade?: Brigade | null
  brigade_name?: string | null
  external_brigade_name: string | null
  external_brigade_leader: string | null
  external_brigade_phone: string | null
  awaiting_external_brigade?: boolean
  status: OrderStatus
  style_name: string | null
  style_reference_url: string | null
  measurement_input_m: number | null
  measurements_summary: string | null
  tunika_meter_m?: number | null
  scheduled_start_date: string | null
  target_completion_date: string | null
  completed_at: string | null
  total_amount: number
  advance_amount: number
  paid_amount: number
  debt_amount: number
  notes: string | null
  created_at: string
  updated_at: string
}

export interface BrigadeActiveOrder {
  id: number
  order_number: string
  status: string
  style_name: string | null
  scheduled_start_date: string | null
  target_completion_date: string | null
  client_name: string | null
}

export interface OrderPhoto {
  id: number
  order_id: number
  stage: 'before' | 'after' | 'style_ref'
  file_url: string
  caption: string | null
  created_at: string
}

export interface Brigade {
  id: number
  name: string
  leader_name: string
  phone: string
  is_active: boolean
  notes: string | null
  active_orders_count?: number
  busy_until?: string | null
  free_from?: string | null
  is_busy?: boolean
  members?: BrigadeMember[]
}

export interface BrigadeMember {
  id: number
  brigade_id: number
  full_name: string
  phone: string
  role_title: string
  is_active: boolean
}

export interface ProductCategory {
  id: number
  key: string
  name: string
  description: string | null
  sort_order: number
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface Style {
  id: number
  name: string
  image_url: string | null
  image_urls: string[]
  notes: string | null
  price_per_sqm: number
  expense_per_sqm: number
  is_active: boolean
  created_at: string
  updated_at: string
}

export function styleImageList(style: Pick<Style, 'image_urls' | 'image_url'>): string[] {
  const urls = style.image_urls?.length ? style.image_urls : (style.image_url ? [style.image_url] : [])
  // Prepend API base URL for relative upload paths
  const API_BASE = 'https://api.tunikagroup.uz'
  return urls.map(url => url.startsWith('/uploads/') ? `${API_BASE}${url}` : url)
}

/** @deprecated use ProductCategory.key string */
export type WarehouseItemCategory = string

export interface WarehouseItem {
  id: number
  name: string
  category: string
  tonika_type: string | null
  thickness_mm: number | null
  color: string | null
  factory_name: string | null
  unit: string
  default_width_m: number
  cost_price: number
  sell_price: number
  purchase_type: string
  stock_qty: number
  min_stock_alert: number
  is_active: boolean
  updated_at: string
}

export interface Supplier {
  id: number
  name: string
  phone: string | null
  created_at: string
  updated_at: string
}

export interface StockMovement {
  id: number
  movement_type: string
  item_id: number
  item?: WarehouseItem
  order_id: number | null
  client_id: number | null
  supplier_id?: number | null
  figure_or_cut_spec: string | null
  dimensions_text: string | null
  input_qty: number
  waste_qty: number
  total_qty: number
  unit_price: number
  total_amount: number
  paid_amount: number
  debt_amount: number
  payment_type: string
  receipt_number: string
  notes: string | null
  created_at: string
}

export interface AreaCalculationResult {
  raw_area_m2: number
  waste_area_m2: number
  waste_percent: number
  total_deduct_m2: number
}

export interface DashboardStats {
  today_revenue: number
  today_advances: number
  total_debt: number
  today_cut_m2: number
  low_stock_count: number
  assigned_jobs_today: number
  pending_sync_count?: number
}

export interface FinanceSplitRule {
  id: number
  category_key: string
  label: string
  percent: number
  is_active: boolean
}

export interface FinanceTransaction {
  id: number
  transaction_type: 'inflow' | 'outflow'
  category: string
  amount: number
  description: string | null
  created_at: string
}

export interface ReceiptSettings {
  company_name: string
  company_address: string
  company_phone: string
  receipt_prefix: string
  footer_note: string
  /** Tunika rulon eni (metr), default 1.25 */
  tunika_meter_m: string
  /** Tunika 1 birlik narxi (so'm) */
  tunika_price: string
  /** Termal chek eni (mm): 58, 78, 80 yoki custom */
  receipt_width_mm: string
  /** Chop etishda tanlanadigan printer eslatmasi */
  printer_name: string
}

export interface NakladnoyData {
  receipt_number: string
  date: string
  client_name: string
  client_phone?: string
  brigade_name?: string
  items: Array<{
    name: string
    dimensions?: string
    qty: number
    unit: string
    unit_price: number
    total: number
  }>
  total_amount: number
  paid_amount: number
  debt_amount: number
  notes?: string
}

export interface SyncBatchRequest {
  client_request_id: string
  method: string
  path: string
  body: unknown
}

export interface SyncBatchResult {
  client_request_id: string
  success: boolean
  error?: string
  data?: unknown
}

export interface ApiError {
  detail: string | { msg: string }[]
}