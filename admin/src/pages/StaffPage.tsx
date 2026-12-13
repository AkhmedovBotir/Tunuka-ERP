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
import { IconButton, RowActions } from '../components/ui/IconButton'
import {
  DataTable,
  DataTableBody,
  DataTableHead,
} from '../components/ui/DataTable'
import { Input } from '../components/ui/Input'
import { Modal } from '../components/ui/Modal'
import { PageHeader } from '../components/ui/PageHeader'
import { Select } from '../components/ui/Select'
import { Spinner } from '../components/ui/Spinner'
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

  const filtered = useMemo(() => {
    const list = users ?? []
    if (roleFilter === 'all') return list
    return list.filter((u) => u.role === roleFilter)
  }, [users, roleFilter])

  const brigadeName = (id: number | null) => {
    if (!id) return '—'
    return brigades?.find((b) => b.id === id)?.name ?? `#${id}`
  }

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
    <div className="space-y-6">
      <PageHeader
        title="Xodimlar"
        subtitle="Rollar bo'yicha xodim yollash, login berish va faollikni boshqarish."
        actions={
          <Button onClick={() => setHireOpen(true)}>+ Xodim yollash</Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {HIREABLE_ROLES.map((role) => (
          <button
            key={role}
            type="button"
            onClick={() => {
              setHireOpen(true)
            }}
            className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 text-left transition hover:border-[var(--color-accent)] hover:shadow-sm"
          >
            <p className="font-display text-sm font-semibold text-[var(--color-ink)]">
              {ROLE_LABELS[role]}
            </p>
            <p className="mt-1 text-xs text-[var(--color-muted)]">
              {ROLE_DESCRIPTIONS[role]}
            </p>
            <p className="mt-3 text-2xl font-semibold text-[var(--color-accent)]">
              {counts[role]}
            </p>
            <p className="text-xs text-[var(--color-muted)]">faol xodimlar</p>
          </button>
        ))}
        <Card>
          <p className="text-sm text-[var(--color-muted)]">Jami faol</p>
          <p className="mt-2 font-display text-2xl font-semibold">
            {counts.active}
          </p>
        </Card>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <Button
            key={t.id}
            type="button"
            size="sm"
            variant={roleFilter === t.id ? 'primary' : 'secondary'}
            onClick={() => setRoleFilter(t.id as 'all' | UserRole)}
          >
            {t.label}
          </Button>
        ))}
      </div>

      <Card title="Xodimlar ro'yxati">
        {isLoading ? (
          <Spinner label="Xodimlar yuklanmoqda..." />
        ) : error ? (
          <p className="text-[var(--color-danger)]">
            {extractErrorMessage(error)}
          </p>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-[var(--color-muted)]">
            Bu rol bo&apos;yicha xodim yo&apos;q. Yollash tugmasidan boshlang.
          </p>
        ) : (
          <DataTable>
            <DataTableHead>
              <tr>
                <th className="px-4 py-3">F.I.Sh.</th>
                <th className="px-4 py-3">Telefon</th>
                <th className="px-4 py-3">Login</th>
                <th className="px-4 py-3">Rol</th>
                <th className="px-4 py-3">Brigada</th>
                <th className="px-4 py-3">Holat</th>
                <th className="px-4 py-3 text-right">Amallar</th>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {filtered.map((u) => (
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
              step >= n ? 'bg-[var(--color-accent)]' : 'bg-stone-200'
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
        <div className="grid gap-3 sm:grid-cols-3">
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
          <Input
            label="Telefon"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="+99890..."
          />
          <div className="sm:col-span-2 rounded-lg bg-stone-50 px-3 py-2 text-sm text-[var(--color-muted)]">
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
          <div className="sm:col-span-2 rounded-lg border border-[var(--color-border)] bg-stone-50 p-3 text-sm">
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

      {error && (
        <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-[var(--color-danger)]">
          {error}
        </p>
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
        <Input
          label="Telefon"
          value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value })}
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
      {error && (
        <p className="mt-3 text-sm text-[var(--color-danger)]">{error}</p>
      )}
    </Modal>
  )
}
