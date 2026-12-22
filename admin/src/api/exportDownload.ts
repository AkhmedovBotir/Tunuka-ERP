import { snackbar } from '../components/ui/Snackbar'
import { clearTokens, extractErrorMessage, HttpError } from './client'

const API_BASE = 'http://localhost:8080/api/v1'

async function refreshAccessToken(): Promise<string | null> {
  const refresh = localStorage.getItem('refresh_token')
  if (!refresh) return null
  try {
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refresh }),
    })
    if (!res.ok) {
      clearTokens()
      return null
    }
    const data = (await res.json()) as {
      access_token: string
      refresh_token: string
    }
    localStorage.setItem('access_token', data.access_token)
    localStorage.setItem('refresh_token', data.refresh_token)
    return data.access_token
  } catch {
    return null
  }
}

function filenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback
  const m = /filename\*?=(?:UTF-8''|")?([^\";]+)"?/i.exec(header)
  if (!m?.[1]) return fallback
  try {
    return decodeURIComponent(m[1].trim())
  } catch {
    return m[1].trim()
  }
}

/**
 * Download a backend Excel (or any file) export with auth + loading-friendly API.
 */
export async function downloadExport(
  path: string,
  params?: Record<string, string | number | boolean | null | undefined>,
  fallbackName = 'export.xlsx',
): Promise<void> {
  const q = new URLSearchParams()
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v == null || v === '') continue
      q.set(k, String(v))
    }
  }
  const suffix = q.toString() ? `?${q}` : ''
  const url = `${API_BASE}${path}${suffix}`

  async function doFetch(token: string | null): Promise<Response> {
    const headers = new Headers()
    if (token) headers.set('Authorization', `Bearer ${token}`)
    return fetch(url, { method: 'GET', headers })
  }

  let token = localStorage.getItem('access_token')
  let res = await doFetch(token)
  if (res.status === 401) {
    token = await refreshAccessToken()
    if (!token) throw new HttpError(401, { detail: 'Unauthorized' })
    res = await doFetch(token)
  }

  if (!res.ok) {
    let body: unknown
    try {
      body = await res.json()
    } catch {
      body = { detail: res.statusText }
    }
    const errMsg = extractErrorMessage(new HttpError(res.status, body))
    snackbar.error(errMsg)
    throw new HttpError(res.status, body, errMsg)
  }

  const blob = await res.blob()
  const name = filenameFromDisposition(
    res.headers.get('Content-Disposition'),
    fallbackName,
  )
  const objectUrl = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = objectUrl
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(objectUrl)
  snackbar.success('Fayl yuklab olindi')
}
