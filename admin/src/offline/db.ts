import { openDB, type DBSchema, type IDBPDatabase } from 'idb'

export interface QueuedMutation {
  id?: number
  client_request_id: string
  method: string
  path: string
  body: unknown
  created_at: string
  label: string
}

interface TunikaOfflineDB extends DBSchema {
  queue: {
    key: number
    value: QueuedMutation
    indexes: { 'by-client-id': string }
  }
}

const DB_NAME = 'tunika-offline'
const DB_VERSION = 1

let dbPromise: Promise<IDBPDatabase<TunikaOfflineDB>> | null = null

export function getOfflineDb() {
  if (!dbPromise) {
    dbPromise = openDB<TunikaOfflineDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const store = db.createObjectStore('queue', {
          keyPath: 'id',
          autoIncrement: true,
        })
        store.createIndex('by-client-id', 'client_request_id', { unique: true })
      },
    })
  }
  return dbPromise
}