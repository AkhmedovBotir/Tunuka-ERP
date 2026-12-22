import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import {
  createCategory,
  deleteCategory,
  fetchCategories,
  updateCategory,
} from '../api/categories'
import { extractErrorMessage } from '../api/client'
import { IconEdit, IconPlus, IconTrash } from '../components/icons'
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
import { Modal } from '../components/ui/Modal'
import { PageHeader } from '../components/ui/PageHeader'
import { SortTh } from '../components/ui/SortTh'
import { Spinner } from '../components/ui/Spinner'
import { useClientTable } from '../hooks/useClientTable'
import type { ProductCategory } from '../types'

export function CategoriesPage() {
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({
    queryKey: ['categories'],
    queryFn: () => fetchCategories(false),
  })
  const [createOpen, setCreateOpen] = useState(false)
  const [editItem, setEditItem] = useState<ProductCategory | null>(null)
  const [deleteItem, setDeleteItem] = useState<ProductCategory | null>(null)

  const deleteMut = useMutation({
    mutationFn: (id: number) => deleteCategory(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['categories'] })
      setDeleteItem(null)
    },
  })

  const active = (data ?? []).filter((c) => c.is_active)
  const table = useClientTable({
    rows: active,
    filterFns: {
      name: (c, v) => c.name.toLowerCase().includes(v.toLowerCase()),
    },
    sortFns: {
      name: (a, b) => a.name.localeCompare(b.name),
    },
  })

  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <PageHeader
        title="Kategoriyalar"
        subtitle="Ombor tovarlari uchun kategoriyalar."
        actions={
          <>
            <ExportButton
              path="/exports/categories.xlsx"
              filename="kategoriyalar.xlsx"
            />
            <Button onClick={() => setCreateOpen(true)}>
              <IconPlus size={16} />
              Yangi kategoriya
            </Button>
          </>
        }
      />

      <Card title="Kategoriyalar ro'yxati" flushTable>
        {isLoading ? (
          <Spinner />
        ) : error ? (
          <p className="text-[var(--color-danger)]">
            {extractErrorMessage(error)}
          </p>
        ) : active.length === 0 ? (
          <EmptyState title="Hali kategoriya yo‘q" />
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
                <th className="px-4 py-3 text-right">Amallar</th>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {table.rows.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-medium">{c.name}</td>
                  <td className="px-4 py-3 text-right">
                    <RowActions>
                      <IconButton
                        label="Tahrirlash"
                        onClick={() => setEditItem(c)}
                      >
                        <IconEdit size={16} />
                      </IconButton>
                      <IconButton
                        label="O'chirish"
                        tone="danger"
                        onClick={() => setDeleteItem(c)}
                      >
                        <IconTrash size={16} />
                      </IconButton>
                    </RowActions>
                  </td>
                </tr>
              ))}
            </DataTableBody>
          </DataTable>
        )}
      </Card>

      <CategoryNameModal
        open={createOpen}
        title="Yangi kategoriya"
        onClose={() => setCreateOpen(false)}
        onSave={async (name) => {
          await createCategory({ name })
          void qc.invalidateQueries({ queryKey: ['categories'] })
          setCreateOpen(false)
        }}
      />

      <CategoryNameModal
        open={editItem != null}
        title="Kategoriyani tahrirlash"
        initialName={editItem?.name}
        onClose={() => setEditItem(null)}
        onSave={async (name) => {
          if (!editItem) return
          await updateCategory(editItem.id, { name })
          void qc.invalidateQueries({ queryKey: ['categories'] })
          setEditItem(null)
        }}
      />

      <ConfirmModal
        open={deleteItem != null}
        onClose={() => setDeleteItem(null)}
        title="Kategoriyani o'chirish"
        message={
          deleteItem
            ? `"${deleteItem.name}" o'chirilsinmi? Omborda ishlatilayotgan bo'lsa, o'chirish rad etiladi.`
            : ''
        }
        confirmLabel="O'chirish"
        dangerous
        loading={deleteMut.isPending}
        onConfirm={() => deleteItem && deleteMut.mutate(deleteItem.id)}
      />
    </div>
  )
}

function CategoryNameModal({
  open,
  title,
  initialName = '',
  onClose,
  onSave,
}: {
  open: boolean
  title: string
  initialName?: string
  onClose: () => void
  onSave: (name: string) => Promise<void>
}) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      setName(initialName)
      setError('')
    }
  }, [open, initialName])

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" form="category-form" loading={saving}>
            Saqlash
          </Button>
        </>
      }
    >
      <form
        id="category-form"
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          setSaving(true)
          setError('')
          void onSave(name.trim())
            .catch((err) => setError(extractErrorMessage(err)))
            .finally(() => setSaving(false))
        }}
      >
        <Input
          label="Nomi"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          autoFocus
        />
      </form>
    </Modal>
  )
}
