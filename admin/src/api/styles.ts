import { apiFormData, apiRequest } from './client'
import type { Style } from '../types'

export async function fetchStyles(activeOnly = false): Promise<Style[]> {
  const q = activeOnly ? '?active_only=true' : ''
  return apiRequest<Style[]>(`/styles${q}`)
}

export async function fetchPublicStyles(): Promise<Style[]> {
  return apiRequest<Style[]>('/styles/public', { skipAuth: true })
}

export async function fetchPublicStyle(id: number): Promise<Style> {
  return apiRequest<Style>(`/styles/public/${id}`, { skipAuth: true })
}

export async function createStyle(data: {
  name: string
  notes?: string
  price_per_sqm?: number
  expense_per_sqm?: number
  images?: File[]
}): Promise<Style> {
  const fd = new FormData()
  fd.append('name', data.name)
  fd.append('notes', data.notes ?? '')
  fd.append('price_per_sqm', String(data.price_per_sqm ?? 0))
  fd.append('expense_per_sqm', String(data.expense_per_sqm ?? 0))
  for (const file of data.images ?? []) {
    fd.append('images', file)
  }
  return apiFormData<Style>('/styles', fd)
}

export async function updateStyle(
  id: number,
  data: {
    name?: string
    notes?: string
    price_per_sqm?: number
    expense_per_sqm?: number
    keep_urls?: string[]
    images?: File[]
  },
): Promise<Style> {
  const fd = new FormData()
  if (data.name != null) fd.append('name', data.name)
  if (data.notes != null) fd.append('notes', data.notes)
  if (data.price_per_sqm != null) {
    fd.append('price_per_sqm', String(data.price_per_sqm))
  }
  if (data.expense_per_sqm != null) {
    fd.append('expense_per_sqm', String(data.expense_per_sqm))
  }
  if (data.keep_urls != null) {
    fd.append('keep_urls', JSON.stringify(data.keep_urls))
  }
  for (const file of data.images ?? []) {
    fd.append('images', file)
  }
  return apiFormData<Style>(`/styles/${id}`, fd, 'PATCH')
}

export async function deleteStyle(id: number): Promise<void> {
  await apiRequest(`/styles/${id}`, { method: 'DELETE' })
}

export interface DesignRequest {
  style_id: number
  house_image_b64: string
  house_mime: string
  width: number
  height: number
}

export interface DesignResponse {
  ok: boolean
  image_b64: string | null
  image_mime: string | null
  text_description: string | null
  error: string | null
  area_sqm: number
  total_price: number | null
  price_per_sqm: number | null
}

export async function generateDesign(data: DesignRequest): Promise<DesignResponse> {
  return apiRequest<DesignResponse>('/styles/public/design', {
    method: 'POST',
    body: data,
    skipAuth: true,
  })
}
