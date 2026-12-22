import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { fetchCategories } from '../api/categories'
import {
  createWarehouseItem,
  deleteWarehouseItem,
  fetchWarehouseItems,
  updateWarehouseItem,
} from '../api/warehouse'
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
import { Select } from '../components/ui/Select'
import { SortTh } from '../components/ui/SortTh'
import { Spinner } from '../components/ui/Spinner'
import { useClientTable } from '../hooks/useClientTable'
import {
  normalizeWarehouseUnit,
  type WarehouseUnit,
} from '../utils/brigade'
import type { WarehouseItem } from '../types'

const UNITS: { value: WarehouseUnit; label: string }[] = [
  { value: 'metr', label: 'Metr' },
  { value: 'kg', label: 'Kg' },
  { value: 'dona', label: 'Dona' },
]

const UNIT_LABEL: Record<WarehouseUnit, string> = {
  metr: 'Metr',
  kg: 'Kg',
  dona: 'Dona',
}

type ProductForm = {
  name: string
  category: string
  unit: WarehouseUnit
}

function emptyForm(): ProductForm {
  return { name: '', category: '', unit: 'metr' }
}

export function ProductsPage() {
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({
    queryKey: ['warehouse', 'items'],
    queryFn: fetchWarehouseItems,
  })
  const { data: categories } = useQuery({
    queryKey: ['categories', 'active'],
    queryFn: () => fetchCategories(true),
  })
  const [createOpen, setCreateOpen] = useState(false)
  const [editItem, setEditItem] = useState<WarehouseItem | null>(null)
  const [deleteItem, setDeleteItem] = useState<WarehouseItem | null>(null)

  const deleteMut = useMutation({
    mutationFn: (id: number) => deleteWarehouseItem(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['warehouse', 'items'] })
      setDeleteItem(null)
    },
  })

  const categoryName = (key: string) =>
    categories?.find((c) => c.key === key)?.name ?? key

  const active = (data ?? []).filter((i) => i.is_active)
  const table = useClientTable({
    rows: active,
    filterFns: {
      name: (i, v) => i.name.toLowerCase().includes(v.toLowerCase()),
      category: (i, v) =>
        categoryName(i.category).toLowerCase().includes(v.toLowerCase()) ||
        (i.category || '').toLowerCase().includes(v.toLowerCase()),
      unit: (i, v) =>
        UNIT_LABEL[normalizeWarehouseUnit(i.unit)]
          .toLowerCase()
          .includes(v.toLowerCase()),
    },
    sortFns: {
      name: (a, b) => a.name.localeCompare(b.name),
      category: (a, b) =>
        categoryName(a.category).localeCompare(categoryName(b.category)),
      unit: (a, b) =>
        normalizeWarehouseUnit(a.unit).localeCompare(
          normalizeWarehouseUnit(b.unit),
        ),
    },
  })

  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <PageHeader
        title="Mahsulotlar"
        subtitle="Katalog mahsulotlari: kategoriya, nom va birlik."
        actions={
          <>
            <ExportButton
              path="/exports/products.xlsx"
              filename="mahsulotlar.xlsx"
            />
            <Button onClick={() => setCreateOpen(true)}>
              <IconPlus size={16} />
              Yangi mahsulot
            </Button>
          </>
        }
      />

      <Card title="Mahsulotlar ro'yxati" flushTable>
        {isLoading ? (
          <Spinner />
        ) : error ? (
          <p className="text-[var(--color-danger)]">
            {extractErrorMessage(error)}
          </p>
        ) : active.length === 0 ? (
          <EmptyState title="Hali mahsulot yo‘q" />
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
                <FilterTh
                  label="Kategoriya"
                  active={!!table.filters.category}
                  open={table.openFilter === 'category'}
                  onToggle={() => table.toggleFilter('category')}
                >
                  <Input
                    value={table.filters.category ?? ''}
                    onChange={(e) =>
                      table.setFilter('category', e.target.value)
                    }
                    placeholder="Kategoriya..."
                  />
                  <div className="mt-1">
                    <SortTh
                      label="Saralash"
                      sortKey="category"
                      activeKey={table.sortKey}
                      dir={table.sortDir}
                      onSort={table.onSort}
                      inline
                    />
                  </div>
                </FilterTh>
                <SortTh
                  label="Birlik"
                  sortKey="unit"
                  activeKey={table.sortKey}
                  dir={table.sortDir}
                  onSort={table.onSort}
                />
                <th className="px-4 py-3 text-right">Amallar</th>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {table.rows.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3 font-medium">{item.name}</td>
                  <td className="px-4 py-3">{categoryName(item.category)}</td>
                  <td className="px-4 py-3">
                    {UNIT_LABEL[normalizeWarehouseUnit(item.unit)]}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <RowActions>
                      <IconButton
                        label="Tahrirlash"
                        onClick={() => setEditItem(item)}
                      >
                        <IconEdit size={16} />
                      </IconButton>
                      <IconButton
                        label="O'chirish"
                        tone="danger"
                        onClick={() => setDeleteItem(item)}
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

      <ProductFormModal
        open={createOpen}
        title="Yangi mahsulot"
        categories={categories ?? []}
        onClose={() => setCreateOpen(false)}
        onSave={async (form) => {
          await createWarehouseItem({
            name: form.name,
            category: form.category,
            unit: form.unit,
            cost_price: 0,
            sell_price: 0,
            stock_qty: 0,
            default_width_m: 1.25,
            purchase_type: 'cash',
            is_active: true,
            tonika_type: null,
            thickness_mm: null,
            color: null,
            factory_name: null,
            min_stock_alert: 0,
          })
          void qc.invalidateQueries({ queryKey: ['warehouse', 'items'] })
          setCreateOpen(false)
        }}
      />

      <ProductFormModal
        open={editItem != null}
        title="Mahsulotni tahrirlash"
        categories={categories ?? []}
        initial={
          editItem
            ? {
                name: editItem.name,
                category: editItem.category,
                unit: normalizeWarehouseUnit(editItem.unit),
              }
            : undefined
        }
        onClose={() => setEditItem(null)}
        onSave={async (form) => {
          if (!editItem) return
          await updateWarehouseItem(editItem.id, {
            name: form.name,
            category: form.category,
            unit: form.unit,
          })
          void qc.invalidateQueries({ queryKey: ['warehouse', 'items'] })
          setEditItem(null)
        }}
      />

      <ConfirmModal
        open={deleteItem != null}
        onClose={() => setDeleteItem(null)}
        title="Mahsulotni o'chirish"
        message={
          deleteItem ? `"${deleteItem.name}" o'chirilsinmi?` : ''
        }
        confirmLabel="O'chirish"
        dangerous
        loading={deleteMut.isPending}
        onConfirm={() => deleteItem && deleteMut.mutate(deleteItem.id)}
      />
    </div>
  )
}

function ProductFormModal({
  open,
  title,
  categories,
  initial,
  onClose,
  onSave,
}: {
  open: boolean
  title: string
  categories: { key: string; name: string }[]
  initial?: ProductForm
  onClose: () => void
  onSave: (form: ProductForm) => Promise<void>
}) {
  const [form, setForm] = useState<ProductForm>(emptyForm())
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    if (initial) {
      setForm(initial)
    } else {
      setForm({
        name: '',
        category: categories[0]?.key ?? '',
        unit: 'metr',
      })
    }
    setError('')
  }, [open, initial, categories])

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
          <Button type="submit" form="product-form" loading={saving}>
            Saqlash
          </Button>
        </>
      }
    >
      <form
        id="product-form"
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (!form.name.trim()) {
            setError('Nom majburiy')
            return
          }
          if (!form.category) {
            setError('Kategoriya tanlang')
            return
          }
          setSaving(true)
          setError('')
          void onSave({
            name: form.name.trim(),
            category: form.category,
            unit: form.unit,
          })
            .catch((err) => setError(extractErrorMessage(err)))
            .finally(() => setSaving(false))
        }}
      >
        <Input
          label="Nomi"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          required
        />
        <Select
          label="Kategoriya"
          value={form.category}
          onChange={(e) => setForm({ ...form, category: e.target.value })}
          required
        >
          <option value="">Tanlang</option>
          {categories.map((c) => (
            <option key={c.key} value={c.key}>
              {c.name}
            </option>
          ))}
        </Select>
        <Select
          label="Birlik"
          value={form.unit}
          onChange={(e) =>
            setForm({
              ...form,
              unit: e.target.value as WarehouseUnit,
            })
          }
          required
        >
          {UNITS.map((u) => (
            <option key={u.value} value={u.value}>
              {u.label}
            </option>
          ))}
        </Select>
        {categories.length === 0 && (
          <p className="text-sm text-amber-800">
            Avval Katalog → Kategoriyalar bo&apos;limida kategoriya yarating.
          </p>
        )}
      </form>
    </Modal>
  )
}
