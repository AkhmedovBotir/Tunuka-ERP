import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState } from 'react'
import {
  createStyle,
  deleteStyle,
  fetchStyles,
  updateStyle,
} from '../api/styles'
import { extractErrorMessage } from '../api/client'
import {
  IconEdit,
  IconPlus,
  IconTrash,
  IconUpload,
  IconX,
} from '../components/icons'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ConfirmModal } from '../components/ui/ConfirmModal'
import {
  DataTable,
  DataTableBody,
  DataTableHead,
} from '../components/ui/DataTable'
import { EmptyState } from '../components/ui/EmptyState'
import { ExportButton } from '../components/ui/ExportButton'
import { FilterTh } from '../components/ui/FilterTh'
import { IconButton, RowActions } from '../components/ui/IconButton'
import { Input } from '../components/ui/Input'
import { MoneyInput } from '../components/ui/MoneyInput'
import { formatMoney } from '../utils/format'
import { Modal } from '../components/ui/Modal'
import { PageHeader } from '../components/ui/PageHeader'
import { SortTh } from '../components/ui/SortTh'
import { Spinner } from '../components/ui/Spinner'
import { Textarea } from '../components/ui/Textarea'
import { useClientTable } from '../hooks/useClientTable'
import { styleImageList, type Style } from '../types'

const MAX_IMAGES = 5
const MAX_BYTES = 10 * 1024 * 1024

type DraftImage =
  | { kind: 'existing'; url: string }
  | { kind: 'new'; file: File; preview: string }

export function StylesPage() {
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({
    queryKey: ['styles'],
    queryFn: () => fetchStyles(false),
  })
  const [createOpen, setCreateOpen] = useState(false)
  const [editItem, setEditItem] = useState<Style | null>(null)
  const [deleteItem, setDeleteItem] = useState<Style | null>(null)

  const deleteMut = useMutation({
    mutationFn: (id: number) => deleteStyle(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['styles'] })
      setDeleteItem(null)
    },
  })

  const active = (data ?? []).filter((s) => s.is_active)
  const table = useClientTable({
    rows: active,
    filterFns: {
      name: (s, v) => s.name.toLowerCase().includes(v.toLowerCase()),
      notes: (s, v) => (s.notes || '').toLowerCase().includes(v.toLowerCase()),
    },
    sortFns: {
      name: (a, b) => a.name.localeCompare(b.name),
      notes: (a, b) => (a.notes || '').localeCompare(b.notes || ''),
    },
  })

  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <PageHeader
        title="Fasonlar"
        subtitle="Nom, rasm (max 5) va izoh. Har bir rasm — 10 MB gacha."
        actions={
          <>
            <ExportButton path="/exports/styles.xlsx" filename="fasonlar.xlsx" />
            <a href="/fasonlar" target="_blank" rel="noreferrer" className="contents">
              <Button type="button" variant="secondary">
                Katalogni ochish
              </Button>
            </a>
            <Button onClick={() => setCreateOpen(true)}>
              <IconPlus size={16} />
              Yangi fason
            </Button>
          </>
        }
      />

      <Card title="Fasonlar ro'yxati" flushTable>
        {isLoading ? (
          <Spinner />
        ) : error ? (
          <p className="text-[var(--color-danger)]">
            {extractErrorMessage(error)}
          </p>
        ) : active.length === 0 ? (
          <EmptyState title="Hali fason yo‘q" />
        ) : table.rows.length === 0 ? (
          <EmptyState
            title="Filter bo‘yicha topilmadi"
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => table.clearFilters()}
              >
                Filtrni tozalash
              </Button>
            }
          />
        ) : (
          <DataTable>
            <DataTableHead>
              <tr>
                <FilterTh
                  label="Nomi"
                  active={!!table.filters.name}
                  open={table.openFilter === 'name'}
                  onToggle={() => table.toggleFilter('name')}
                >
                  <Input
                    value={table.filters.name ?? ''}
                    onChange={(e) => table.setFilter('name', e.target.value)}
                    placeholder="Nomi..."
                  />
                  <div className="mt-1">
                    <SortTh
                      label="Saralash"
                      sortKey="name"
                      activeKey={table.sortKey}
                      dir={table.sortDir}
                      onSort={table.onSort}
                      inline
                    />
                  </div>
                </FilterTh>
                <th className="px-4 py-3">Rasmlar</th>
                <FilterTh
                  label="Izoh"
                  active={!!table.filters.notes}
                  open={table.openFilter === 'notes'}
                  onToggle={() => table.toggleFilter('notes')}
                >
                  <Input
                    value={table.filters.notes ?? ''}
                    onChange={(e) => table.setFilter('notes', e.target.value)}
                    placeholder="Izoh..."
                  />
                </FilterTh>
                <th className="px-4 py-3">1 kv.m narxi</th>
                <th className="px-4 py-3">1 kv.m rasxodi</th>
                <th className="px-4 py-3 text-right">Amallar</th>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {table.rows.map((s) => {
                const imgs = styleImageList(s)
                return (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-medium">{s.name}</td>
                    <td className="px-4 py-3">
                      {imgs.length ? (
                        <div className="flex -space-x-2 justify-end md:justify-start">
                          {imgs.slice(0, 3).map((url) => (
                            <img
                              key={url}
                              src={url}
                              alt=""
                              className="size-10 rounded-lg border-2 border-white object-cover shadow-sm sm:size-12"
                            />
                          ))}
                          {imgs.length > 3 && (
                            <span className="flex size-10 items-center justify-center rounded-lg border border-[var(--color-border)] bg-[var(--color-primary-soft)] text-xs font-medium text-[var(--color-muted)] sm:size-12">
                              +{imgs.length - 3}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-sm text-[var(--color-muted)]">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[var(--color-muted)] break-words">
                      {s.notes || '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-semibold tabular-nums text-[var(--color-ink)]">
                      {formatMoney(s.price_per_sqm ?? 0)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums text-[var(--color-muted)]">
                      {formatMoney(s.expense_per_sqm ?? 0)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <RowActions>
                        <IconButton
                          label="Tahrirlash"
                          onClick={() => setEditItem(s)}
                        >
                          <IconEdit size={16} />
                        </IconButton>
                        <IconButton
                          label="O'chirish"
                          tone="danger"
                          onClick={() => setDeleteItem(s)}
                        >
                          <IconTrash size={16} />
                        </IconButton>
                      </RowActions>
                    </td>
                  </tr>
                )
              })}
            </DataTableBody>
          </DataTable>
        )}
      </Card>

      <StyleFormModal
        open={createOpen}
        title="Yangi fason"
        onClose={() => setCreateOpen(false)}
        onSave={async (form) => {
          await createStyle({
            name: form.name,
            notes: form.notes,
            price_per_sqm: form.price_per_sqm,
            expense_per_sqm: form.expense_per_sqm,
            images: form.newFiles,
          })
          void qc.invalidateQueries({ queryKey: ['styles'] })
          setCreateOpen(false)
        }}
      />

      <StyleFormModal
        open={editItem != null}
        title="Fasonni tahrirlash"
        initial={editItem}
        onClose={() => setEditItem(null)}
        onSave={async (form) => {
          if (!editItem) return
          await updateStyle(editItem.id, {
            name: form.name,
            notes: form.notes,
            price_per_sqm: form.price_per_sqm,
            expense_per_sqm: form.expense_per_sqm,
            keep_urls: form.keepUrls,
            images: form.newFiles,
          })
          void qc.invalidateQueries({ queryKey: ['styles'] })
          setEditItem(null)
        }}
      />

      <ConfirmModal
        open={deleteItem != null}
        onClose={() => setDeleteItem(null)}
        title="Fasonni o'chirish"
        message={deleteItem ? `"${deleteItem.name}" o'chirilsinmi?` : ''}
        confirmLabel="O'chirish"
        dangerous
        loading={deleteMut.isPending}
        onConfirm={() => deleteItem && deleteMut.mutate(deleteItem.id)}
      />
    </div>
  )
}

function StyleFormModal({
  open,
  title,
  initial,
  onClose,
  onSave,
}: {
  open: boolean
  title: string
  initial?: Style | null
  onClose: () => void
  onSave: (form: {
    name: string
    notes: string
    price_per_sqm: number
    expense_per_sqm: number
    keepUrls: string[]
    newFiles: File[]
  }) => Promise<void>
}) {
  const [name, setName] = useState('')
  const [notes, setNotes] = useState('')
  const [pricePerSqm, setPricePerSqm] = useState('')
  const [expensePerSqm, setExpensePerSqm] = useState('')
  const [drafts, setDrafts] = useState<DraftImage[]>([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setName(initial?.name ?? '')
    setNotes(initial?.notes ?? '')
    setPricePerSqm(
      initial?.price_per_sqm ? String(Math.round(Number(initial.price_per_sqm))) : '',
    )
    setExpensePerSqm(
      initial?.expense_per_sqm ? String(Math.round(Number(initial.expense_per_sqm))) : '',
    )
    setDrafts(
      styleImageList(initial ?? { image_urls: [], image_url: null }).map(
        (url) => ({ kind: 'existing' as const, url }),
      ),
    )
    setError('')
  }, [open, initial])

  useEffect(() => {
    return () => {
      for (const d of drafts) {
        if (d.kind === 'new') URL.revokeObjectURL(d.preview)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- revoke only on unmount of modal content cycle
  }, [open])

  function addFiles(files: FileList | File[]) {
    const incoming = Array.from(files)
    setError('')
    setDrafts((prev) => {
      const next = [...prev]
      for (const file of incoming) {
        if (next.length >= MAX_IMAGES) {
          setError(`Ko'pi bilan ${MAX_IMAGES} ta rasm`)
          break
        }
        if (!file.type.startsWith('image/')) {
          setError('Faqat rasm fayllari')
          continue
        }
        if (file.size > MAX_BYTES) {
          setError(`"${file.name}" 10 MB dan katta`)
          continue
        }
        next.push({
          kind: 'new',
          file,
          preview: URL.createObjectURL(file),
        })
      }
      return next
    })
  }

  function removeAt(index: number) {
    setDrafts((prev) => {
      const item = prev[index]
      if (item?.kind === 'new') URL.revokeObjectURL(item.preview)
      return prev.filter((_, i) => i !== index)
    })
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" form="style-form" loading={saving}>
            Saqlash
          </Button>
        </>
      }
    >
      <form
        id="style-form"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          setSaving(true)
          setError('')
          void onSave({
            name: name.trim(),
            notes: notes.trim(),
            price_per_sqm: Number(pricePerSqm) || 0,
            expense_per_sqm: Number(expensePerSqm) || 0,
            keepUrls: drafts
              .filter((d): d is Extract<DraftImage, { kind: 'existing' }> => d.kind === 'existing')
              .map((d) => d.url),
            newFiles: drafts
              .filter((d): d is Extract<DraftImage, { kind: 'new' }> => d.kind === 'new')
              .map((d) => d.file),
          })
            .catch((err) => setError(extractErrorMessage(err)))
            .finally(() => setSaving(false))
        }}
      >
        <Input
          label="Nomi"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <MoneyInput
            label="1 kv.m narxi (so'm)"
            placeholder="0"
            value={pricePerSqm}
            onValueChange={setPricePerSqm}
          />
          <MoneyInput
            label="1 kv.m rasxodi (so'm)"
            placeholder="0"
            value={expensePerSqm}
            onValueChange={setExpensePerSqm}
          />
        </div>
        <Textarea
          label="Izoh"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
        <ImageDropzone
          drafts={drafts}
          onAdd={addFiles}
          onRemove={removeAt}
        />
      </form>
    </Modal>
  )
}

function ImageDropzone({
  drafts,
  onAdd,
  onRemove,
}: {
  drafts: DraftImage[]
  onAdd: (files: FileList | File[]) => void
  onRemove: (index: number) => void
}) {
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const full = drafts.length >= MAX_IMAGES

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-[var(--color-ink)]">
          Rasmlar
        </span>
        <span className="text-xs text-[var(--color-muted)]">
          {drafts.length}/{MAX_IMAGES} · max 10 MB
        </span>
      </div>

      {drafts.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-3 sm:grid-cols-5">
          {drafts.map((d, i) => {
            const src = d.kind === 'existing' ? d.url : d.preview
            return (
              <li
                key={d.kind === 'existing' ? d.url : d.preview}
                className="group relative aspect-square overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-primary-soft)]"
              >
                <img
                  src={src}
                  alt=""
                  className="size-full object-cover"
                />
                <button
                  type="button"
                  aria-label="O'chirish"
                  className="absolute right-1.5 top-1.5 flex size-7 items-center justify-center rounded-full bg-black/55 text-white opacity-100 transition hover:bg-black/75 sm:opacity-0 sm:group-hover:opacity-100"
                  onClick={() => onRemove(i)}
                >
                  <IconX size={14} />
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <label
        htmlFor={inputId}
        onDragEnter={(e) => {
          e.preventDefault()
          if (!full) setDragging(true)
        }}
        onDragOver={(e) => {
          e.preventDefault()
          if (!full) setDragging(true)
        }}
        onDragLeave={(e) => {
          e.preventDefault()
          setDragging(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          if (full) return
          if (e.dataTransfer.files?.length) onAdd(e.dataTransfer.files)
        }}
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-8 text-center transition ${
          full
            ? 'cursor-not-allowed border-[var(--color-border)] bg-stone-50 opacity-60'
            : dragging
              ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
              : 'border-[var(--color-border)] bg-gradient-to-b from-white to-[var(--color-primary-soft)] hover:border-[var(--color-accent)]'
        }`}
      >
        <span className="flex size-11 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-[var(--color-border)]">
          <IconUpload size={20} />
        </span>
        <span className="text-sm font-medium text-[var(--color-ink)]">
          {full ? 'Limit to‘ldi' : 'Rasmni bu yerga tashlang'}
        </span>
        <span className="text-xs text-[var(--color-muted)]">
          yoki bosib tanlang · JPG, PNG, WEBP, GIF
        </span>
        <input
          id={inputId}
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple
          disabled={full}
          className="sr-only"
          onChange={(e) => {
            if (e.target.files?.length) onAdd(e.target.files)
            e.target.value = ''
          }}
        />
      </label>
    </div>
  )
}
