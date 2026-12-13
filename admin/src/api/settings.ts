import { apiRequest } from './client'
import type { ReceiptSettings, User } from '../types'

export async function fetchUsers(): Promise<User[]> {
  return apiRequest<User[]>('/settings/users')
}

export async function createUser(data: {
  full_name: string
  username: string
  password: string
  role: User['role']
  phone?: string
  brigade_id?: number | null
}): Promise<User> {
  return apiRequest<User>('/settings/users', { method: 'POST', body: data })
}

export async function updateUser(
  id: number,
  data: Partial<User> & { password?: string },
): Promise<User> {
  return apiRequest<User>(`/settings/users/${id}`, {
    method: 'PATCH',
    body: data,
  })
}

export async function fetchReceiptSettings(): Promise<ReceiptSettings> {
  return apiRequest<ReceiptSettings>('/settings/receipt')
}

export async function updateReceiptSettings(
  data: Partial<ReceiptSettings>,
): Promise<ReceiptSettings> {
  return apiRequest<ReceiptSettings>('/settings/receipt', {
    method: 'PUT',
    body: data,
  })
}