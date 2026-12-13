import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import {
  addBrigadeMember,
  createBrigade,
  deleteBrigade,
  deleteBrigadeMember,
  fetchBrigadeKpi,
  fetchBrigadeMembers,
  fetchBrigades,
  updateBrigade,
  updateBrigadeMember,
} from '../api/brigades'
import { useAuth } from '../auth/AuthContext'
import {
  IconEdit,
  IconEye,
  IconPlus,
  IconTrash,
} from '../components/icons'
import { Card } from '../components/ui/Card'
import { Spinner } from '../components/ui/Spinner'
import { Button } from '../components/ui/Button'
import { IconButton, RowActions } from '../components/ui/IconButton'
import { Input } from '../components/ui/Input'
import { Badge } from '../components/ui/Badge'
import { Modal } from '../components/ui/Modal'
import { ConfirmModal } from '../components/ui/ConfirmModal'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader } from '../components/ui/PageHeader'
import { DataTable, DataTableBody, DataTableHead } from '../components/ui/DataTable'
import { extractErrorMessage } from '../api/client'
import { formatDate, formatMoney, formatQty } from '../utils/format'
import { brigadeAvailabilityLabel } from '../utils/brigade'
import type { Brigade, BrigadeMember } from '../types'

export function BrigadesPage() {
  const { user } = useAuth()
  const [createOpen, setCreateOpen] = useState(false)
  const [detailId, setDetailId] = useState<number | null>(null)
  const [editBrigade, setEditBrigade] = useState<Brigade | null>(null)
  const [deleteBrigadeTarget, setDeleteBrigadeTarget] = useState<Brigade | null>(
    null,
  )
  const qc = useQueryClient()
  const deleteBrigadeMut = useMutation({
    mutationFn: (id: number) => deleteBrigade(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['brigades'] })
      setDeleteBrigadeTarget(null)
    },
  })

  const { data, isLoading, error } = useQuery({
    queryKey: ['brigades'],
    queryFn: fetchBrigades,
  })

  const brigades = data ?? []

  return (
    <div className="space-y-6">
      <PageHeader
        title="Brigadalar"
        subtitle="Jamoalar, xodimlar va KPI ko'rsatkichlari."
        actions={
          user?.role === 'admin' ? (
            <Button onClick={() => setCreateOpen(true)}>+ Yangi brigada</Button>
          ) : undefined
        }
      />

      {isLoading ? (
        <Spinner label="Brigadalar yuklanmoqda..." />
      ) : error ? (
        <Card>
          <p className="text-[var(--color-danger)]">{extractErrorMessage(error)}</p>
        </Card>
      ) : brigades.length === 0 ? (
        <EmptyState title="Brigadalar topilmadi" />
      ) : (
        <Card title="Brigadalar ro'yxati">
          <DataTable>
            <DataTableHead>
              <tr>
                <th className="px-4 py-3">Nomi</th>
                <th className="px-4 py-3">Rahbar</th>
                <th className="px-4 py-3">Telefon</th>
                <th className="px-4 py-3">Buyurtmalar</th>
                <th className="px-4 py-3">Bandlik</th>
                <th className="px-4 py-3">Holat</th>
                <th className="px-4 py-3 text-right">Amallar</th>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {brigades.map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-3 font-medium">{b.name}</td>
                  <td className="px-4 py-3">{b.leader_name}</td>
                  <td className="px-4 py-3">{b.phone}</td>
                  <td className="px-4 py-3">{b.active_orders_count ?? 0} ta</td>
                  <td className="px-4 py-3 text-sm">
                    <Badge tone={b.is_busy ? 'warning' : 'success'}>
                      {b.is_busy ? 'Band' : "Bo'sh"}
                    </Badge>
                    <p className="mt-1 text-xs text-[var(--color-muted)]">
                      {b.is_busy && b.busy_until
                        ? `${formatDate(b.busy_until)}gacha`
                        : ''}
                      {b.free_from
                        ? ` · bo'shash: ${formatDate(b.free_from)}`
                        : ''}
                    </p>
                    <p className="text-xs text-[var(--color-muted)]">
                      {brigadeAvailabilityLabel(b)}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={b.is_active ? 'success' : 'default'}>
                      {b.is_active ? 'Faol' : 'Nofaol'}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <RowActions>
                      <IconButton
                        label="Batafsil"
                        onClick={() => setDetailId(b.id)}
                      >
                        <IconEye size={16} />
                      </IconButton>
                      {user?.role === 'admin' && (
                        <>
                          <IconButton
                            label="Tahrirlash"
                            onClick={() => setEditBrigade(b)}
                          >
                            <IconEdit size={16} />
                          </IconButton>
                          <IconButton
                            label="O'chirish"
                            tone="danger"
                            onClick={() => setDeleteBrigadeTarget(b)}
                          >
                            <IconTrash size={16} />
                          </IconButton>
                        </>
                      )}
                    </RowActions>
                  </td>
                </tr>
              ))}
            </DataTableBody>
          </DataTable>
        </Card>
      )}

      <CreateBrigadeModal open={createOpen} onClose={() => setCreateOpen(false)} />
      <EditBrigadeModal
        brigade={editBrigade}
        onClose={() => setEditBrigade(null)}
      />
      <ConfirmModal
        open={deleteBrigadeTarget != null}
        onClose={() => setDeleteBrigadeTarget(null)}
        title="Brigadani o'chirish"
        message={
          deleteBrigadeTarget
            ? `${deleteBrigadeTarget.name} o'chirilsinmi?`
            : ''
        }
        confirmLabel="O'chirish"
        loading={deleteBrigadeMut.isPending}
        onConfirm={() =>
          deleteBrigadeTarget && deleteBrigadeMut.mutate(deleteBrigadeTarget.id)
        }
      />
      <BrigadeDetailModal
        brigade={brigades.find((b) => b.id === detailId) ?? null}
        onClose={() => setDetailId(null)}
      />
    </div>
  )
}

function BrigadeDetailModal({
  brigade,
  onClose,
}: {
  brigade: Brigade | null
  onClose: () => void
}) {
  const { user } = useAuth()
  const showRevenue = user?.role === 'admin'
  const open = brigade != null
  const id = brigade?.id

  const { data: kpi, isLoading } = useQuery({
    queryKey: ['brigades', id, 'kpi'],
    queryFn: () => fetchBrigadeKpi(id!),
    enabled: open && id != null,
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={brigade ? brigade.name : 'Brigada'}
      size="lg"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Yopish
        </Button>
      }
    >
      {brigade && (
        <div className="space-y-6">
          <p className="text-sm text-[var(--color-muted)]">
            Rahbar: {brigade.leader_name} · {brigade.phone}
          </p>

          {isLoading ? (
            <Spinner />
          ) : kpi ? (
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg border border-[var(--color-border)] bg-stone-50/80 p-3">
                <dt className="text-[var(--color-muted)]">Yakunlangan</dt>
                <dd className="mt-1 font-semibold">{kpi.completed_orders} ta</dd>
              </div>
              <div className="rounded-lg border border-[var(--color-border)] bg-stone-50/80 p-3">
                <dt className="text-[var(--color-muted)]">Maydon</dt>
                <dd className="mt-1 font-semibold">
                  {formatQty(kpi.total_area_m2, 'm²')}
                </dd>
              </div>
              {showRevenue && (
                <div className="rounded-lg border border-[var(--color-border)] bg-stone-50/80 p-3">
                  <dt className="text-[var(--color-muted)]">Tushum</dt>
                  <dd className="mt-1 font-semibold">{formatMoney(kpi.revenue)}</dd>
                </div>
              )}
              <div className="rounded-lg border border-[var(--color-border)] bg-stone-50/80 p-3">
                <dt className="text-[var(--color-muted)]">Shikoyatlar</dt>
                <dd className="mt-1 font-semibold">{kpi.issues_count}</dd>
              </div>
            </dl>
          ) : null}

          {user?.role === 'admin' && id != null && (
            <MembersSection brigadeId={id} />
          )}
        </div>
      )}
    </Modal>
  )
}

function MembersSection({ brigadeId }: { brigadeId: number }) {
  const [addOpen, setAddOpen] = useState(false)
  const [editMember, setEditMember] = useState<BrigadeMember | null>(null)
  const [deleteMember, setDeleteMember] = useState<BrigadeMember | null>(null)

  const { data: members, isLoading } = useQuery({
    queryKey: ['brigades', brigadeId, 'members'],
    queryFn: () => fetchBrigadeMembers(brigadeId),
  })

  return (
    <div className="border-t border-[var(--color-border)] pt-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-sm font-semibold">Brigada a&apos;zolari</h3>
        <IconButton
          label="A'zo qo'shish"
          tone="accent"
          onClick={() => setAddOpen(true)}
          className="border border-[var(--color-border)]"
        >
          <IconPlus size={16} />
        </IconButton>
      </div>
      {isLoading ? (
        <Spinner />
      ) : (members ?? []).length === 0 ? (
        <p className="text-sm text-[var(--color-muted)]">A&apos;zolar yo&apos;q</p>
      ) : (
        <DataTable>
          <DataTableHead>
            <tr>
              <th className="px-4 py-2">F.I.Sh.</th>
              <th className="px-4 py-2">Telefon</th>
              <th className="px-4 py-2">Lavozim</th>
              <th className="px-4 py-2">Holat</th>
              <th className="px-4 py-2 text-right">Amallar</th>
            </tr>
          </DataTableHead>
          <DataTableBody>
            {(members ?? []).map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-2">{m.full_name}</td>
                <td className="px-4 py-2">{m.phone}</td>
                <td className="px-4 py-2">{m.role_title}</td>
                <td className="px-4 py-2">
                  <Badge tone={m.is_active ? 'success' : 'default'}>
                    {m.is_active ? 'Faol' : 'Nofaol'}
                  </Badge>
                </td>
                <td className="px-4 py-2 text-right">
                  <RowActions>
                    <IconButton
                      label="Tahrirlash"
                      onClick={() => setEditMember(m)}
                    >
                      <IconEdit size={16} />
                    </IconButton>
                    <IconButton
                      label="O'chirish"
                      tone="danger"
                      onClick={() => setDeleteMember(m)}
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
      <AddMemberModal
        brigadeId={brigadeId}
        open={addOpen}
        onClose={() => setAddOpen(false)}
      />
      <EditMemberModal
        brigadeId={brigadeId}
        member={editMember}
        onClose={() => setEditMember(null)}
      />
      <DeleteMemberConfirm
        brigadeId={brigadeId}
        member={deleteMember}
        onClose={() => setDeleteMember(null)}
      />
    </div>
  )
}

function AddMemberModal({
  brigadeId,
  open,
  onClose,
}: {
  brigadeId: number
  open: boolean
  onClose: () => void
}) {
  const qc = useQueryClient()
  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    role_title: 'Usta',
  })

  useEffect(() => {
    if (open) {
      setForm({ full_name: '', phone: '', role_title: 'Usta' })
    }
  }, [open])

  const mut = useMutation({
    mutationFn: () =>
      addBrigadeMember(brigadeId, { ...form, is_active: true }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['brigades', brigadeId, 'members'] })
      onClose()
    },
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="A'zo qo'shish"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" form="add-member" loading={mut.isPending}>
            Saqlash
          </Button>
        </>
      }
    >
      <form
        id="add-member"
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          mut.mutate()
        }}
      >
        <Input
          label="Xodim F.I.Sh."
          value={form.full_name}
          onChange={(e) => setForm({ ...form, full_name: e.target.value })}
          required
        />
        <Input
          label="Telefon"
          value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value })}
        />
        <Input
          label="Lavozim"
          value={form.role_title}
          onChange={(e) => setForm({ ...form, role_title: e.target.value })}
        />
        {mut.isError && (
          <p className="text-sm text-[var(--color-danger)]">
            {extractErrorMessage(mut.error)}
          </p>
        )}
      </form>
    </Modal>
  )
}

function EditMemberModal({
  brigadeId,
  member,
  onClose,
}: {
  brigadeId: number
  member: BrigadeMember | null
  onClose: () => void
}) {
  const qc = useQueryClient()
  const open = member != null
  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    role_title: '',
    is_active: true,
  })

  useEffect(() => {
    if (member) {
      setForm({
        full_name: member.full_name,
        phone: member.phone,
        role_title: member.role_title,
        is_active: member.is_active,
      })
    }
  }, [member])

  const mut = useMutation({
    mutationFn: () =>
      updateBrigadeMember(brigadeId, member!.id, form),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['brigades', brigadeId, 'members'] })
      onClose()
    },
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="A'zoni tahrirlash"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" form="edit-member" loading={mut.isPending}>
            Saqlash
          </Button>
        </>
      }
    >
      <form
        id="edit-member"
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          mut.mutate()
        }}
      >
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
        />
        <Input
          label="Lavozim"
          value={form.role_title}
          onChange={(e) => setForm({ ...form, role_title: e.target.value })}
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={(e) =>
              setForm({ ...form, is_active: e.target.checked })
            }
          />
          Faol
        </label>
        {mut.isError && (
          <p className="text-sm text-[var(--color-danger)]">
            {extractErrorMessage(mut.error)}
          </p>
        )}
      </form>
    </Modal>
  )
}

function DeleteMemberConfirm({
  brigadeId,
  member,
  onClose,
}: {
  brigadeId: number
  member: BrigadeMember | null
  onClose: () => void
}) {
  const qc = useQueryClient()
  const mut = useMutation({
    mutationFn: () => deleteBrigadeMember(brigadeId, member!.id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['brigades', brigadeId, 'members'] })
      onClose()
    },
  })

  return (
    <ConfirmModal
      open={member != null}
      onClose={onClose}
      title="A'zoni o'chirish"
      message={
        member
          ? `${member.full_name} brigada ro'yxatidan o'chirilsinmi?`
          : ''
      }
      confirmLabel="O'chirish"
      loading={mut.isPending}
      onConfirm={() => mut.mutate()}
    />
  )
}

function EditBrigadeModal({
  brigade,
  onClose,
}: {
  brigade: Brigade | null
  onClose: () => void
}) {
  const qc = useQueryClient()
  const open = brigade != null
  const [form, setForm] = useState({
    name: '',
    leader_name: '',
    phone: '',
    notes: '',
    is_active: true,
  })

  useEffect(() => {
    if (brigade) {
      setForm({
        name: brigade.name,
        leader_name: brigade.leader_name,
        phone: brigade.phone,
        notes: brigade.notes ?? '',
        is_active: brigade.is_active,
      })
    }
  }, [brigade])

  const mut = useMutation({
    mutationFn: () =>
      updateBrigade(brigade!.id, {
        name: form.name,
        leader_name: form.leader_name,
        phone: form.phone,
        notes: form.notes || null,
        is_active: form.is_active,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['brigades'] })
      onClose()
    },
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Brigadani tahrirlash"
      footer={
        <>
          <Button variant="secondary" type="button" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" form="brigade-edit" loading={mut.isPending}>
            Saqlash
          </Button>
        </>
      }
    >
      <form
        id="brigade-edit"
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          mut.mutate()
        }}
      >
        <Input
          label="Nomi"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          required
        />
        <Input
          label="Rahbar"
          value={form.leader_name}
          onChange={(e) =>
            setForm({ ...form, leader_name: e.target.value })
          }
          required
        />
        <Input
          label="Telefon"
          value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value })}
        />
        <Input
          label="Izoh"
          value={form.notes}
          onChange={(e) => setForm({ ...form, notes: e.target.value })}
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={(e) =>
              setForm({ ...form, is_active: e.target.checked })
            }
          />
          Faol
        </label>
        {mut.isError && (
          <p className="text-sm text-[var(--color-danger)]">
            {extractErrorMessage(mut.error)}
          </p>
        )}
      </form>
    </Modal>
  )
}

function CreateBrigadeModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const qc = useQueryClient()
  const [form, setForm] = useState({
    name: '',
    leader_name: '',
    phone: '',
  })

  useEffect(() => {
    if (open) setForm({ name: '', leader_name: '', phone: '' })
  }, [open])

  const mut = useMutation({
    mutationFn: () =>
      createBrigade({
        ...form,
        is_active: true,
        notes: null,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['brigades'] })
      onClose()
    },
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Yangi brigada"
      footer={
        <>
          <Button variant="secondary" type="button" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button
            type="submit"
            form="brigade-create"
            loading={mut.isPending}
          >
            Yaratish
          </Button>
        </>
      }
    >
      <form
        id="brigade-create"
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          mut.mutate()
        }}
      >
        <Input
          label="Nomi"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder="1-brigada"
          required
        />
        <Input
          label="Rahbar"
          value={form.leader_name}
          onChange={(e) =>
            setForm({ ...form, leader_name: e.target.value })
          }
          required
        />
        <Input
          label="Telefon"
          value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value })}
        />
        {mut.isError && (
          <p className="text-sm text-[var(--color-danger)]">
            {extractErrorMessage(mut.error)}
          </p>
        )}
      </form>
    </Modal>
  )
}