import { useOfflineQueue } from '../offline/useOffline'
import { Button } from './ui/Button'

export function OfflineBadge() {
  const { online, count, syncing, sync, lastSync } = useOfflineQueue()

  if (online && count === 0) return null

  return (
    <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-950">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
        <p>
          {!online
            ? "Oflayn rejim — ma'lumotlar navbatda saqlanmoqda"
            : 'Navbatda saqlangan yozuvlar sinxronlanmoqda yoki kutmoqda'}
          {count > 0 && (
            <span className="ml-2 font-semibold">({count} ta)</span>
          )}
        </p>
        <div className="flex items-center gap-2">
          {lastSync && lastSync.failed > 0 && (
            <span className="font-medium text-amber-800">
              {lastSync.failed} ta xato
            </span>
          )}
          <Button
            size="sm"
            variant="secondary"
            loading={syncing}
            disabled={!online || count === 0}
            onClick={() => void sync()}
          >
            Navbatni sinxronlash
          </Button>
        </div>
      </div>
    </div>
  )
}