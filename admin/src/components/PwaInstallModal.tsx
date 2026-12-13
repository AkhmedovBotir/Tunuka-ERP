import { useState } from 'react'
import { Button } from './ui/Button'
import { Modal } from './ui/Modal'

interface PwaInstallModalProps {
  open: boolean
  onClose: () => void
  canPromptNative: boolean
  isIos: boolean
  installing: boolean
  onInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>
}

export function PwaInstallModal({
  open,
  onClose,
  canPromptNative,
  isIos,
  installing,
  onInstall,
}: PwaInstallModalProps) {
  const [statusMsg, setStatusMsg] = useState('')

  async function handleConfirm() {
    setStatusMsg('')
    const outcome = await onInstall()
    if (outcome === 'accepted') {
      setStatusMsg("Ilova muvaffaqiyatli o'rnatildi!")
      setTimeout(() => {
        setStatusMsg('')
        onClose()
      }, 900)
    } else if (outcome === 'dismissed') {
      setStatusMsg("O'rnatish bekor qilindi.")
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Ilovani o'rnatish"
      size="sm"
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Yopish
          </Button>
          {canPromptNative ? (
            <Button loading={installing} onClick={() => void handleConfirm()}>
              O&apos;rnatish
            </Button>
          ) : null}
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3.5 rounded-2xl bg-[var(--color-primary-soft)] p-3.5">
          <img
            src="/pwa-192.png"
            alt="Tunika ERP"
            className="size-14 shrink-0 rounded-2xl shadow-xs"
          />
          <div>
            <p className="font-display text-base font-bold text-[var(--color-primary)]">
              Tunika ERP
            </p>
            <p className="text-xs text-[var(--color-muted)]">
              App Store, Google Play yoki .exe o&apos;rnatishsiz to&apos;g&apos;ridan-to&apos;g&apos;ri
              ish stoli va telefon ekraniga o&apos;rnatiladi.
            </p>
          </div>
        </div>

        <ul className="space-y-1.5 text-sm text-[var(--color-ink)]">
          <li>• Bir bosishda alohida ilova oynasida ochiladi</li>
          <li>• Internet sekinlashganda ham tez ishlaydi</li>
          <li>• Doim eng so&apos;nggi versiyada avtomatik yangilanadi</li>
        </ul>

        {canPromptNative ? (
          <p className="text-xs text-[var(--color-muted)]">
            Pastdagi <strong>O&apos;rnatish</strong> tugmasini bosing va brauzer
            tasdiqlash oynasida tasdiqlang.
          </p>
        ) : isIos ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <p className="font-semibold">iPhone / iPad uchun:</p>
            <p className="mt-1">
              1. Safari pastidagi <strong>Ulashish (Share)</strong> tugmasini bosing.
            </p>
            <p className="mt-0.5">
              2. <strong>&laquo;Uy ekraniga qo&apos;shish&raquo;</strong> (Add to Home
              Screen) bandini tanlang.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-[var(--color-border)] bg-stone-50 p-3 text-xs text-[var(--color-muted)]">
            Brauzer manzil satridagi <strong>O&apos;rnatish</strong> belgisini (yoki
            menyu → <strong>Ilovani o&apos;rnatish</strong>) bosib o&apos;rnatishingiz
            mumkin.
          </div>
        )}

        {statusMsg ? (
          <p className="text-center text-xs font-semibold text-emerald-700">
            {statusMsg}
          </p>
        ) : null}
      </div>
    </Modal>
  )
}
