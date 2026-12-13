import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  fetchReceiptSettings,
  updateReceiptSettings,
} from '../api/settings'
import { useOfflineQueue } from '../offline/useOffline'
import { Card } from '../components/ui/Card'
import { Spinner } from '../components/ui/Spinner'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { MoneyInput } from '../components/ui/MoneyInput'
import { Modal } from '../components/ui/Modal'
import { PageHeader } from '../components/ui/PageHeader'
import { extractErrorMessage } from '../api/client'
import { formatMoney } from '../utils/format'

function StaffHireNoteCard() {
  return (
    <Card>
      <p className="text-sm text-[var(--color-muted)]">
        Omborchi, brigadir va rahbarlarni yollash endi{' '}
        <Link
          to="/staff"
          className="font-medium text-[var(--color-accent)] underline"
        >
          Xodimlar
        </Link>{' '}
        sahifasida.
      </p>
    </Card>
  )
}

export function SettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Sozlamalar"
        subtitle="Kompaniya ma'lumotlari, nakladnoy, tunika narxi va offline sinxronlash."
      />
      <StaffHireNoteCard />
      <ReceiptTab />
      <OfflineSettingsTab />
    </div>
  )
}

export function SettingsReceiptPage() {
  return <SettingsPage />
}

export function SettingsOfflinePage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Offline sinxronlash"
        subtitle="Offline kesh, navbat va qo'lda sinxronlash."
      />
      <OfflineSettingsTab />
    </div>
  )
}

function ReceiptTab() {
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({
    queryKey: ['settings', 'receipt'],
    queryFn: fetchReceiptSettings,
  })
  const [saveOpen, setSaveOpen] = useState(false)
  const [form, setForm] = useState({
    company_name: '',
    company_address: '',
    company_phone: '',
    receipt_prefix: 'NKL',
    footer_note: '',
    tunika_meter_m: '1.25',
    tunika_price: '0',
  })

  useEffect(() => {
    if (data) {
      setForm({
        company_name: data.company_name ?? '',
        company_address: data.company_address ?? '',
        company_phone: data.company_phone ?? '',
        receipt_prefix: data.receipt_prefix ?? 'NKL',
        footer_note: data.footer_note ?? '',
        tunika_meter_m: data.tunika_meter_m || '1.25',
        tunika_price: data.tunika_price || '0',
      })
    }
  }, [data])

  const mut = useMutation({
    mutationFn: () => updateReceiptSettings(form),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['settings', 'receipt'] })
      setSaveOpen(false)
    },
  })

  if (isLoading) return <Spinner />

  return (
    <div className="space-y-4 pt-4">
      <Card title="Kompaniya, nakladnoy va tunika">
        {error ? (
          <p className="text-[var(--color-danger)]">
            {extractErrorMessage(error)}
          </p>
        ) : (
          <>
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <ReceiptField label="Kompaniya" value={form.company_name} />
              <ReceiptField label="Telefon" value={form.company_phone} />
              <ReceiptField
                label="Manzil"
                value={form.company_address}
                className="sm:col-span-2"
              />
              <ReceiptField label="Prefiks" value={form.receipt_prefix} />
              <ReceiptField
                label="Tunika metri (eni)"
                value={`${form.tunika_meter_m || '1.25'} m`}
              />
              <ReceiptField
                label="Tunika narxi"
                value={
                  Number(form.tunika_price) > 0
                    ? formatMoney(form.tunika_price)
                    : '—'
                }
              />
              <ReceiptField
                label="Pastki yozuv"
                value={form.footer_note}
                className="sm:col-span-2"
              />
            </dl>
            <Button className="mt-4" onClick={() => setSaveOpen(true)}>
              Tahrirlash
            </Button>
          </>
        )}
      </Card>

      <Modal
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        title="Nakladnoy va tunika sozlamalari"
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setSaveOpen(false)}>
              Bekor qilish
            </Button>
            <Button type="submit" form="receipt-form" loading={mut.isPending}>
              Saqlash
            </Button>
          </>
        }
      >
        <form
          id="receipt-form"
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault()
            mut.mutate()
          }}
        >
          <Input
            label="Kompaniya nomi"
            value={form.company_name}
            onChange={(e) =>
              setForm({ ...form, company_name: e.target.value })
            }
          />
          <Input
            label="Telefon"
            value={form.company_phone}
            onChange={(e) =>
              setForm({ ...form, company_phone: e.target.value })
            }
          />
          <Input
            label="Manzil"
            value={form.company_address}
            onChange={(e) =>
              setForm({ ...form, company_address: e.target.value })
            }
            className="sm:col-span-2"
          />
          <Input
            label="Nakladnoy prefiksi"
            value={form.receipt_prefix}
            onChange={(e) =>
              setForm({ ...form, receipt_prefix: e.target.value })
            }
          />
          <Input
            label="Tunika metri (eni, m)"
            type="number"
            step="0.01"
            min="0.01"
            value={form.tunika_meter_m}
            onChange={(e) =>
              setForm({ ...form, tunika_meter_m: e.target.value })
            }
            required
          />
          <MoneyInput
            label="Tunika narxi (so'm)"
            value={form.tunika_price}
            onValueChange={(raw) =>
              setForm({ ...form, tunika_price: raw || '0' })
            }
          />
          <p className="sm:col-span-2 text-xs text-[var(--color-muted)]">
            Standart rulon eni (odatda 1.25 m) va 1 birlik narxi — yangi buyurtmada
            avtomatik hisoblash uchun ishlatiladi.
          </p>
          <Input
            label="Pastki yozuv"
            value={form.footer_note}
            onChange={(e) =>
              setForm({ ...form, footer_note: e.target.value })
            }
            className="sm:col-span-2"
          />
          {mut.isError ? (
            <p className="sm:col-span-2 text-sm text-[var(--color-danger)]">
              {extractErrorMessage(mut.error)}
            </p>
          ) : null}
        </form>
      </Modal>
    </div>
  )
}

function ReceiptField({
  label,
  value,
  className = '',
}: {
  label: string
  value: string
  className?: string
}) {
  return (
    <div className={className}>
      <dt className="text-[var(--color-muted)]">{label}</dt>
      <dd className="font-medium">{value || '—'}</dd>
    </div>
  )
}

function OfflineSettingsTab() {
  const { online, count, syncing, sync, lastSync } = useOfflineQueue()

  return (
    <div className="space-y-4 pt-4">
      <Card title="Offline kesh va navbat">
        <p className="text-sm text-[var(--color-muted)]">
          Tarmoq: {online ? 'Onlayn' : 'Oflayn'}
        </p>
        <p className="mt-2 text-sm">
          Navbatdagi so&apos;rovlar: <strong>{count}</strong>
        </p>
        <Button
          className="mt-4"
          variant="secondary"
          loading={syncing}
          disabled={!online || count === 0}
          onClick={() => void sync()}
        >
          Barchasini sinxronlash
        </Button>
        {lastSync && (
          <p className="mt-3 text-sm text-[var(--color-muted)]">
            Natija: {lastSync.success} muvaffaqiyat, {lastSync.failed} xato
          </p>
        )}
      </Card>
    </div>
  )
}
