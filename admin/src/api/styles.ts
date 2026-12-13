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
  images?: File[]
}): Promise<Style> {
  const fd = new FormData()
  fd.append('name', data.name)
  fd.append('notes', data.notes ?? '')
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
    keep_urls?: string[]
    images?: File[]
  },
): Promise<Style> {
  const fd = new FormData()
  if (data.name != null) fd.append('name', data.name)
  if (data.notes != null) fd.append('notes', data.notes)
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
