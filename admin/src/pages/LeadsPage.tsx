import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { extractErrorMessage } from '../api/client'
import {
  deleteOrder,
  fetchClients,
  fetchOrders,
  updateClient,
} from '../api/orders'
import { useAuth } from '../auth/AuthContext'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import {
  DataTable,
  DataTableBody,
  DataTableHead,
} from '../components/ui/DataTable'
import { EmptyState } from '../components/ui/EmptyState'
import { Modal } from '../components/ui/Modal'
import { PageHeader } from '../components/ui/PageHeader'
import { Spinner } from '../components/ui/Spinner'
import { snackbar } from '../components/ui/Snackbar'
import { Textarea } from '../components/ui/Textarea'
import { formatDateTime } from '../utils/format'
import { CreateOrderModal, OrderMaterialRequestModal } from './OrdersPage'
import type { Client, Order } from '../types'

const TARGET_SOURCES = new Set([
  'target',
  'yuboraman',
  'instagram',
  'facebook',
  'telegram',
  'ads',
  'social',
])

type ViewMode = 'table' | 'kanban'
type LeadStage = 'new' | 'contacted' | 'qualified' | 'won' | 'rejected'

const STAGES: {
  key: LeadStage
  label: string
  tone: 'default' | 'info' | 'warning' | 'success' | 'danger'
  dot: string
  bg: string
}[] = [
  {
    key: 'new',
    label: 'Yangi',
    tone: 'default',
    dot: 'bg-sky-500',
    bg: 'border-sky-200/80 bg-sky-50/40',
  },
  {
    key: 'contacted',
    label: "Bog'lanildi",
    tone: 'warning',
    dot: 'bg-amber-500',
    bg: 'border-amber-200/80 bg-amber-50/40',
  },
  {
    key: 'qualified',
    label: "O'lchovga yozildi",
    tone: 'info',
    dot: 'bg-indigo-500',
    bg: 'border-indigo-200/80 bg-indigo-50/40',
  },
  {
    key: 'won',
    label: 'Muvaffaqiyatli',
    tone: 'success',
    dot: 'bg-emerald-500',
    bg: 'border-emerald-200/80 bg-emerald-50/40',
  },
  {
    key: 'rejected',
    label: 'Rad etildi',
    tone: 'danger',
    dot: 'bg-rose-500',
    bg: 'border-rose-200/80 bg-rose-50/40',
  },
]

const VALID_STAGE_KEYS = new Set<string>(STAGES.map((s) => s.key))

interface LeadHistoryEntry {
  id: string
  at: string
  author: string
  stageLabel: string
  text: string
}

const NOTE_MARKER_RE = /^\[\[LOG\|([^|\]]*)\|([^|\]]*)\|([^|\]]*)\]\]$/

function sanitizeMeta(raw: string): string {
  return raw.replaceAll('|', '/').replaceAll(']]', ')').replace(/\r?\n/g, ' ').trim()
}

function parseLeadNotes(raw: string | null | undefined): {
  info: string
  history: LeadHistoryEntry[]
} {
  if (!raw || !raw.trim()) {
    return { info: '', history: [] }
  }
  const lines = raw.replace(/\r\n/g, '\n').split('\n')
  const infoLines: string[] = []
  const history: LeadHistoryEntry[] = []
  let current: { at: string; author: string; stageLabel: string; lines: string[] } | null =
    null

  for (const line of lines) {
    const match = NOTE_MARKER_RE.exec(line.trim())
    if (match) {
      if (current) {
        history.push({
          id: `${current.at}-${history.length}`,
          at: current.at,
          author: current.author,
          stageLabel: current.stageLabel,
          text: current.lines.join('\n').trim(),
        })
      }
      current = {
        at: match[1] || '',
        author: match[2] || '',
        stageLabel: match[3] || "Bog'lanildi",
        lines: [],
      }
      continue
    }
    if (current) {
      current.lines.push(line)
    } else {
      infoLines.push(line)
    }
  }

  if (current) {
    history.push({
      id: `${current.at}-${history.length}`,
      at: current.at,
      author: current.author,
      stageLabel: current.stageLabel,
      text: current.lines.join('\n').trim(),
    })
  }

  return {
    info: infoLines.join('\n').trim(),
    history: history.filter((h) => h.text.length > 0),
  }
}

function appendLeadNote(
  raw: string | null | undefined,
  entry: { author: string; stageLabel: string; text: string },
): string {
  const base = (raw ?? '').trimEnd()
  const header = `[[LOG|${new Date().toISOString()}|${sanitizeMeta(entry.author)}|${sanitizeMeta(entry.stageLabel)}]]`
  const body = entry.text.trim()
  return base ? `${base}\n${header}\n${body}` : `${header}\n${body}`
}

const STAGE_STORAGE_KEY = 'tunika_lead_stages'
const VIEW_STORAGE_KEY = 'tunika_leads_view_mode'

function loadStages(): Record<number, LeadStage> {
  try {
    const raw = localStorage.getItem(STAGE_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, string>
    const out: Record<number, LeadStage> = {}
    for (const [k, v] of Object.entries(parsed)) {
      const id = Number(k)
      if (Number.isFinite(id) && VALID_STAGE_KEYS.has(v)) {
        out[id] = v as LeadStage
      }
    }
    return out
  } catch {
    return {}
  }
}

function loadViewMode(): ViewMode {
  try {
    const v = localStorage.getItem(VIEW_STORAGE_KEY)
    return v === 'kanban' ? 'kanban' : 'table'
  } catch {
    return 'table'
  }
}

function stageLabelOf(stage: LeadStage): string {
  return STAGES.find((s) => s.key === stage)?.label ?? stage
}

interface NoteModalState {
  leadId: number
  mode: 'move_contacted' | 'history'
}

function LeadsListView({ mode }: { mode: 'site' | 'target' }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { user } = useAuth()
  const [viewMode, setViewMode] = useState<ViewMode>(loadViewMode)
  const [stageMap, setStageMap] = useState<Record<number, LeadStage>>(loadStages)
  const [dragLeadId, setDragLeadId] = useState<number | null>(null)
  const [dragOverStage, setDragOverStage] = useState<LeadStage | null>(null)
  const [createClientId, setCreateClientId] = useState<number | null>(null)
  const [materialOrder, setMaterialOrder] = useState<Order | null>(null)
  const [noteModal, setNoteModal] = useState<NoteModalState | null>(null)
  const [noteDraft, setNoteDraft] = useState('')
  const [noteError, setNoteError] = useState('')

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['clients'],
    queryFn: () => fetchClients(),
  })

  const { data: ordersData } = useQuery({
    queryKey: ['orders', 'leads-link'],
    queryFn: () => fetchOrders({ limit: 500 }),
  })

  const orderByClientId = useMemo(() => {
    const map = new Map<number, Order>()
    for (const o of ordersData ?? []) {
      if (o.client_id && !map.has(o.client_id)) {
        map.set(o.client_id, o)
      }
    }
    return map
  }, [ordersData])

  const removeOrderMut = useMutation({
    mutationFn: (orderId: number) => deleteOrder(orderId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['orders'] })
      snackbar.info("Lead boshqa bosqichga o'tgani uchun buyurtmadan olib tashlandi")
    },
  })

  const saveNoteMut = useMutation({
    mutationFn: async ({
      lead,
      text,
      targetStageLabel,
    }: {
      lead: Client
      text: string
      targetStageLabel: string
    }) => {
      const nextNotes = appendLeadNote(lead.notes, {
        author: user?.full_name || user?.username || 'Admin',
        stageLabel: targetStageLabel,
        text,
      })
      return updateClient(lead.id, { notes: nextNotes })
    },
    onSuccess: (updated, vars) => {
      qc.setQueryData<Client[]>(['clients'], (prev) =>
        (prev ?? []).map((c) => (c.id === updated.id ? { ...c, notes: updated.notes } : c)),
      )
      void qc.invalidateQueries({ queryKey: ['clients'] })
      if (noteModal?.mode === 'move_contacted') {
        persistStage(vars.lead.id, 'contacted')
      }
      setNoteDraft('')
      setNoteError('')
      setNoteModal(null)
      snackbar.success(
        noteModal?.mode === 'move_contacted'
          ? "Suhbat izohi saqlandi va «Bog'lanildi» bosqichiga o'tkazildi"
          : 'Suhbat izohi tarixga qo‘shildi',
      )
    },
  })

  const leads = useMemo(
    () =>
      (data ?? []).filter((c) => {
        const src = (c.source ?? '').toLowerCase()
        if (mode === 'site') return src === 'landing' || src === 'site'
        return TARGET_SOURCES.has(src)
      }),
    [data, mode],
  )

  const activeNoteLead = useMemo(
    () =>
      noteModal ? leads.find((l) => l.id === noteModal.leadId) ?? null : null,
    [leads, noteModal],
  )

  const activeNoteParsed = useMemo(
    () => parseLeadNotes(activeNoteLead?.notes),
    [activeNoteLead?.notes],
  )

  const isSite = mode === 'site'

  function changeViewMode(next: ViewMode) {
    setViewMode(next)
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, next)
    } catch {
      // ignore storage errors
    }
  }

  function persistStage(leadId: number, stage: LeadStage) {
    setStageMap((prev) => {
      const next = { ...prev, [leadId]: stage }
      try {
        localStorage.setItem(STAGE_STORAGE_KEY, JSON.stringify(next))
      } catch {
        // ignore storage errors
      }
      return next
    })
  }

  function openNoteModal(leadId: number, modalMode: NoteModalState['mode']) {
    setNoteDraft('')
    setNoteError('')
    setNoteModal({ leadId, mode: modalMode })
  }

  function closeNoteModal() {
    if (saveNoteMut.isPending) return
    setNoteModal(null)
    setNoteDraft('')
    setNoteError('')
  }

  function submitNote() {
    if (!activeNoteLead || !noteModal) return
    const trimmed = noteDraft.trim()
    if (!trimmed) {
      setNoteError('Iltimos, mijoz bilan nima gaplashilganini yozing')
      return
    }
    setNoteError('')
    const currentStage = stageOf(activeNoteLead.id)
    saveNoteMut.mutate({
      lead: activeNoteLead,
      text: trimmed,
      targetStageLabel:
        noteModal.mode === 'move_contacted'
          ? stageLabelOf('contacted')
          : stageLabelOf(currentStage),
    })
  }

  function setLeadStage(leadId: number, stage: LeadStage) {
    const prevStage = stageOf(leadId)
    if (stage === prevStage && stage !== 'contacted') return

    // Bog'lanildi bosqichiga o'tilganda avval izoh (note) so'raladi
    if (stage === 'contacted') {
      openNoteModal(leadId, 'move_contacted')
      return
    }

    persistStage(leadId, stage)

    const existingOrder = orderByClientId.get(leadId)

    // O'lchovga yozildi bosqichiga o'tilganda yangi buyurtma oynasi ochiladi
    if (stage === 'qualified' && !existingOrder) {
      setCreateClientId(leadId)
      return
    }

    // Muvaffaqiyatli bosqichida buyurtma saqlanib qoladi
    if (stage === 'won') {
      return
    }

    // Yangi yoki Rad etildi ga qaytarilganda mavjud buyurtma olib tashlanadi
    if ((stage === 'new' || stage === 'rejected') && existingOrder) {
      removeOrderMut.mutate(existingOrder.id)
    }
  }

  function stageOf(leadId: number): LeadStage {
    return stageMap[leadId] ?? 'new'
  }

  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <PageHeader
        title={isSite ? 'Saytdan leadlar' : 'Targetdan leadlar'}
        subtitle={
          isSite
            ? "Landing sayt orqali kelgan arizalar va o'lchov so'rovlari."
            : 'Instagram, Telegram va target reklamalardan kelgan leadlar.'
        }
        actions={
          <>
            <div className="inline-flex rounded-xl border border-[var(--color-border)] bg-white p-1">
              <button
                type="button"
                onClick={() => changeViewMode('table')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  viewMode === 'table'
                    ? 'bg-[var(--color-primary)] text-white shadow-sm'
                    : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                }`}
              >
                Jadval
              </button>
              <button
                type="button"
                onClick={() => changeViewMode('kanban')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  viewMode === 'kanban'
                    ? 'bg-[var(--color-primary)] text-white shadow-sm'
                    : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                }`}
              >
                Kanban
              </button>
            </div>
            <Button
              variant="secondary"
              loading={isFetching}
              onClick={() => void refetch()}
            >
              Yangilash
            </Button>
            <Link to="/orders/clients">
              <Button>Mijozlarga o&apos;tish</Button>
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
        <Card>
          <p className="text-xs text-[var(--color-muted)]">Jami leadlar</p>
          <p className="mt-1 font-display text-2xl font-bold text-[var(--color-primary)]">
            {leads.length}
          </p>
        </Card>
        <Card>
          <p className="text-xs text-[var(--color-muted)]">Muvaffaqiyatli</p>
          <p className="mt-1 font-display text-2xl font-bold text-emerald-600">
            {leads.filter((l) => stageOf(l.id) === 'won').length}
          </p>
        </Card>
        <Card className="col-span-2 sm:col-span-1">
          <p className="text-xs text-[var(--color-muted)]">Manba</p>
          <p className="mt-1 font-display text-lg font-bold text-[var(--color-accent)]">
            {isSite ? 'Landing sayt' : 'Target reklama'}
          </p>
        </Card>
      </div>

      {isLoading ? (
        <Card>
          <Spinner label="Leadlar yuklanmoqda..." />
        </Card>
      ) : error ? (
        <Card>
          <p className="text-sm text-[var(--color-danger)]">
            {extractErrorMessage(error)}
          </p>
        </Card>
      ) : leads.length === 0 ? (
        <Card>
          <EmptyState
            title={
              isSite
                ? "Hozircha saytdan yangi arizalar yo'q"
                : "Hozircha targetdan leadlar yo'q"
            }
          />
        </Card>
      ) : viewMode === 'table' ? (
        <Card
          title={isSite ? 'Saytdan kelgan arizalar' : 'Targetdan kelgan leadlar'}
          flushTable
        >
          <DataTable>
            <DataTableHead>
              <tr>
                <th className="px-4 py-3">Mijoz</th>
                <th className="px-4 py-3">Telefon</th>
                <th className="px-4 py-3">Tafsilotlar va oxirgi izoh</th>
                <th className="px-4 py-3">Holat</th>
                <th className="px-4 py-3 text-right">Amallar</th>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {leads.map((lead) => {
                const st = stageOf(lead.id)
                const existingOrder = orderByClientId.get(lead.id)
                const parsed = parseLeadNotes(lead.notes)
                const latestNote = parsed.history[parsed.history.length - 1]
                return (
                  <tr key={lead.id}>
                    <td className="px-4 py-3 font-semibold text-[var(--color-ink)]">
                      {lead.full_name}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-[var(--color-muted)]">
                      <p>{lead.phone}</p>
                      {lead.address ? (
                        <p className="mt-0.5 text-xs text-[var(--color-ink)]/75">
                          {lead.address}
                        </p>
                      ) : null}
                    </td>
                    <td className="max-w-sm px-4 py-3 text-xs text-[var(--color-muted)]">
                      {parsed.info ? <p>{parsed.info}</p> : null}
                      {latestNote ? (
                        <button
                          type="button"
                          onClick={() => openNoteModal(lead.id, 'history')}
                          className="mt-1.5 block w-full rounded-lg border border-amber-200/80 bg-amber-50/70 px-2.5 py-1.5 text-left transition hover:border-amber-300"
                        >
                          <p className="line-clamp-2 font-medium text-[var(--color-ink)]">
                            {latestNote.text}
                          </p>
                          <p className="mt-0.5 text-[10px] text-amber-800/80">
                            {latestNote.author ? `${latestNote.author} · ` : ''}
                            {formatDateTime(latestNote.at)}
                            {parsed.history.length > 1
                              ? ` · Jami ${parsed.history.length} ta izoh`
                              : ''}
                          </p>
                        </button>
                      ) : !parsed.info ? (
                        <span>—</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={st}
                        onChange={(e) =>
                          setLeadStage(lead.id, e.target.value as LeadStage)
                        }
                        aria-label="Holat"
                        className="rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1 text-xs font-semibold text-[var(--color-ink)] outline-none focus:border-[var(--color-accent)]"
                      >
                        {STAGES.map((s) => (
                          <option key={s.key} value={s.key}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => openNoteModal(lead.id, 'history')}
                        >
                          {parsed.history.length > 0
                            ? `Tarix (${parsed.history.length})`
                            : '+ Izoh'}
                        </Button>
                        {st === 'qualified' || st === 'won' ? (
                          existingOrder ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => navigate('/orders')}
                            >
                              Buyurtma #{existingOrder.order_number}
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              onClick={() => setCreateClientId(lead.id)}
                            >
                              Buyurtma yaratish
                            </Button>
                          )
                        ) : null}
                        <a
                          href={`tel:${lead.phone.replace(/[^\d+]/g, '')}`}
                          className="inline-flex items-center rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs font-semibold text-[var(--color-primary)] transition hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
                        >
                          Qo&apos;ng&apos;iroq
                        </a>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </DataTableBody>
          </DataTable>
        </Card>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {STAGES.map((stage) => {
            const colLeads = leads.filter((l) => stageOf(l.id) === stage.key)
            const isOver = dragOverStage === stage.key
            return (
              <div
                key={stage.key}
                onDragOver={(e) => {
                  e.preventDefault()
                  if (dragOverStage !== stage.key) setDragOverStage(stage.key)
                }}
                onDragLeave={() => {
                  if (dragOverStage === stage.key) setDragOverStage(null)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragOverStage(null)
                  if (dragLeadId != null) {
                    setLeadStage(dragLeadId, stage.key)
                    setDragLeadId(null)
                  }
                }}
                className={`flex min-h-[280px] w-[272px] shrink-0 flex-col rounded-2xl border p-3 transition xl:w-auto xl:min-w-[220px] xl:flex-1 ${
                  stage.bg
                } ${isOver ? 'ring-2 ring-[var(--color-accent)]' : ''}`}
              >
                <div className="mb-3 flex items-center justify-between gap-2 px-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={`size-2.5 shrink-0 rounded-full ${stage.dot}`} />
                    <h3 className="truncate text-sm font-bold text-[var(--color-ink)]">
                      {stage.label}
                    </h3>
                  </div>
                  <Badge tone={stage.tone}>{colLeads.length}</Badge>
                </div>

                <div className="flex flex-1 flex-col gap-2.5">
                  {colLeads.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--color-border)] bg-white/50 p-4 text-center text-xs text-[var(--color-muted)]">
                      Bo&apos;sh
                    </div>
                  ) : (
                    colLeads.map((lead) => {
                      const existingOrder = orderByClientId.get(lead.id)
                      const parsed = parseLeadNotes(lead.notes)
                      const latestNote = parsed.history[parsed.history.length - 1]
                      return (
                        <div
                          key={lead.id}
                          draggable
                          onDragStart={() => setDragLeadId(lead.id)}
                          onDragEnd={() => {
                            setDragLeadId(null)
                            setDragOverStage(null)
                          }}
                          className="cursor-grab rounded-xl border border-[var(--color-border)] bg-white p-3.5 shadow-[0_1px_3px_rgba(1,43,96,0.05)] transition hover:border-[var(--color-border-strong)] active:cursor-grabbing"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold text-[var(--color-ink)]">
                              {lead.full_name}
                            </p>
                            <a
                              href={`tel:${lead.phone.replace(/[^\d+]/g, '')}`}
                              className="shrink-0 rounded-lg border border-[var(--color-border)] px-2 py-1 text-[11px] font-semibold text-[var(--color-primary)] transition hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
                            >
                              Qo&apos;ng&apos;iroq
                            </a>
                          </div>
                          <p className="mt-1 text-xs font-medium text-[var(--color-muted)]">
                            {lead.phone}
                          </p>
                          {lead.address ? (
                            <p className="mt-1 text-xs text-[var(--color-ink)]/80">
                              📍 {lead.address}
                            </p>
                          ) : null}
                          {parsed.info ? (
                            <p className="mt-2 rounded-lg bg-[var(--color-surface-muted)] px-2.5 py-1.5 text-xs text-[var(--color-muted)]">
                              {parsed.info}
                            </p>
                          ) : null}

                          {latestNote ? (
                            <button
                              type="button"
                              onClick={() => openNoteModal(lead.id, 'history')}
                              className="mt-2 block w-full rounded-lg border border-amber-200/80 bg-amber-50/70 px-2.5 py-1.5 text-left transition hover:border-amber-300"
                            >
                              <p className="line-clamp-2 text-xs font-medium text-[var(--color-ink)]">
                                {latestNote.text}
                              </p>
                              <p className="mt-1 text-[10px] text-amber-800/80">
                                {formatDateTime(latestNote.at)}
                                {parsed.history.length > 1
                                  ? ` · +${parsed.history.length - 1} ta`
                                  : ''}
                              </p>
                            </button>
                          ) : null}

                          <div className="mt-2.5 flex flex-col gap-1.5">
                            <Button
                              size="sm"
                              variant="secondary"
                              className="w-full"
                              onClick={() => openNoteModal(lead.id, 'history')}
                            >
                              {parsed.history.length > 0
                                ? `Suhbat tarixi (${parsed.history.length})`
                                : '+ Suhbat izohi'}
                            </Button>

                            {stage.key === 'qualified' || stage.key === 'won' ? (
                              existingOrder ? (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  className="w-full"
                                  onClick={() => navigate('/orders')}
                                >
                                  Buyurtma #{existingOrder.order_number}
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  className="w-full"
                                  onClick={() => setCreateClientId(lead.id)}
                                >
                                  Buyurtma yaratish
                                </Button>
                              )
                            ) : null}
                          </div>

                          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[var(--color-border)]/70 pt-2">
                            <span className="text-[11px] text-[var(--color-muted)]">
                              Bosqich
                            </span>
                            <select
                              value={stage.key}
                              onChange={(e) =>
                                setLeadStage(lead.id, e.target.value as LeadStage)
                              }
                              aria-label="Bosqichni o'zgartirish"
                              className="rounded-lg border border-[var(--color-border)] bg-white px-2 py-1 text-[11px] font-semibold text-[var(--color-ink)] outline-none focus:border-[var(--color-accent)]"
                            >
                              {STAGES.map((s) => (
                                <option key={s.key} value={s.key}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <Modal
        open={noteModal != null && activeNoteLead != null}
        onClose={closeNoteModal}
        title={
          noteModal?.mode === 'move_contacted'
            ? "Bog'lanildi — suhbat izohi"
            : `Suhbat tarixi — ${activeNoteLead?.full_name ?? ''}`
        }
        size="md"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={saveNoteMut.isPending}
              onClick={closeNoteModal}
            >
              Bekor qilish
            </Button>
            <Button
              loading={saveNoteMut.isPending}
              onClick={submitNote}
            >
              {noteModal?.mode === 'move_contacted'
                ? "Saqlash va «Bog'lanildi» ga o'tkazish"
                : 'Izohni saqlash'}
            </Button>
          </>
        }
      >
        {activeNoteLead && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-muted)]/70 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-[var(--color-ink)]">
                  {activeNoteLead.full_name}
                </p>
                <a
                  href={`tel:${(activeNoteLead.phone ?? '').replace(/[^\d+]/g, '')}`}
                  className="text-xs font-semibold text-[var(--color-accent)] hover:underline"
                >
                  {activeNoteLead.phone}
                </a>
              </div>
              {activeNoteLead.address ? (
                <p className="mt-1 text-xs font-medium text-[var(--color-ink)]/80">
                  📍 {activeNoteLead.address}
                </p>
              ) : null}
              {activeNoteParsed.info ? (
                <p className="mt-1 text-xs text-[var(--color-muted)]">
                  {activeNoteParsed.info}
                </p>
              ) : null}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                submitNote()
              }}
            >
              <Textarea
                label={
                  noteModal?.mode === 'move_contacted'
                    ? 'Mijoz bilan nima gaplashildi? *'
                    : "Yangi izoh qo'shish"
                }
                placeholder="Masalan: Ertaga soat 10:00 da o'lchovga chaqirdi, rangini tanladi..."
                value={noteDraft}
                onChange={(e) => {
                  setNoteDraft(e.target.value)
                  if (noteError) setNoteError('')
                }}
                error={noteError}
                autoFocus
                rows={3}
              />
            </form>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wide text-[var(--color-muted)]">
                  Suhbat tarixi
                </h4>
                <Badge tone="default">{activeNoteParsed.history.length} ta</Badge>
              </div>

              {activeNoteParsed.history.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--color-border)] px-3 py-4 text-center text-xs text-[var(--color-muted)]">
                  Hozircha suhbat izohlari yozilmagan.
                </p>
              ) : (
                <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                  {[...activeNoteParsed.history].reverse().map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-[var(--color-border)] bg-white p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--color-muted)]">
                        <div className="flex items-center gap-1.5">
                          <Badge tone="warning">{item.stageLabel}</Badge>
                          {item.author ? (
                            <span className="font-semibold text-[var(--color-ink)]">
                              {item.author}
                            </span>
                          ) : null}
                        </div>
                        <span>{formatDateTime(item.at)}</span>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--color-ink)]">
                        {item.text}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <CreateOrderModal
        open={createClientId != null}
        initialClientId={createClientId}
        onClose={() => setCreateClientId(null)}
        onCreated={(order) => {
          setCreateClientId(null)
          void qc.invalidateQueries({ queryKey: ['orders'] })
          setMaterialOrder(order)
        }}
      />
      <OrderMaterialRequestModal
        order={materialOrder}
        onClose={() => setMaterialOrder(null)}
      />
    </div>
  )
}

export function LeadsSitePage() {
  return <LeadsListView mode="site" />
}

export function LeadsTargetPage() {
  return <LeadsListView mode="target" />
}

export function LeadsPage() {
  return <LeadsSitePage />
}
