import { useCallback, useEffect, useState } from 'react'
import { isNetworkError } from '../api/client'
import { createClientRequestId } from '../utils/id'
import { enqueueMutation } from './queue'
import { queueCount } from './queue'
import { runOfflineSync, type SyncSummary } from './syncService'

export function useNetworkOnline() {
  const [online, setOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  )

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  return online
}

export function useOfflineQueue() {
  const [count, setCount] = useState(0)
  const [syncing, setSyncing] = useState(false)
  const [lastSync, setLastSync] = useState<SyncSummary | null>(null)
  const online = useNetworkOnline()

  const refreshCount = useCallback(async () => {
    setCount(await queueCount())
  }, [])

  useEffect(() => {
    void refreshCount()
    const handler = () => void refreshCount()
    window.addEventListener('offline:enqueued', handler)
    window.addEventListener('offline:synced', handler)
    return () => {
      window.removeEventListener('offline:enqueued', handler)
      window.removeEventListener('offline:synced', handler)
    }
  }, [refreshCount])

  useEffect(() => {
    if (online && count > 0) {
      void sync()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online])

  async function sync() {
    setSyncing(true)
    try {
      const summary = await runOfflineSync()
      setLastSync(summary)
      await refreshCount()
    } finally {
      setSyncing(false)
    }
  }

  return { count, syncing, lastSync, online, sync, refreshCount }
}

export async function withOfflineQueue<T>(
  label: string,
  path: string,
  method: string,
  body: unknown,
  executor: (clientRequestId: string) => Promise<T>,
): Promise<T | { queued: true; client_request_id: string }> {
  const clientRequestId = createClientRequestId()
  try {
    return await executor(clientRequestId)
  } catch (e) {
    if (isNetworkError(e) || !navigator.onLine) {
      await enqueueMutation({
        label,
        path,
        method,
        body,
        client_request_id: clientRequestId,
      })
      window.dispatchEvent(new Event('offline:enqueued'))
      return { queued: true, client_request_id: clientRequestId }
    }
    throw e
  }
}