import { apiRequest } from './client'
import type { DashboardStats } from '../types'

export async function fetchDashboard(): Promise<DashboardStats> {
  return apiRequest<DashboardStats>('/dashboard')
}