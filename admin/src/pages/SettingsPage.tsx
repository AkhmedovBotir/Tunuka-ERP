import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  fetchBotAiSettings,
  fetchReceiptSettings,
  fetchSystemPrinters,
  testBotAiSettings,
  updateBotAiSettings,
  updateReceiptSettings,
  wipeBusinessData,
} from '../api/settings'
import { Badge } from '../components/ui/Badge'
import { snackbar } from '../components/ui/Snackbar'
import { useAuth } from '../auth/AuthContext'
import { clearQueue } from '../offline/queue'
import { useOfflineQueue } from '../offline/useOffline'
import { Card } from '../components/ui/Card'
import { Spinner } from '../components/ui/Spinner'
import { Button } from '../components/ui/Button'
import { ConfirmModal } from '../components/ui/ConfirmModal'
import { Input } from '../components/ui/Input'
import { PhoneInput } from '../components/ui/PhoneInput'
import { MoneyInput } from '../components/ui/MoneyInput'
import { Select } from '../components/ui/Select'
import { Modal } from '../components/ui/Modal'
import { PageHeader } from '../components/ui/PageHeader'
import { LandingSettingsSection } from '../components/LandingSettingsSection'
import { extractErrorMessage } from '../api/client'
import { formatMoney } from '../utils/format'
import {
  RECEIPT_WIDTH_PRESETS,
  isPresetReceiptWidth,
  parseReceiptWidthMm,
} from '../utils/receiptPrint'

function StaffHireNoteCard() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-muted)] px-4 py-3 text-sm text-[var(--color-muted)]">
      <p>
        Omborchi va rahbarlarni yollash hamda boshqarish{' '}
        <Link
          to="/staff"
          className="font-semibold text-[var(--color-accent)] underline underline-offset-2 hover:opacity-85"
        >
          Xodimlar
        </Link>{' '}
        sahifasida amalga oshiriladi.
      </p>
    </div>
  )
}

export function SettingsGeneralPage() {
  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <PageHeader
        title="Umumiy & Chek"
        subtitle="Kompaniya ma'lumotlari, chek sozlamalari va tunika narxi."
      />
      <StaffHireNoteCard />
      <ReceiptTab />
      <BotAiSection />
    </div>
  )
}

export function SettingsLandingPage() {
  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <PageHeader
        title="Landing / Sayt"
        subtitle="Sayt matnlari, statistika, jamoa va kontaktlarni boshqarish."
      />
      <LandingSettingsSection />
    </div>
  )
}

export function SettingsSystemPage() {
  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <PageHeader
        title="Printer & Tizim"
        subtitle="Termal printer, drayver, offline sinxronlash va tizim amallari."
      />
      <PrinterTab />
      <DriverSection />
      <OfflineSettingsTab />
      <DangerWipeSection />
    </div>
  )
}

export function SettingsPage() {
  return <SettingsGeneralPage />
}

export function SettingsReceiptPage() {
  return <SettingsPage />
}

export function SettingsOfflinePage() {
  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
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
    <div className="space-y-4">
      <Card title="Kompaniya, nakladnoy va tunika">
        {error ? (
          <p className="text-[var(--color-danger)]">
            {extractErrorMessage(error)}
          </p>
        ) : (
          <>
            <dl className="grid gap-2.5 text-sm sm:grid-cols-2">
              <ReceiptField label="Kompaniya" value={form.company_name} />
              <ReceiptField label="Telefon" value={form.company_phone} />
              <ReceiptField label="Prefiks" value={form.receipt_prefix} />
              <ReceiptField label="Manzil" value={form.company_address} />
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
          <PhoneInput
            label="Telefon"
            value={form.company_phone}
            onChange={(val) =>
              setForm({ ...form, company_phone: val })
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
            Standart rulon eni (odatda 1.25 m) va 1 birlik narxi — yangi
            buyurtmada avtomatik hisoblash uchun ishlatiladi.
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

function PrinterTab() {
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({
    queryKey: ['settings', 'receipt'],
    queryFn: fetchReceiptSettings,
  })
  const {
    data: printers,
    isLoading: printersLoading,
    error: printersError,
    refetch: refetchPrinters,
  } = useQuery({
    queryKey: ['settings', 'printers'],
    queryFn: fetchSystemPrinters,
  })

  const [printerName, setPrinterName] = useState('')
  const [widthMm, setWidthMm] = useState('58')
  const [widthMode, setWidthMode] = useState<'preset' | 'custom'>('preset')
  const [savedMsg, setSavedMsg] = useState('')

  useEffect(() => {
    if (!data) return
    const w = String(parseReceiptWidthMm(data.receipt_width_mm))
    setPrinterName(data.printer_name ?? '')
    setWidthMm(w)
    setWidthMode(isPresetReceiptWidth(Number(w)) ? 'preset' : 'custom')
  }, [data])

  const mut = useMutation({
    mutationFn: () =>
      updateReceiptSettings({
        printer_name: printerName,
        receipt_width_mm: widthMm,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['settings', 'receipt'] })
      setSavedMsg('Saqlandi')
      setTimeout(() => setSavedMsg(''), 2500)
    },
  })

  if (isLoading) return <Spinner />

  return (
    <Card title="Printer va chek eni">
      {error ? (
        <p className="text-[var(--color-danger)]">
          {extractErrorMessage(error)}
        </p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-[var(--color-muted)]">
              Chek shu printerga yuboriladi. Ro‘yxat kompyuterdagi o‘rnatilgan
              printerlardan olinadi.
            </p>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={printersLoading}
              onClick={() => void refetchPrinters()}
            >
              Yangilash
            </Button>
          </div>

          {printersError ? (
            <p className="text-sm text-[var(--color-danger)]">
              {extractErrorMessage(printersError)}
            </p>
          ) : null}

          <Select
            label="Printer"
            value={printerName}
            onChange={(e) => setPrinterName(e.target.value)}
          >
            <option value="">Tanlang...</option>
            {printerName &&
            !(printers ?? []).some((p) => p.name === printerName) ? (
              <option value={printerName}>{printerName} (topilmadi)</option>
            ) : null}
            {(printers ?? []).map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
                {p.port ? ` (${p.port})` : ''}
              </option>
            ))}
          </Select>

          {(printers ?? []).length === 0 && !printersLoading ? (
            <p className="text-xs text-amber-800">
              Kompyuterda printer topilmadi. Windows sozlamalarida printer
              o‘rnatilganini tekshiring, keyin «Yangilash»ni bosing.
            </p>
          ) : null}

          <div>
            <p className="mb-1.5 block text-sm font-medium text-[var(--color-ink)]">
              Chek eni (mm)
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {RECEIPT_WIDTH_PRESETS.map((mm) => {
                const active =
                  widthMode === 'preset' && Number(widthMm) === mm
                return (
                  <button
                    key={mm}
                    type="button"
                    onClick={() => {
                      setWidthMode('preset')
                      setWidthMm(String(mm))
                    }}
                    className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                      active
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)] ring-1 ring-inset ring-[var(--color-accent)]/30'
                        : 'border-[var(--color-border)] bg-white text-[var(--color-ink)] hover:border-[var(--color-border-strong)] hover:bg-[var(--color-surface-muted)]'
                    }`}
                  >
                    {mm} mm
                  </button>
                )
              })}
              <button
                type="button"
                onClick={() => setWidthMode('custom')}
                className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                  widthMode === 'custom'
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)] ring-1 ring-inset ring-[var(--color-accent)]/30'
                    : 'border-[var(--color-border)] bg-white text-[var(--color-ink)] hover:border-[var(--color-border-strong)] hover:bg-[var(--color-surface-muted)]'
                }`}
              >
                Boshqa
              </button>
            </div>
          </div>

          {widthMode === 'custom' ? (
            <Input
              label="Custom eni (mm)"
              type="number"
              min={30}
              max={120}
              step={1}
              value={widthMm}
              onChange={(e) => setWidthMm(e.target.value)}
              placeholder="Masalan: 72"
            />
          ) : null}

          <p className="text-xs text-[var(--color-muted)]">
            Chek chop etish shu kenglikka moslashtiriladi (odatda 58 yoki 78 mm
            termal printer).
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              loading={mut.isPending}
              onClick={() => {
                if (!printerName.trim()) {
                  return
                }
                mut.mutate()
              }}
              disabled={!printerName.trim()}
            >
              Saqlash
            </Button>
            {savedMsg ? (
              <span className="text-sm font-medium text-emerald-700">
                {savedMsg}
              </span>
            ) : null}
            {mut.isError ? (
              <span className="text-sm text-[var(--color-danger)]">
                {extractErrorMessage(mut.error)}
              </span>
            ) : null}
          </div>
        </div>
      )}
    </Card>
  )
}

const XPRINTER_DRIVER_FILE = 'Xprinter.receipt.driver.2025.10.22.01.exe'

function DriverSection() {
  const driverUrl = `${import.meta.env.BASE_URL}${XPRINTER_DRIVER_FILE}`

  return (
    <Card title="Printer drayveri">
      <div className="space-y-4">
        <p className="text-sm text-[var(--color-muted)]">
          Xprinter termal chek printerlari (XP-58, XP-80 va boshqalar) uchun
          rasmiy Windows drayveri. Printer kompyuterda ko&apos;rinmasa, shu
          drayverni yuklab olib o&apos;rnating.
        </p>

        <div className="flex flex-col gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-semibold text-[var(--color-ink)]">
              Xprinter Receipt Driver
            </p>
            <p className="truncate text-xs text-[var(--color-muted)]">
              {XPRINTER_DRIVER_FILE} · 8.4 MB · Windows
            </p>
          </div>
          <a
            href={driverUrl}
            download={XPRINTER_DRIVER_FILE}
            className="font-menu inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--color-accent)] px-4 text-sm text-white shadow-[0_1px_2px_rgba(253,62,1,0.28)] transition hover:bg-[var(--color-accent-hover)]"
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            Yuklab olish
          </a>
        </div>

        <p className="text-xs text-[var(--color-muted)]">
          O&apos;rnatishdan so&apos;ng yuqoridagi «Printer va chek eni»
          bo&apos;limida «Yangilash» tugmasini bosing va printerni tanlang.
        </p>
      </div>
    </Card>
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
    <div
      className={`rounded-xl border border-[var(--color-border)]/80 bg-[var(--color-surface-muted)]/60 px-3.5 py-2.5 ${className}`}
    >
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
        {label}
      </dt>
      <dd className="mt-0.5 font-medium text-[var(--color-ink)]">
        {value || '—'}
      </dd>
    </div>
  )
}

function OfflineSettingsTab() {
  const { online, count, syncing, sync, lastSync } = useOfflineQueue()

  return (
    <div className="space-y-4">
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

const WIPE_PHRASE = 'TOZALASH'

function DangerWipeSection() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const [step, setStep] = useState<0 | 1 | 2>(0)
  const [confirmText, setConfirmText] = useState('')
  const [error, setError] = useState('')
  const [doneMsg, setDoneMsg] = useState('')

  const wipeMut = useMutation({
    mutationFn: () => wipeBusinessData(WIPE_PHRASE),
    onSuccess: (res) => {
      setStep(0)
      setConfirmText('')
      setError('')
      setDoneMsg(res.message)
      void qc.invalidateQueries()
      void clearQueue().then(() => {
        window.dispatchEvent(new Event('offline:synced'))
      })
    },
    onError: (err) => {
      setError(extractErrorMessage(err))
    },
  })

  if (user?.role !== 'admin') return null

  return (
    <Card
      title="Xavfli zona"
      className="border-rose-200/90"
    >
      <div className="space-y-3">
        <p className="text-sm text-[var(--color-muted)]">
          Barcha ish ma&apos;lumotlari (buyurtmalar, mijozlar, ombor, moliya,
          brigadalar, katalog) butunlay o&apos;chiriladi. Login profilingiz,
          xodim hisoblari va kompaniya sozlamalari saqlanadi.
        </p>
        <Button
          variant="danger"
          onClick={() => {
            setDoneMsg('')
            setError('')
            setConfirmText('')
            setStep(1)
          }}
        >
          Ma&apos;lumotlarni tozalash
        </Button>
      </div>

      <ConfirmModal
        open={step === 1}
        onClose={() => setStep(0)}
        title="Ma'lumotlar o'chirilsinmi?"
        message="Bu amal qaytarib bo'lmaydi. Buyurtmalar, mijozlar, ombor harakatlari, qarzlar, moliya yozuvlari, brigadalar va katalog tozalanadi. Profilingiz qoladi."
        confirmLabel="Davom etish"
        cancelLabel="Bekor"
        onConfirm={() => {
          setConfirmText('')
          setError('')
          setStep(2)
        }}
      />

      <Modal
        open={step === 2}
        onClose={() => {
          if (!wipeMut.isPending) setStep(0)
        }}
        title="Oxirgi tasdiq"
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              className="w-full sm:w-auto"
              disabled={wipeMut.isPending}
              onClick={() => setStep(0)}
            >
              Bekor
            </Button>
            <Button
              variant="danger"
              className="w-full sm:w-auto"
              loading={wipeMut.isPending}
              disabled={confirmText.trim().toUpperCase() !== WIPE_PHRASE}
              onClick={() => wipeMut.mutate()}
            >
              Butunlay tozalash
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-[var(--color-muted)]">
            Tasdiqlash uchun quyida{' '}
            <strong className="text-[var(--color-danger)]">{WIPE_PHRASE}</strong>{' '}
            deb yozing.
          </p>
          <Input
            label="Tasdiqlash matni"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder={WIPE_PHRASE}
            autoComplete="off"
            disabled={wipeMut.isPending}
          />
          {error ? (
            <p className="text-sm text-[var(--color-danger)]">{error}</p>
          ) : null}
        </div>
      </Modal>
    </Card>
  )
}

function BotAiSection() {
  const qc = useQueryClient()
  const [tgToken, setTgToken] = useState('')
  const [openaiKey, setOpenaiKey] = useState('')

  const { data, isLoading } = useQuery({
    queryKey: ['settings', 'bot-ai'],
    queryFn: fetchBotAiSettings,
  })

  const saveMut = useMutation({
    mutationFn: () => {
      const payload: { telegram_bot_token?: string; openai_api_key?: string } = {}
      if (tgToken.trim()) payload.telegram_bot_token = tgToken.trim()
      if (openaiKey.trim()) payload.openai_api_key = openaiKey.trim()
      return updateBotAiSettings(payload)
    },
    onSuccess: () => {
      setTgToken('')
      setOpenaiKey('')
      void qc.invalidateQueries({ queryKey: ['settings', 'bot-ai'] })
    },
  })

  const testMut = useMutation({
    mutationFn: testBotAiSettings,
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['settings', 'bot-ai'] })
      if (res.telegram_ok && res.openai_ok) {
        snackbar.success(
          `${res.telegram_message} · ${res.openai_message}`,
        )
      } else {
        if (res.telegram_ok) snackbar.success(res.telegram_message)
        else snackbar.error(res.telegram_message)
        if (res.openai_ok) snackbar.success(res.openai_message)
        else snackbar.error(res.openai_message)
      }
    },
  })

  if (isLoading) {
    return (
      <Card title="Telegram bot va OpenAI (ChatGPT)">
        <Spinner label="Yuklanmoqda..." />
      </Card>
    )
  }

  return (
    <Card
      title="Telegram bot va OpenAI (ChatGPT)"
      action={
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={data?.telegram_bot_active ? 'success' : 'default'}>
            {data?.telegram_bot_active
              ? `Bot faol${data.telegram_bot_username ? ` · @${data.telegram_bot_username}` : ''}`
              : data?.telegram_configured
                ? 'Bot kiritilgan (nofaol)'
                : 'Bot kiritilmagan'}
          </Badge>
          <Badge
            tone={
              data?.openai_active
                ? 'success'
                : data?.openai_configured
                  ? 'warning'
                  : 'default'
            }
          >
            {data?.openai_active
              ? 'OpenAI faol'
              : data?.openai_configured
                ? 'OpenAI muammo'
                : 'OpenAI kiritilmagan'}
          </Badge>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Input
              label="Telegram Bot Token"
              type="password"
              value={tgToken}
              onChange={(e) => setTgToken(e.target.value)}
              placeholder={
                data?.telegram_configured
                  ? `Joriy: ${data.telegram_token_masked}`
                  : '1234567890:ABCdef...'
              }
            />
            {data?.telegram_bot_username ? (
              <p className="text-xs text-emerald-700">
                Ulangan bot:{' '}
                <a
                  href={`https://t.me/${data.telegram_bot_username}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold underline"
                >
                  @{data.telegram_bot_username}
                </a>{' '}
                — /start bosib tekshiring
              </p>
            ) : null}
          </div>

          <div className="space-y-1">
            <Input
              label="OpenAI API Key (ChatGPT)"
              type="password"
              value={openaiKey}
              onChange={(e) => setOpenaiKey(e.target.value)}
              placeholder={
                data?.openai_configured
                  ? `Joriy: ${data.openai_key_masked}`
                  : 'sk-proj-...'
              }
            />
            {data?.openai_configured && data?.openai_status_message ? (
              <p
                className={`text-xs ${
                  data.openai_active ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {data.openai_status_message}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            loading={saveMut.isPending}
            disabled={!tgToken.trim() && !openaiKey.trim()}
            onClick={() => saveMut.mutate()}
          >
            Saqlash
          </Button>
          <Button
            variant="secondary"
            loading={testMut.isPending}
            disabled={!data?.telegram_configured && !data?.openai_configured}
            onClick={() => testMut.mutate()}
          >
            Sinash
          </Button>
        </div>
      </div>
    </Card>
  )
}
