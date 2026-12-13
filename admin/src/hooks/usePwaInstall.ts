import { useEffect, useState } from 'react'
import {
  getPwaSnapshot,
  runNativePwaInstall,
  subscribePwa,
} from '../utils/pwaPrompt'

function checkIos(): boolean {
  if (typeof navigator === 'undefined') return false
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
}

export function usePwaInstall() {
  const [snap, setSnap] = useState(getPwaSnapshot)
  const [installing, setInstalling] = useState(false)
  const isIos = checkIos()

  useEffect(() => {
    setSnap(getPwaSnapshot())
    return subscribePwa(() => setSnap(getPwaSnapshot()))
  }, [])

  async function triggerInstall(): Promise<
    'accepted' | 'dismissed' | 'unavailable'
  > {
    setInstalling(true)
    try {
      return await runNativePwaInstall()
    } finally {
      setInstalling(false)
    }
  }

  return {
    isInstalled: snap.isInstalled,
    isIos,
    canPromptNative: snap.deferredPrompt != null,
    installing,
    triggerInstall,
  }
}
