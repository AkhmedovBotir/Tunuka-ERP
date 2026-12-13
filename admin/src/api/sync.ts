import { apiRequest } from './client'
import type { SyncBatchRequest, SyncBatchResult } from '../types'

export async function syncBatch(
  requests: SyncBatchRequest[],
): Promise<{ results: SyncBatchResult[] }> {
  return apiRequest('/sync/batch', {
    method: 'POST',
    body: { requests },
  })
}