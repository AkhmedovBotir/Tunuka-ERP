import type { ApiError, AuthTokens } from '../types'

const API_BASE = 'https://api.milliycrm.uz/api/v1'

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

export function extractErrorMessage(err: unknown): string {
  if (err instanceof HttpError) {
    const body = err.body as ApiError
    if (typeof body?.detail === 'string') return body.detail
    if (Array.isArray(body?.detail)) {
      return body.detail.map((d) => d.msg).join(', ')
    }
  }
  if (err instanceof Error) return err.message
  return "Noma'lum xatolik yuz berdi"
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown
  skipAuth?: boolean
  retryOn401?: boolean
  clientRequestId?: string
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
    headers: initHeaders,
    ...rest
  } = options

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
    throw new HttpError(res.status, errBody)
  }

  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

export async function apiFormData<T>(
  path: string,
  formData: FormData,
  method = 'POST',
): Promise<T> {
  const headers = new Headers()
  const token = localStorage.getItem('access_token')
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: formData,
  })

  if (!res.ok) {
    throw new HttpError(res.status, await parseError(res))
  }
  return (await res.json()) as T
}