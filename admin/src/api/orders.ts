import { apiRequest, apiFormData } from './client'
import type { Client, Order, OrderPhoto, OrderStatus } from '../types'
import type { ApiRequestOptions } from './client'

export interface DebtRecord {
  id: number
  client_id: number
  order_id: number | null
  original_amount: number
  remaining_amount: number
  is_paid_off: boolean
  notes: string | null
  created_at: string
  client_name?: string | null
  client_phone?: string | null
  order_number?: string | null
}

export interface AllocationLine {
  category_key: string
  amount: number
}

export async function fetchOrders(params?: {
  status?: OrderStatus
  search?: string
  phone?: string
  awaiting_external?: boolean
  limit?: number
}): Promise<Order[]> {
  const q = new URLSearchParams()
  if (params?.status) q.set('status_filter', params.status)
  if (params?.search) q.set('search', params.search)
  if (params?.phone) q.set('phone', params.phone)
  if (params?.awaiting_external) q.set('awaiting_external', 'true')
  if (params?.limit != null) q.set('limit', String(params.limit))
  const suffix = q.toString() ? `?${q}` : ''
  return apiRequest<Order[]>(`/orders${suffix}`)
}

export async function fetchOrder(id: number): Promise<Order> {
  return apiRequest<Order>(`/orders/${id}`)
}

export async function createOrder(
  data: Partial<Order> & { client_id: number },
  opts?: Pick<ApiRequestOptions, 'clientRequestId'>,
): Promise<Order> {
  return apiRequest<Order>('/orders', {
    method: 'POST',
    body: data,
    ...opts,
  })
}

export async function updateOrder(
  id: number,
  data: Partial<Order>,
): Promise<Order> {
  return apiRequest<Order>(`/orders/${id}`, {
    method: 'PATCH',
    body: data,
  })
}

export async function deleteOrder(id: number): Promise<void> {
  await apiRequest(`/orders/${id}`, { method: 'DELETE' })
}

export async function reassignBrigade(
  orderId: number,
  to_brigade_id: number,
  reason: string,
): Promise<Order> {
  return apiRequest<Order>(`/orders/${orderId}/reassign-brigade`, {
    method: 'POST',
    body: { to_brigade_id, reason },
  })
}

export async function fetchOrderPhotos(orderId: number): Promise<OrderPhoto[]> {
  return apiRequest<OrderPhoto[]>(`/orders/${orderId}/photos`)
}

export async function uploadOrderPhoto(
  orderId: number,
  stage: OrderPhoto['stage'],
  file: File,
  caption?: string,
): Promise<OrderPhoto> {
  const fd = new FormData()
  fd.append('stage', stage)
  fd.append('file', file)
  if (caption) fd.append('caption', caption)
  return apiFormData<OrderPhoto>(`/orders/${orderId}/photos`, fd)
}

export async function fetchClients(search?: string): Promise<Client[]> {
  const q = new URLSearchParams()
  if (search?.trim()) q.set('search', search.trim())
  const suffix = q.toString() ? `?${q}` : ''
  return apiRequest<Client[]>(`/clients${suffix}`)
}

export async function createClient(data: Partial<Client>): Promise<Client> {
  return apiRequest<Client>('/clients', { method: 'POST', body: data })
}

export async function updateClient(
  id: number,
  data: Partial<Client>,
): Promise<Client> {
  return apiRequest<Client>(`/clients/${id}`, {
    method: 'PATCH',
    body: data,
  })
}

export async function deleteClient(id: number): Promise<void> {
  await apiRequest(`/clients/${id}`, { method: 'DELETE' })
}

export async function fetchDebts(): Promise<DebtRecord[]> {
  return apiRequest<DebtRecord[]>('/debts?unpaid_only=true')
}

export async function recordDebtPayment(data: {
  debt_id: number
  amount: number
  payment_method?: string
  allocations?: AllocationLine[]
}): Promise<unknown> {
  return apiRequest(`/debts/${data.debt_id}/repay`, {
    method: 'POST',
    body: {
      amount: data.amount,
      payment_method: data.payment_method ?? 'cash',
      allocations: data.allocations ?? [],
    },
  })
}

export interface OrderPayment {
  id: number
  client_id: number | null
  order_id: number | null
  stock_movement_id: number | null
  amount: number
  payment_method: string
  payment_kind: string
  notes: string | null
  created_at: string
}

export async function fetchOrderPayments(orderId: number): Promise<OrderPayment[]> {
  return apiRequest<OrderPayment[]>(`/payments?order_id=${orderId}&limit=100`)
}

export async function fetchClientPayments(clientId: number): Promise<OrderPayment[]> {
  return apiRequest<OrderPayment[]>(`/payments?client_id=${clientId}&limit=100`)
}

export async function createPayment(data: {
  client_id?: number | null
  order_id?: number | null
  amount: number
  payment_kind?: string
  payment_method?: string
  notes?: string
  allocations?: AllocationLine[]
}): Promise<OrderPayment> {
  return apiRequest<OrderPayment>('/payments', {
    method: 'POST',
    body: {
      ...data,
      payment_kind: data.payment_kind ?? 'payment',
      payment_method: data.payment_method ?? 'cash',
      allocations: data.allocations ?? [],
    },
  })
}
