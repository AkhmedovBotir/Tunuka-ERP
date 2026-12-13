import { syncBatch } from '../api/sync'
import { listQueue, removeFromQueue } from './queue'

export interface SyncSummary {
  success: number
  failed: number
  errors: Array<{ client_request_id: string; error: string }>
}

export async function runOfflineSync(): Promise<SyncSummary> {
  const pending = await listQueue()
  if (pending.length === 0) {
    return { success: 0, failed: 0, errors: [] }
  }

  const { results } = await syncBatch(
    pending.map((p) => ({
      client_request_id: p.client_request_id,
      method: p.method,
      path: p.path,
      body: p.body,
    })),
  )

  let success = 0
  let failed = 0
  const errors: SyncSummary['errors'] = []

  for (const result of results) {
    const row = pending.find(
      (p) => p.client_request_id === result.client_request_id,
    )
    if (result.success) {
      success++
      if (row?.id != null) await removeFromQueue(row.id)
    } else {
      failed++
      errors.push({
        client_request_id: result.client_request_id,
        error: result.error ?? 'Sinxronlash xatosi',
      })
    }
  }

  window.dispatchEvent(new Event('offline:synced'))
  return { success, failed, errors }
}