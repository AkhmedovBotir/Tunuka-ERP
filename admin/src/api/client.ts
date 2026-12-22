import { snackbar } from '../components/ui/Snackbar'
import type { ApiError, AuthTokens } from '../types'

const API_BASE = 'https://api.tunikagroup.uz/api/v1'

export class HttpError extends Error {
  status: number
  body: ApiError | unknown

  constructor(status: number, body: unknown, message?: string) {
    super(message ?? `HTTP ${status}`)
    this.status = status
    this.body = body
  }
}

let refreshPromise: Promise<string | null> | null = null

function getStoredTokens(): AuthTokens | null {
  const access = localStorage.getItem('access_token')
  const refresh = localStorage.getItem('refresh_token')
  if (!access || !refresh) return null
  return { access_token: access, refresh_token: refresh, token_type: 'bearer' }
}

export function storeTokens(tokens: AuthTokens): void {
  localStorage.setItem('access_token', tokens.access_token)
  localStorage.setItem('refresh_token', tokens.refresh_token)
}

export function clearTokens(): void {
  localStorage.removeItem('access_token')
  localStorage.removeItem('refresh_token')
}

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise

  refreshPromise = (async () => {
    const tokens = getStoredTokens()
    if (!tokens?.refresh_token) return null
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: tokens.refresh_token }),
      })
      if (!res.ok) {
        clearTokens()
        return null
      }
      const data = (await res.json()) as AuthTokens
      storeTokens(data)
      return data.access_token
    } catch {
      return null
    } finally {
      refreshPromise = null
    }
  })()

  return refreshPromise
}

export function isNetworkError(err: unknown): boolean {
  return err instanceof TypeError && err.message.includes('fetch')
}

async function parseError(res: Response): Promise<unknown> {
  try {
    return await res.json()
  } catch {
    return { detail: res.statusText }
  }
}

function translateErrorText(raw: string, status?: number): string {
  const s = raw.trim()
  const lower = s.toLowerCase()
  if (lower === 'invalid credentials') return "Login yoki parol noto'g'ri"
  if (lower === 'not authenticated' || lower === 'unauthorized') return "Avval tizimga kiring"
  if (lower === 'forbidden') return "Bu amalni bajarish uchun ruxsat yo'q"
  if (lower === 'not found') return "So'ralgan ma'lumot topilmadi"
  if (lower === 'internal server error') return "Serverda ichki xatolik yuz berdi"
  if (lower === 'field required') return "Majburiy maydon to'ldirilmagan"
  if (lower.includes('valid number') || lower.includes('valid integer') || lower.includes('valid decimal')) {
    return "Raqam noto'g'ri formatda kiritilgan"
  }
  if (lower.includes('greater than or equal to')) return "Kiritilgan qiymat ruxsat etilgan minimumdan kichik"
  if (lower.includes('greater than')) return "Qiymat noldan katta bo'lishi kerak"
  if (lower.includes('failed to fetch') || lower.includes('networkerror')) {
    return "Server bilan aloqa uzildi. Internet yoki server holatini tekshiring"
  }
  if (s) return s
  if (status === 400) return "So'rov ma'lumotlari noto'g'ri"
  if (status === 401) return "Sessiya tugagan, qayta kiring"
  if (status === 403) return "Bu amal uchun ruxsatingiz yo'q"
  if (status === 404) return "Ma'lumot topilmadi"
  if (status === 409) return "Bunday ma'lumot allaqachon mavjud"
  if (status === 422) return "Kiritilgan ma'lumotlar formati noto'g'ri"
  if (status && status >= 500) return "Serverda xatolik yuz berdi"
  return "Noma'lum xatolik yuz berdi"
}

export function extractErrorMessage(err: unknown): string {
  if (err instanceof HttpError) {
    const body = err.body as ApiError & { message?: string; msg?: string }
    if (typeof body?.detail === 'string' && body.detail.trim()) {
      return translateErrorText(body.detail, err.status)
    }
    if (Array.isArray(body?.detail)) {
      const joined = body.detail
        .map((d) => (d.msg ? translateErrorText(d.msg, err.status) : ''))
        .filter(Boolean)
        .join(', ')
      if (joined) return joined
    }
    if (typeof body?.message === 'string' && body.message.trim()) {
      return translateErrorText(body.message, err.status)
    }
    if (typeof body?.msg === 'string' && body.msg.trim()) {
      return translateErrorText(body.msg, err.status)
    }
    return translateErrorText('', err.status)
  }
  if (err instanceof Error) return translateErrorText(err.message)
  return "Noma'lum xatolik yuz berdi"
}

function extractBackendSuccessMessage(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null
  const record = data as Record<string, unknown>
  for (const key of ['message', 'msg', 'detail']) {
    const val = record[key]
    if (typeof val === 'string' && val.trim()) return val.trim()
  }
  return null
}

function defaultMutationMessage(method: string, path: string): string | null {
  if (path.startsWith('/auth/refresh')) return null
  if (path.startsWith('/auth/login')) return 'Tizimga muvaffaqiyatli kirildi'
  const m = method.toUpperCase()
  if (m === 'DELETE') return "Muvaffaqiyatli o'chirildi"
  if (m === 'PUT' || m === 'PATCH') return "O'zgarishlar saqlandi"
  if (m === 'POST') return 'Muvaffaqiyatli saqlandi'
  return null
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown
  skipAuth?: boolean
  retryOn401?: boolean
  clientRequestId?: string
  silent?: boolean
  successMessage?: string
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const {
    body,
    skipAuth = false,
    retryOn401 = true,
    clientRequestId,
    silent = false,
    successMessage,
    headers: initHeaders,
    ...rest
  } = options

  const method = (rest.method ?? 'GET').toUpperCase()

  const headers = new Headers(initHeaders)
  if (body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  if (clientRequestId) {
    headers.set('X-Client-Request-Id', clientRequestId)
  }
  if (!skipAuth) {
    const token = localStorage.getItem('access_token')
    if (token) headers.set('Authorization', `Bearer ${token}`)
  }

  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...rest,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch (e) {
    if (!silent) {
      snackbar.error(
        isNetworkError(e)
          ? "Server bilan aloqa uzildi. Internetni tekshiring."
          : extractErrorMessage(e),
      )
    }
    throw e
  }

  if (res.status === 401 && retryOn401 && !skipAuth) {
    const newToken = await refreshAccessToken()
    if (newToken) {
      return apiRequest<T>(path, { ...options, retryOn401: false })
    }
    clearTokens()
    window.dispatchEvent(new Event('auth:logout'))
  }

  if (!res.ok) {
    const errBody = await parseError(res)
    const httpErr = new HttpError(res.status, errBody)
    if (!silent) {
      snackbar.error(extractErrorMessage(httpErr))
    }
    throw httpErr
  }

  if (res.status === 204) {
    if (!silent) {
      const msg = successMessage ?? defaultMutationMessage(method, path)
      if (msg) snackbar.success(msg)
    }
    return undefined as T
  }

  const data = (await res.json()) as T
  if (!silent) {
    const backendMsg = extractBackendSuccessMessage(data)
    const msg =
      successMessage ??
      backendMsg ??
      (method !== 'GET' && method !== 'HEAD'
        ? defaultMutationMessage(method, path)
        : null)
    if (msg) snackbar.success(msg)
  }
  return data
}

export async function apiFormData<T>(
  path: string,
  formData: FormData,
  method = 'POST',
  options?: { silent?: boolean; successMessage?: string },
): Promise<T> {
  const silent = options?.silent ?? false
  const headers = new Headers()
  const token = localStorage.getItem('access_token')
  if (token) headers.set('Authorization', `Bearer ${token}`)

  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: formData,
    })
  } catch (e) {
    if (!silent) {
      snackbar.error(
        isNetworkError(e)
          ? "Server bilan aloqa uzildi. Internetni tekshiring."
          : extractErrorMessage(e),
      )
    }
    throw e
  }

  if (!res.ok) {
    const httpErr = new HttpError(res.status, await parseError(res))
    if (!silent) {
      snackbar.error(extractErrorMessage(httpErr))
    }
    throw httpErr
  }

  const data = (await res.json()) as T
  if (!silent) {
    const msg =
      options?.successMessage ??
      extractBackendSuccessMessage(data) ??
      defaultMutationMessage(method, path)
    if (msg) snackbar.success(msg)
  }
  return data
}