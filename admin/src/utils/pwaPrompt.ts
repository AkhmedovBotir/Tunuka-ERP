export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

type Listener = () => void

let deferredPrompt: BeforeInstallPromptEvent | null = null
let installed =
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone ===
      true)

const listeners = new Set<Listener>()

function notify() {
  listeners.forEach((fn) => fn())
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferredPrompt = e as BeforeInstallPromptEvent
    notify()
  })

  window.addEventListener('appinstalled', () => {
    installed = true
    deferredPrompt = null
    notify()
  })

  const mq = window.matchMedia('(display-mode: standalone)')
  mq.addEventListener?.('change', (e) => {
    if (e.matches) {
      installed = true
      deferredPrompt = null
      notify()
    }
  })
}

export function subscribePwa(fn: Listener): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function getPwaSnapshot() {
  return {
    deferredPrompt,
    isInstalled: installed,
  }
}

export async function runNativePwaInstall(): Promise<
  'accepted' | 'dismissed' | 'unavailable'
> {
  if (!deferredPrompt) return 'unavailable'
  const promptEvent = deferredPrompt
  await promptEvent.prompt()
  const choice = await promptEvent.userChoice
  if (choice.outcome === 'accepted') {
    installed = true
    deferredPrompt = null
    notify()
  }
  return choice.outcome
}
