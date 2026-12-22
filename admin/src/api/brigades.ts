import { apiRequest } from './client'
import type { Brigade, BrigadeActiveOrder, BrigadeMember } from '../types'

export async function fetchBrigades(): Promise<Brigade[]> {
  return apiRequest<Brigade[]>('/brigades')
}

export async function fetchBrigade(id: number): Promise<Brigade> {
  return apiRequest<Brigade>(`/brigades/${id}`)
}

export async function createBrigade(data: {
  name: string
  leader_name?: string | null
  phone?: string | null
  notes?: string | null
  is_active?: boolean
  members?: Array<{
    full_name: string
    phone?: string | null
    role_title?: string | null
  }>
}): Promise<Brigade> {
  return apiRequest<Brigade>('/brigades', { method: 'POST', body: data })
}

export async function updateBrigade(
  id: number,
  data: Partial<Brigade>,
): Promise<Brigade> {
  return apiRequest<Brigade>(`/brigades/${id}`, {
    method: 'PATCH',
    body: data,
  })
}

export async function deleteBrigade(id: number): Promise<void> {
  await apiRequest(`/brigades/${id}`, { method: 'DELETE' })
}

export async function fetchBrigadeMembers(
  brigadeId: number,
): Promise<BrigadeMember[]> {
  return apiRequest<BrigadeMember[]>(`/brigades/${brigadeId}/members`)
}

export async function addBrigadeMember(
  brigadeId: number,
  data: Partial<BrigadeMember>,
): Promise<BrigadeMember> {
  return apiRequest<BrigadeMember>(`/brigades/${brigadeId}/members`, {
    method: 'POST',
    body: data,
  })
}

export async function updateBrigadeMember(
  brigadeId: number,
  memberId: number,
  data: Partial<BrigadeMember>,
): Promise<BrigadeMember> {
  return apiRequest<BrigadeMember>(
    `/brigades/${brigadeId}/members/${memberId}`,
    { method: 'PATCH', body: data },
  )
}

export async function deleteBrigadeMember(
  brigadeId: number,
  memberId: number,
): Promise<void> {
  await apiRequest(`/brigades/${brigadeId}/members/${memberId}`, {
    method: 'DELETE',
  })
}

export async function fetchBrigadeKpi(brigadeId: number): Promise<{
  completed_orders: number
  total_area_m2: number
  revenue: number
  issues_count: number
}> {
  return apiRequest(`/brigades/${brigadeId}/kpi`)
}

export async function fetchBrigadeActiveOrders(
  brigadeId: number,
): Promise<BrigadeActiveOrder[]> {
  return apiRequest<BrigadeActiveOrder[]>(
    `/brigades/${brigadeId}/active-orders`,
  )
}
