import { createClientRequestId } from '../utils/id'
import { getOfflineDb, type QueuedMutation } from './db'

export async function enqueueMutation(
  input: Omit<QueuedMutation, 'id' | 'client_request_id' | 'created_at'> & {
    client_request_id?: string
  },
): Promise<QueuedMutation> {
  const db = await getOfflineDb()
  const entry: QueuedMutation = {
    client_request_id: input.client_request_id ?? createClientRequestId(),
    method: input.method,
    path: input.path,
    body: input.body,
    created_at: new Date().toISOString(),
    label: input.label,
  }
  const id = await db.add('queue', entry)
  return { ...entry, id }
}

export async function listQueue(): Promise<QueuedMutation[]> {
  const db = await getOfflineDb()
  return db.getAll('queue')
}

export async function removeFromQueue(id: number): Promise<void> {
  const db = await getOfflineDb()
  await db.delete('queue', id)
}

export async function clearQueue(): Promise<void> {
  const db = await getOfflineDb()
  await db.clear('queue')
}

export async function queueCount(): Promise<number> {
  const db = await getOfflineDb()
  return db.count('queue')
}