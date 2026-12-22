import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'

export type SnackbarVariant = 'success' | 'error' | 'warning' | 'info'

export interface SnackbarItem {
  id: string
  message: string
  variant: SnackbarVariant
  duration: number
}

type Listener = (items: SnackbarItem[]) => void

const MAX_ITEMS = 4
const DEDUP_WINDOW_MS = 800

let items: SnackbarItem[] = []
const listeners = new Set<Listener>()
const timers = new Map<string, number>()
let lastShown: { key: string; at: number } | null = null
let seq = 0

function emit() {
  const snapshot = [...items]
  listeners.forEach((fn) => fn(snapshot))
}

function dismiss(id: string) {
  const timer = timers.get(id)
  if (timer !== undefined) {
    window.clearTimeout(timer)
    timers.delete(id)
  }
  const next = items.filter((item) => item.id !== id)
  if (next.length !== items.length) {
    items = next
    emit()
  }
}

function show(
  message: string,
  variant: SnackbarVariant = 'info',
  duration?: number,
): string {
  const text = message.trim()
  if (!text) return ''

  const now = Date.now()
  const dedupKey = `${variant}:${text}`
  if (lastShown && lastShown.key === dedupKey && now - lastShown.at < DEDUP_WINDOW_MS) {
    return ''
  }
  lastShown = { key: dedupKey, at: now }

  const id = `sb-${now}-${++seq}`
  const ms = duration ?? (variant === 'error' || variant === 'warning' ? 5500 : 3800)

  items = [...items.slice(-(MAX_ITEMS - 1)), { id, message: text, variant, duration: ms }]
  emit()

  if (ms > 0) {
    const timer = window.setTimeout(() => dismiss(id), ms)
    timers.set(id, timer)
  }

  return id
}

function clear() {
  timers.forEach((t) => window.clearTimeout(t))
  timers.clear()
  items = []
  emit()
}

export const snackbar = {
  show,
  success: (message: string, duration?: number) => show(message, 'success', duration),
  error: (message: string, duration?: number) => show(message, 'error', duration),
  warning: (message: string, duration?: number) => show(message, 'warning', duration),
  info: (message: string, duration?: number) => show(message, 'info', duration),
  dismiss,
  clear,
}

const variantStyles: Record<
  SnackbarVariant,
  {
    container: string
    iconBg: string
    iconColor: string
    bar: string
  }
> = {
  success: {
    container: 'border-emerald-200/90 bg-white text-[var(--color-ink)]',
    iconBg: 'bg-emerald-50',
    iconColor: 'text-emerald-600',
    bar: 'bg-emerald-500',
  },
  error: {
    container: 'border-red-200/90 bg-white text-[var(--color-ink)]',
    iconBg: 'bg-red-50',
    iconColor: 'text-red-600',
    bar: 'bg-red-500',
  },
  warning: {
    container: 'border-amber-200/90 bg-white text-[var(--color-ink)]',
    iconBg: 'bg-amber-50',
    iconColor: 'text-amber-600',
    bar: 'bg-amber-500',
  },
  info: {
    container: 'border-[var(--color-border)] bg-white text-[var(--color-ink)]',
    iconBg: 'bg-[var(--color-surface-muted)]',
    iconColor: 'text-[var(--color-accent)]',
    bar: 'bg-[var(--color-accent)]',
  },
}

function VariantIcon({ variant }: { variant: SnackbarVariant }) {
  if (variant === 'success') {
    return (
      <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path
          d="M5 10.5L8.2 13.7L15 6.8"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  if (variant === 'error') {
    return (
      <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path
          d="M6.5 6.5L13.5 13.5M13.5 6.5L6.5 13.5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    )
  }
  if (variant === 'warning') {
    return (
      <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path
          d="M10 6.2V10.5M10 13.6H10.01"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    )
  }
  return (
    <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M10 9V14M10 6.3H10.01"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function SnackbarViewport() {
  const [list, setList] = useState<SnackbarItem[]>(() => [...items])

  useEffect(() => {
    listeners.add(setList)
    setList([...items])
    return () => {
      listeners.delete(setList)
    }
  }, [])

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed inset-x-3 bottom-20 z-[100] flex flex-col items-center gap-2 md:inset-x-auto md:right-5 md:bottom-5 md:w-[380px] md:items-end"
    >
      <AnimatePresence initial={false}>
        {list.map((item) => {
          const style = variantStyles[item.variant]
          return (
            <motion.div
              key={item.id}
              layout
              role={item.variant === 'error' ? 'alert' : 'status'}
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className={`pointer-events-auto relative w-full overflow-hidden rounded-2xl border shadow-[0_14px_34px_-14px_rgba(15,23,42,0.28)] ${style.container}`}
            >
              <div className="flex items-start gap-3 px-3.5 py-3">
                <span
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${style.iconBg} ${style.iconColor}`}
                >
                  <VariantIcon variant={item.variant} />
                </span>
                <p className="min-w-0 flex-1 pt-0.5 text-sm font-medium leading-snug break-words">
                  {item.message}
                </p>
                <button
                  type="button"
                  onClick={() => dismiss(item.id)}
                  aria-label="Yopish"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--color-muted)] transition hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]"
                >
                  <svg className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path
                      d="M4 4L12 12M12 4L4 12"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </div>
              {item.duration > 0 ? (
                <motion.div
                  initial={{ scaleX: 1 }}
                  animate={{ scaleX: 0 }}
                  transition={{ duration: item.duration / 1000, ease: 'linear' }}
                  style={{ transformOrigin: 'left' }}
                  className={`h-[3px] w-full opacity-75 ${style.bar}`}
                />
              ) : null}
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}
