import {
  Children,
  isValidElement,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react'
import { createPortal } from 'react-dom'

type Option = {
  value: string
  label: string
  disabled?: boolean
}

interface SelectProps extends Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  'children' | 'size'
> {
  label?: string
  children?: ReactNode
  /** Default true — dropdown ichida qidiruv */
  searchable?: boolean
  searchPlaceholder?: string
}

function collectOptions(nodes: ReactNode): Option[] {
  const out: Option[] = []
  Children.forEach(nodes, (child) => {
    if (!isValidElement(child)) return
    const type = child.type
    const isOption =
      type === 'option' ||
      (typeof type === 'string' && type.toLowerCase() === 'option')
    if (!isOption) {
      const nested = (child.props as { children?: ReactNode }).children
      if (nested != null) out.push(...collectOptions(nested))
      return
    }
    const props = child.props as {
      value?: string | number
      disabled?: boolean
      children?: ReactNode
    }
    const label = String(props.children ?? '').trim()
    const value =
      props.value !== undefined && props.value !== null
        ? String(props.value)
        : label
    out.push({ value, label, disabled: Boolean(props.disabled) })
  })
  return out
}

function norm(s: string): string {
  return s.toLocaleLowerCase('uz').normalize('NFKD')
}

type MenuPos = { top: number; left: number; width: number; maxHeight: number }

export function Select({
  label,
  className = '',
  children,
  searchable = true,
  searchPlaceholder = 'Qidirish...',
  value,
  defaultValue,
  onChange,
  disabled,
  required,
  name,
  id,
  ...rest
}: SelectProps) {
  const reactId = useId()
  const listId = `${reactId}-listbox`
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  const options = useMemo(() => collectOptions(children), [children])

  const isControlled = value !== undefined
  const [inner, setInner] = useState(String(defaultValue ?? ''))
  const current = isControlled ? String(value ?? '') : inner

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)
  const [pos, setPos] = useState<MenuPos | null>(null)

  const selected = options.find((o) => o.value === current)
  const displayLabel = selected?.label || 'Tanlang...'

  const filtered = useMemo(() => {
    const q = norm(query.trim())
    if (!q) return options
    return options.filter((o) => norm(o.label).includes(q) || norm(o.value).includes(q))
  }, [options, query])

  function emit(next: string) {
    if (!isControlled) setInner(next)
    if (!onChange) return
    const synthetic = {
      target: { value: next, name: name ?? '' },
      currentTarget: { value: next, name: name ?? '' },
    } as unknown as ChangeEvent<HTMLSelectElement>
    onChange(synthetic)
  }

  function updatePos() {
    const el = triggerRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const gap = 6
    const pad = 8
    const spaceBelow = window.innerHeight - r.bottom - gap - 12
    const spaceAbove = r.top - gap - 12
    const preferBelow = spaceBelow >= 180 || spaceBelow >= spaceAbove
    const maxHeight = Math.min(280, Math.max(140, preferBelow ? spaceBelow : spaceAbove))
    const top = preferBelow ? r.bottom + gap : Math.max(8, r.top - gap - maxHeight)
    const width = Math.min(r.width, window.innerWidth - pad * 2)
    const left = Math.min(
      Math.max(pad, r.left),
      window.innerWidth - width - pad,
    )
    setPos({
      top,
      left,
      width,
      maxHeight,
    })
  }

  useLayoutEffect(() => {
    if (!open) return
    updatePos()
    const onScroll = () => updatePos()
    window.addEventListener('resize', updatePos)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('resize', updatePos)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open, filtered.length])

  useEffect(() => {
    if (!open) return
    setQuery('')
    const t = window.setTimeout(() => searchRef.current?.focus(), 0)
    return () => window.clearTimeout(t)
  }, [open])

  useEffect(() => {
    if (!open) return
    const idx = filtered.findIndex((o) => o.value === current && !o.disabled)
    setActiveIdx(idx >= 0 ? idx : 0)
  }, [open, filtered, current])

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node
      if (triggerRef.current?.contains(t)) return
      if (menuRef.current?.contains(t)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  function pick(opt: Option) {
    if (opt.disabled) return
    emit(opt.value)
    setOpen(false)
    triggerRef.current?.focus()
  }

  function onTriggerKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      setOpen(true)
    }
  }

  function onMenuKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIdx((i) => {
        let n = i
        for (let step = 0; step < filtered.length; step++) {
          n = (n + 1) % filtered.length
          if (!filtered[n]?.disabled) return n
        }
        return i
      })
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIdx((i) => {
        let n = i
        for (let step = 0; step < filtered.length; step++) {
          n = (n - 1 + filtered.length) % filtered.length
          if (!filtered[n]?.disabled) return n
        }
        return i
      })
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const opt = filtered[activeIdx]
      if (opt) pick(opt)
    }
  }

  const triggerId = id ?? (name ? `${name}-select` : undefined)

  return (
    <label className="block space-y-1.5">
      {label && (
        <span className="block text-[13px] font-medium text-[var(--color-ink)]">
          {label}
        </span>
      )}

      {/* Forma validatsiyasi uchun yashirin native select */}
      <select
        tabIndex={-1}
        aria-hidden
        className="sr-only"
        name={name}
        required={required}
        disabled={disabled}
        value={current}
        onChange={() => {}}
        {...rest}
      >
        {options.map((o) => (
          <option key={`native-${o.value}`} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>

      <button
        ref={triggerRef}
        type="button"
        id={triggerId}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => {
          if (disabled) return
          setOpen((v) => !v)
        }}
        onKeyDown={onTriggerKeyDown}
        className={`flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-[var(--color-border)] bg-white px-3 text-left text-sm text-[var(--color-ink)] shadow-[0_1px_2px_rgba(1,43,96,0.03)] outline-none transition hover:border-[var(--color-border-strong)] focus:border-[var(--color-accent)] focus:ring-3 focus:ring-[var(--color-accent-soft)] disabled:cursor-not-allowed disabled:bg-[var(--color-surface-muted)] disabled:opacity-60 ${
          open ? 'border-[var(--color-accent)] ring-3 ring-[var(--color-accent-soft)]' : ''
        } ${className}`}
      >
        <span
          className={`min-w-0 truncate ${
            selected ? '' : 'text-[var(--color-muted)]'
          }`}
        >
          {displayLabel}
        </span>
        <svg
          className={`size-4 shrink-0 text-[var(--color-muted)] transition ${
            open ? 'rotate-180' : ''
          }`}
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={menuRef}
            id={listId}
            role="listbox"
            aria-label={label || 'Tanlov'}
            style={{
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              width: pos.width,
              maxHeight: pos.maxHeight,
              zIndex: 80,
            }}
            className="flex flex-col overflow-hidden rounded-xl border border-[var(--color-border)] bg-white shadow-lg shadow-black/10"
            onKeyDown={onMenuKeyDown}
          >
            {searchable ? (
              <div className="shrink-0 border-b border-[var(--color-border)] p-2">
                <div className="relative">
                  <svg
                    className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-[var(--color-muted)]"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    aria-hidden
                  >
                    <path
                      fillRule="evenodd"
                      d="M9 3.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM2 9a7 7 0 1112.452 4.391l3.328 3.329a.75.75 0 11-1.06 1.06l-3.329-3.328A7 7 0 012 9z"
                      clipRule="evenodd"
                    />
                  </svg>
                  <input
                    ref={searchRef}
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value)
                      setActiveIdx(0)
                    }}
                    placeholder={searchPlaceholder}
                    className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface,white)] py-2 pr-3 pl-8 text-sm outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-soft)]"
                    aria-autocomplete="list"
                    aria-controls={listId}
                  />
                </div>
              </div>
            ) : null}

            <ul className="min-h-0 flex-1 overflow-y-auto py-1" role="presentation">
              {filtered.length === 0 ? (
                <li className="px-3 py-2.5 text-sm text-[var(--color-muted)]">
                  Topilmadi
                </li>
              ) : (
                filtered.map((opt, i) => {
                  const active = i === activeIdx
                  const isSelected = opt.value === current
                  return (
                    <li key={`${opt.value}-${i}`} role="presentation">
                      <button
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={opt.disabled}
                        onMouseEnter={() => setActiveIdx(i)}
                        onClick={() => pick(opt)}
                        className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-40 ${
                          active
                            ? 'bg-[var(--color-accent-soft)] text-[var(--color-ink)]'
                            : 'text-[var(--color-ink)] hover:bg-[var(--color-primary-soft)]'
                        } ${isSelected ? 'font-semibold' : ''}`}
                      >
                        <span className="min-w-0 truncate">{opt.label}</span>
                        {isSelected ? (
                          <svg
                            className="size-4 shrink-0 text-[var(--color-accent)]"
                            viewBox="0 0 20 20"
                            fill="currentColor"
                            aria-hidden
                          >
                            <path
                              fillRule="evenodd"
                              d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z"
                              clipRule="evenodd"
                            />
                          </svg>
                        ) : null}
                      </button>
                    </li>
                  )
                })
              )}
            </ul>
          </div>,
          document.body,
        )}
    </label>
  )
}
