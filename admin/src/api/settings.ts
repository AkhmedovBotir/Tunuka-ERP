import { apiFormData, apiRequest } from './client'
import type { ReceiptSettings, User } from '../types'

export interface SystemPrinter {
  name: string
  port: string
  status: string
}

export async function fetchSystemPrinters(): Promise<SystemPrinter[]> {
  return apiRequest<SystemPrinter[]>('/settings/printers')
}

export async function fetchSystemPrintersSilent(): Promise<SystemPrinter[]> {
  return apiRequest<SystemPrinter[]>('/settings/printers', { silent: true })
}

export interface ThermalReceiptPayload {
  company: string
  address?: string
  phone?: string
  receipt_number: string
  date?: string
  client_name?: string
  client_phone?: string
  brigade_name?: string
  footer?: string
  items: Array<{
    name: string
    qty: number
    unit: string
    unit_price: number
    total: number
  }>
  total_amount: number
  paid_amount: number
  debt_amount: number
}

export async function printReceiptToPrinter(data: {
  printer_name?: string
  receipt_width_mm?: number
  receipt?: ThermalReceiptPayload
  text?: string
}): Promise<{ ok: boolean; printer_name: string; message: string }> {
  return apiRequest('/settings/print-receipt', {
    method: 'POST',
    body: data,
  })
}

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

export async function fetchReceiptSettingsSilent(): Promise<ReceiptSettings> {
  return apiRequest<ReceiptSettings>('/settings/receipt', { silent: true })
}

export async function wipeBusinessData(confirmation: string): Promise<{
  ok: boolean
  message: string
  deleted: Record<string, number>
}> {
  return apiRequest('/settings/wipe-data', {
    method: 'POST',
    body: { confirmation },
  })
}

export async function updateReceiptSettings(
  data: Partial<ReceiptSettings>,
): Promise<ReceiptSettings> {
  return apiRequest<ReceiptSettings>('/settings/receipt', {
    method: 'PUT',
    body: data,
  })
}

export interface LandingStatItem {
  value: number
  suffix: string
  label: string
}

export interface LandingTeamMember {
  name: string
  role: string
  exp: string
  bio: string
}

export interface LandingHeroSlide {
  image_url: string
  badge: string
  title: string
  subtitle: string
}

export interface LandingSettings {
  company_name: string
  phone: string
  address: string
  instagram: string
  telegram: string
  hero_badge: string
  hero_title: string
  hero_subtitle: string
  hero_slides: LandingHeroSlide[]
  stats: LandingStatItem[]
  team: LandingTeamMember[]
}

export async function uploadLandingImage(file: File): Promise<{ url: string }> {
  const fd = new FormData()
  fd.append('file', file)
  return apiFormData<{ url: string }>('/settings/landing/upload', fd, 'POST', {
    successMessage: 'Rasm yuklandi',
  })
}

export async function fetchLandingSettings(): Promise<LandingSettings> {
  return apiRequest<LandingSettings>('/settings/landing/public')
}

export interface ApiKeyItem {
  id: number
  name: string
  key_prefix: string
  api_key?: string | null
  scopes: string[]
  is_active: boolean
  last_used_at: string | null
  revoked_at: string | null
  created_at: string
}

export interface ApiKeyCreated extends ApiKeyItem {
  api_key: string
}

export async function fetchApiKeys(): Promise<ApiKeyItem[]> {
  return apiRequest<ApiKeyItem[]>('/settings/api-keys')
}

export async function createApiKey(data: {
  name: string
  scopes?: string[]
}): Promise<ApiKeyCreated> {
  return apiRequest<ApiKeyCreated>('/settings/api-keys', {
    method: 'POST',
    body: data,
    successMessage: 'Yangi API kalit yaratildi',
  })
}

export async function revokeApiKey(id: number, permanent = false): Promise<void> {
  await apiRequest(`/settings/api-keys/${id}${permanent ? '?permanent=true' : ''}`, {
    method: 'DELETE',
    successMessage: permanent ? "API kalit o'chirildi" : 'API kalit bekor qilindi',
  })
}

export interface BotAiSettings {
  telegram_configured: boolean
  telegram_token_masked: string
  telegram_bot_active: boolean
  telegram_bot_username: string | null
  openai_configured: boolean
  openai_key_masked: string
  openai_active: boolean
  openai_status_message?: string | null
}

export interface BotAiTestResult {
  telegram_ok: boolean
  telegram_username: string | null
  telegram_message: string
  openai_ok: boolean
  openai_message: string
}

export async function fetchBotAiSettings(): Promise<BotAiSettings> {
  return apiRequest<BotAiSettings>('/settings/bot-ai')
}

export async function updateBotAiSettings(data: {
  telegram_bot_token?: string
  openai_api_key?: string
}): Promise<BotAiSettings> {
  return apiRequest<BotAiSettings>('/settings/bot-ai', {
    method: 'PUT',
    body: data,
    successMessage: 'Bot va OpenAI sozlamalari saqlandi',
  })
}

export async function testBotAiSettings(): Promise<BotAiTestResult> {
  return apiRequest<BotAiTestResult>('/settings/bot-ai/test', {
    method: 'POST',
    silent: true,
  })
}

export async function updateLandingSettings(
  data: LandingSettings,
): Promise<LandingSettings> {
  return apiRequest<LandingSettings>('/settings/landing', {
    method: 'PUT',
    body: data,
    successMessage: 'Landing ma’lumotlari saqlandi',
  })
}