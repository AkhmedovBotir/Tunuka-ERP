import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { createUser, fetchUsers, updateUser } from '../api/settings'
import { fetchBrigades } from '../api/brigades'
import { extractErrorMessage } from '../api/client'
import { IconCheck, IconEdit, IconTrash } from '../components/icons'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ConfirmModal } from '../components/ui/ConfirmModal'
import { EmptyState } from '../components/ui/EmptyState'
import { ExportButton } from '../components/ui/ExportButton'
import { FilterTh } from '../components/ui/FilterTh'
import { IconButton, RowActions } from '../components/ui/IconButton'
import {
  DataTable,
  DataTableBody,
  DataTableHead,
} from '../components/ui/DataTable'
import { Input } from '../components/ui/Input'
import { PhoneInput } from '../components/ui/PhoneInput'
import { Modal } from '../components/ui/Modal'
import { PageHeader } from '../components/ui/PageHeader'
import { Select } from '../components/ui/Select'
import { SortTh } from '../components/ui/SortTh'
import { Spinner } from '../components/ui/Spinner'
import { useClientTable } from '../hooks/useClientTable'
import {
  HIREABLE_ROLES,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
} from '../utils/roles'
import type { User, UserRole } from '../types'

type HireStep = 1 | 2 | 3

const emptyHire = {
  role: 'warehouse' as UserRole,
  full_name: '',
  phone: '',
  username: '',
  password: '',
}

export function StaffPage() {
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all')
  const [hireOpen, setHireOpen] = useState(false)
  const [editUser, setEditUser] = useState<User | null>(null)
  const [toggleUser, setToggleUser] = useState<User | null>(null)
  const qc = useQueryClient()

  const { data: users, isLoading, error } = useQuery({
    queryKey: ['settings', 'users'],
    queryFn: fetchUsers,
  })
  const { data: brigades } = useQuery({
    queryKey: ['brigades'],
    queryFn: fetchBrigades,
  })

  const counts = useMemo(() => {
    const list = users ?? []
    const activeOf = (role: UserRole) =>
      list.filter((u) => u.role === role && u.is_active).length
    return {
      all: list.length,
      warehouse: activeOf('warehouse'),
      brigadier: activeOf('brigadier'),
      admin: activeOf('admin'),
      active: list.filter((u) => u.is_active).length,
    }
  }, [users])

  const roleFiltered = useMemo(() => {
    const list = users ?? []
    if (roleFilter === 'all') return list
    return list.filter((u) => u.role === roleFilter)
  }, [users, roleFilter])

  const brigadeName = (id: number | null) => {
    if (!id) return '—'
    return brigades?.find((b) => b.id === id)?.name ?? `#${id}`
  }

  const table = useClientTable({
    rows: roleFiltered,
    filterFns: {
      name: (u, v) => u.full_name.toLowerCase().includes(v.toLowerCase()),
      phone: (u, v) => (u.phone || '').toLowerCase().includes(v.toLowerCase()),
      username: (u, v) => u.username.toLowerCase().includes(v.toLowerCase()),
      role: (u, v) =>
        (ROLE_LABELS[u.role] || u.role).toLowerCase().includes(v.toLowerCase()),
    },
    sortFns: {
      name: (a, b) => a.full_name.localeCompare(b.full_name),
      phone: (a, b) => (a.phone || '').localeCompare(b.phone || ''),
      username: (a, b) => a.username.localeCompare(b.username),
      role: (a, b) => a.role.localeCompare(b.role),
    },
  })

  const toggleMut = useMutation({
    mutationFn: (u: User) => updateUser(u.id, { is_active: !u.is_active }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['settings', 'users'] })
      setToggleUser(null)
    },
  })

  const tabs = [
    { id: 'all', label: `Barchasi (${counts.all})` },
    { id: 'warehouse', label: `Omborchi (${counts.warehouse})` },
    { id: 'admin', label: `Rahbar (${counts.admin})` },
  ]

  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <PageHeader
        title="Xodimlar"
        subtitle="Rollar bo'yicha xodim yollash, login berish va faollikni boshqarish."
        actions={
          <>
            <ExportButton
              path="/exports/staff.xlsx"
              params={{
                role: roleFilter === 'all' ? undefined : roleFilter,
              }}
              filename="xodimlar.xlsx"
            />
            <Button onClick={() => setHireOpen(true)}>+ Xodim yollash</Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
        {HIREABLE_ROLES.map((role) => (
          <button
            key={role}
            type="button"
            onClick={() => {
              setHireOpen(true)
            }}
            className="flex flex-col justify-between rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-left shadow-[0_1px_2px_rgba(1,43,96,0.04)] transition hover:-translate-y-0.5 hover:border-[var(--color-accent)]/50 hover:shadow-md sm:p-4"
          >
            <div>
              <p className="font-display text-xs font-bold text-[var(--color-primary)] sm:text-sm">
                {ROLE_LABELS[role]}
              </p>
              <p className="mt-1 hidden line-clamp-2 text-xs leading-relaxed text-[var(--color-muted)] sm:block">
                {ROLE_DESCRIPTIONS[role]}
              </p>
            </div>
            <div className="mt-2.5 flex items-baseline gap-1.5 sm:mt-4 sm:gap-2">
              <p className="font-display text-xl font-bold tabular-nums text-[var(--color-accent)] sm:text-2xl">
                {counts[role]}
              </p>
              <p className="text-[11px] text-[var(--color-muted)] sm:text-xs">
                faol
              </p>
            </div>
          </button>
        ))}
        <div className="col-span-2 flex items-center justify-between gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3 shadow-[0_1px_2px_rgba(1,43,96,0.04)] sm:col-span-1 sm:flex-col sm:items-start sm:justify-between sm:p-4">
          <div>
            <p className="font-display text-xs font-bold text-[var(--color-primary)] sm:text-sm">
              Jami faol xodimlar
            </p>
            <p className="mt-0.5 hidden text-xs leading-relaxed text-[var(--color-muted)] sm:mt-1 sm:block">
              Tizimga kirish huquqiga ega barcha faol hisoblar
            </p>
          </div>
          <div className="flex items-baseline gap-1.5 sm:mt-4 sm:gap-2">
            <p className="font-display text-xl font-bold tabular-nums text-emerald-700 sm:text-2xl">
              {counts.active}
            </p>
            <p className="text-xs text-[var(--color-muted)]">
              / {counts.all} jami
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-1 sm:inline-flex sm:w-auto">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setRoleFilter(t.id as 'all' | UserRole)}
            className={`font-menu truncate rounded-lg px-2 py-1.5 text-center text-xs transition sm:px-3.5 sm:text-sm ${
              roleFilter === t.id
                ? 'bg-white text-[var(--color-primary)] shadow-[0_1px_3px_rgba(1,43,96,0.1)] ring-1 ring-black/5'
                : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <Card title="Xodimlar ro'yxati" flushTable>
        {isLoading ? (
          <Spinner label="Xodimlar yuklanmoqda..." />
        ) : error ? (
          <p className="text-[var(--color-danger)]">
            {extractErrorMessage(error)}
          </p>
        ) : roleFiltered.length === 0 ? (
          <EmptyState title="Bu rol bo‘yicha xodim yo‘q" />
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
                  label="F.I.Sh."
                  active={!!table.filters.name}
                  open={table.openFilter === 'name'}
                  onToggle={() => table.toggleFilter('name')}
                >
                  <Input
                    value={table.filters.name ?? ''}
                    onChange={(e) => table.setFilter('name', e.target.value)}
                    placeholder="Ism..."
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
                  label="Telefon"
                  active={!!table.filters.phone}
                  open={table.openFilter === 'phone'}
                  onToggle={() => table.toggleFilter('phone')}
                >
                  <Input
                    value={table.filters.phone ?? ''}
                    onChange={(e) => table.setFilter('phone', e.target.value)}
                    placeholder="Telefon..."
                  />
                </FilterTh>
                <FilterTh
                  label="Login"
                  active={!!table.filters.username}
                  open={table.openFilter === 'username'}
                  onToggle={() => table.toggleFilter('username')}
                >
                  <Input
                    value={table.filters.username ?? ''}
                    onChange={(e) =>
                      table.setFilter('username', e.target.value)
                    }
                    placeholder="Login..."
                  />
                  <div className="mt-1">
                    <SortTh
                      label="Saralash"
                      sortKey="username"
                      activeKey={table.sortKey}
                      dir={table.sortDir}
                      onSort={table.onSort}
                      inline
                    />
                  </div>
                </FilterTh>
                <SortTh
                  label="Rol"
                  sortKey="role"
                  activeKey={table.sortKey}
                  dir={table.sortDir}
                  onSort={table.onSort}
                />
                <th className="px-4 py-3">Brigada</th>
                <th className="px-4 py-3">Holat</th>
                <th className="px-4 py-3 text-right">Amallar</th>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {table.rows.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-medium">{u.full_name}</td>
                  <td className="px-4 py-3">{u.phone || '—'}</td>
                  <td className="px-4 py-3">{u.username}</td>
                  <td className="px-4 py-3">{ROLE_LABELS[u.role]}</td>
                  <td className="px-4 py-3">{brigadeName(u.brigade_id)}</td>
                  <td className="px-4 py-3">
                    <Badge tone={u.is_active ? 'success' : 'default'}>
                      {u.is_active ? 'Faol' : "To'xtatilgan"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <RowActions>
                      <IconButton
                        label="Tahrirlash"
                        onClick={() => setEditUser(u)}
                      >
                        <IconEdit size={16} />
                      </IconButton>
                      <IconButton
                        label={u.is_active ? "To'xtatish" : 'Faollashtirish'}
                        tone={u.is_active ? 'danger' : 'success'}
                        onClick={() => setToggleUser(u)}
                      >
                        {u.is_active ? (
                          <IconTrash size={16} />
                        ) : (
                          <IconCheck size={16} />
                        )}
                      </IconButton>
                    </RowActions>
                  </td>
                </tr>
              ))}
            </DataTableBody>
          </DataTable>
        )}
      </Card>

      <HireStaffModal open={hireOpen} onClose={() => setHireOpen(false)} />
      <EditStaffModal user={editUser} onClose={() => setEditUser(null)} />
      <ConfirmModal
        open={toggleUser != null}
        onClose={() => setToggleUser(null)}
        title={
          toggleUser?.is_active
            ? "Xodimni to'xtatish"
            : 'Xodimni faollashtirish'
        }
        message={
          toggleUser
            ? `${toggleUser.full_name} (${ROLE_LABELS[toggleUser.role]}) uchun holatni o'zgartirasizmi?`
            : ''
        }
        confirmLabel="Tasdiqlash"
        loading={toggleMut.isPending}
        onConfirm={() => toggleUser && toggleMut.mutate(toggleUser)}
      />
    </div>
  )
}

function HireStaffModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const qc = useQueryClient()
  const [step, setStep] = useState<HireStep>(1)
  const [form, setForm] = useState(emptyHire)
  const [error, setError] = useState('')

  useEffect(() => {
    if (open) {
      setStep(1)
      setForm(emptyHire)
      setError('')
    }
  }, [open])

  const createMut = useMutation({
    mutationFn: () =>
      createUser({
        full_name: form.full_name.trim(),
        phone: form.phone.trim() || undefined,
        username: form.username.trim().toLowerCase(),
        password: form.password,
        role: form.role,
        brigade_id: null,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['settings', 'users'] })
      onClose()
    },
    onError: (err) => setError(extractErrorMessage(err)),
  })

  function nextFromStep1() {
    setError('')
    setStep(2)
  }

  function nextFromStep2() {
    setError('')
    if (!form.full_name.trim()) {
      setError("F.I.Sh. majburiy")
      return
    }
    setStep(3)
  }

  function submit() {
    setError('')
    if (!form.username.trim() || !form.password) {
      setError('Login va parol majburiy')
      return
    }
    if (form.password.length < 6) {
      setError("Parol kamida 6 belgidan iborat bo'lishi kerak")
      return
    }
    createMut.mutate()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Xodim yollash"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          {step > 1 && (
            <Button variant="ghost" onClick={() => setStep((s) => (s - 1) as HireStep)}>
              Orqaga
            </Button>
          )}
          {step < 3 ? (
            <Button
              onClick={() => (step === 1 ? nextFromStep1() : nextFromStep2())}
            >
              Davom etish
            </Button>
          ) : (
            <Button loading={createMut.isPending} onClick={submit}>
              Yollashni yakunlash
            </Button>
          )}
        </>
      }
    >
      <div className="mb-5 flex gap-2">
        {[1, 2, 3].map((n) => (
          <div
            key={n}
            className={`h-1.5 flex-1 rounded-full ${
              step >= n ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-border)]'
            }`}
          />
        ))}
      </div>
      <p className="mb-4 text-sm text-[var(--color-muted)]">
        {step === 1 && '1-qadam: rolni tanlang'}
        {step === 2 && "2-qadam: xodim ma'lumotlari"}
        {step === 3 && '3-qadam: tizimga kirish login/paroli'}
      </p>

      {step === 1 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {HIREABLE_ROLES.map((role) => (
            <button
              key={role}
              type="button"
              onClick={() => setForm({ ...form, role })}
              className={`rounded-xl border p-4 text-left transition ${
                form.role === role
                  ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)] ring-1 ring-[var(--color-accent)]'
                  : 'border-[var(--color-border)] hover:border-[var(--color-primary)]'
              }`}
            >
              <p className="font-semibold text-[var(--color-ink)]">
                {ROLE_LABELS[role]}
              </p>
              <p className="mt-2 text-xs text-[var(--color-muted)]">
                {ROLE_DESCRIPTIONS[role]}
              </p>
            </button>
          ))}
        </div>
      )}

      {step === 2 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="F.I.Sh."
            value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            required
          />
          <PhoneInput
            label="Telefon"
            value={form.phone}
            onChange={(val) => setForm({ ...form, phone: val })}
          />
          <div className="sm:col-span-2 rounded-lg bg-[var(--color-surface-muted)] px-3 py-2 text-sm text-[var(--color-muted)]">
            Tanlangan rol:{' '}
            <span className="font-medium text-[var(--color-ink)]">
              {ROLE_LABELS[form.role]}
            </span>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Login"
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
            placeholder="omborchi2"
            required
          />
          <Input
            label="Vaqtincha parol"
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            required
          />
          <div className="sm:col-span-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-3 text-sm">
            <p>
              <span className="text-[var(--color-muted)]">Xodim:</span>{' '}
              {form.full_name || '—'}
            </p>
            <p>
              <span className="text-[var(--color-muted)]">Rol:</span>{' '}
              {ROLE_LABELS[form.role]}
            </p>
          </div>
        </div>
      )}
    </Modal>
  )
}

function EditStaffModal({
  user,
  onClose,
}: {
  user: User | null
  onClose: () => void
}) {
  const qc = useQueryClient()
  const open = user != null
  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    role: 'warehouse' as UserRole,
    password: '',
  })
  const [error, setError] = useState('')

  useEffect(() => {
    if (user) {
      setForm({
        full_name: user.full_name,
        phone: user.phone ?? '',
        role:
          user.role === 'brigadier' ? 'warehouse' : user.role,
        password: '',
      })
      setError('')
    }
  }, [user])

  const saveMut = useMutation({
    mutationFn: () =>
      updateUser(user!.id, {
        full_name: form.full_name.trim(),
        phone: form.phone.trim() || null,
        role: user!.role === 'brigadier' ? 'brigadier' : form.role,
        brigade_id: user!.role === 'brigadier' ? user!.brigade_id : null,
        ...(form.password ? { password: form.password } : {}),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['settings', 'users'] })
      onClose()
    },
    onError: (err) => setError(extractErrorMessage(err)),
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Xodimni tahrirlash"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button
            loading={saveMut.isPending}
            onClick={() => {
              setError('')
              saveMut.mutate()
            }}
          >
            Saqlash
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label="F.I.Sh."
          value={form.full_name}
          onChange={(e) => setForm({ ...form, full_name: e.target.value })}
        />
        <PhoneInput
          label="Telefon"
          value={form.phone}
          onChange={(val) => setForm({ ...form, phone: val })}
        />
        {user?.role === 'brigadier' ? (
          <div className="sm:col-span-2 text-sm text-[var(--color-muted)]">
            Rol: {ROLE_LABELS.brigadier} (faqat ko&apos;rish — yangi rollar:
            omborchi yoki rahbar)
          </div>
        ) : (
          <Select
            label="Rol"
            value={form.role}
            onChange={(e) =>
              setForm({
                ...form,
                role: e.target.value as UserRole,
              })
            }
          >
            {HIREABLE_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </Select>
        )}
        <Input
          label="Yangi parol (ixtiyoriy)"
          type="password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
        />
      </div>
    </Modal>
  )
}
