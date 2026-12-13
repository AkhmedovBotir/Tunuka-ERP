import { apiRequest } from './client'
import type { ProductCategory } from '../types'

export async function fetchCategories(activeOnly = false): Promise<ProductCategory[]> {
  const q = activeOnly ? '?active_only=true' : ''
  return apiRequest<ProductCategory[]>(`/categories${q}`)
}

export async function createCategory(data: {
  name: string
}): Promise<ProductCategory> {
  return apiRequest<ProductCategory>('/categories', {
    method: 'POST',
    body: data,
  })
}

export async function updateCategory(
  id: number,
  data: { name: string },
): Promise<ProductCategory> {
  return apiRequest<ProductCategory>(`/categories/${id}`, {
    method: 'PATCH',
    body: data,
  })
}

export async function deleteCategory(id: number): Promise<void> {
  await apiRequest(`/categories/${id}`, { method: 'DELETE' })
}
