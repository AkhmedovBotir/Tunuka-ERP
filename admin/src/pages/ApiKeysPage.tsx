import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createApiKey,
  fetchApiKeys,
  revokeApiKey,
  type ApiKeyCreated,
  type ApiKeyItem,
} from '../api/settings'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ConfirmModal } from '../components/ui/ConfirmModal'
import { EmptyState } from '../components/ui/EmptyState'
import { Input } from '../components/ui/Input'
import { Modal } from '../components/ui/Modal'
import { PageHeader } from '../components/ui/PageHeader'
import { Spinner } from '../components/ui/Spinner'
import { snackbar } from '../components/ui/Snackbar'
import { formatDateTime } from '../utils/format'

const PUBLIC_API_URL = 'https://api.tunikagroup.uz/api/v1/integrations/target-leads'

function buildCurlSnippet(apiKeyPlaceholder: string): string {
  return `curl --user "api:${apiKeyPlaceholder}" \\
  --request POST "${PUBLIC_API_URL}" \\
  --header "Content-Type: application/json" \\
  --header "Accept: application/json" \\
  --data '{
    "client_full_name": "Ali Valiyev",
    "customer_phone": "+998901234567",
    "stream_id": 123
  }'`
}

export function SettingsApiKeysPage() {
  const qc = useQueryClient()
  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState('Yuboraman')
  const [createdKey, setCreatedKey] = useState<ApiKeyCreated | null>(null)
  const [revealedIds, setRevealedIds] = useState<Record<number, boolean>>({})
  const [revokeTarget, setRevokeTarget] = useState<{
    item: ApiKeyItem
    permanent: boolean
  } | null>(null)

  const { data: keys, isLoading } = useQuery({
    queryKey: ['settings', 'api-keys'],
    queryFn: fetchApiKeys,
  })

  const activeKeys = (keys ?? []).filter((k) => k.is_active)
  const revokedKeys = (keys ?? []).filter((k) => !k.is_active)

  const createMut = useMutation({
    mutationFn: () => createApiKey({ name: name.trim(), scopes: ['leads:write'] }),
    onSuccess: (res) => {
      setCreateOpen(false)
      setName('Yuboraman')
      setCreatedKey(res)
      void qc.invalidateQueries({ queryKey: ['settings', 'api-keys'] })
    },
  })

  const revokeMut = useMutation({
    mutationFn: ({ id, permanent }: { id: number; permanent: boolean }) =>
      revokeApiKey(id, permanent),
    onSuccess: () => {
      setRevokeTarget(null)
      void qc.invalidateQueries({ queryKey: ['settings', 'api-keys'] })
    },
  })

  async function copyText(text: string, msg: string) {
    try {
      await navigator.clipboard.writeText(text)
      snackbar.success(msg)
    } catch {
      snackbar.error("Nusxalab bo'lmadi")
    }
  }

  const primaryActiveKey =
    createdKey?.api_key ?? activeKeys.find((k) => k.api_key)?.api_key ?? 'SIZNING_API_KALITINGIZ'
  const curlText = buildCurlSnippet(primaryActiveKey)

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <PageHeader
        title="API integratsiyalar"
        subtitle="Yuboraman va boshqa tashqi platformalardan target leadlarni avtomatik qabul qilish."
        actions={
          <Button onClick={() => setCreateOpen(true)}>+ Yangi API kalit</Button>
        }
      />

      {isLoading ? (
        <Card>
          <Spinner label="API kalitlar yuklanmoqda..." />
        </Card>
      ) : activeKeys.length === 0 && revokedKeys.length === 0 ? (
        <Card>
          <EmptyState
            title="Hali API kalit yaratilmagan"
            description="Yuboraman integratsiyasi uchun birinchi API kalitingizni yarating."
            action={
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                + Yangi API kalit
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {activeKeys.length > 0 && (
            <div className="grid gap-4 lg:grid-cols-2">
              {activeKeys.map((k) => {
                const isRevealed = Boolean(revealedIds[k.id])
                const displayKey =
                  isRevealed && k.api_key
                    ? k.api_key
                    : `${k.key_prefix}••••••••••••••••••••••••`
                return (
                  <Card key={k.id}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="truncate font-display text-base font-bold text-[var(--color-primary)]">
                            {k.name}
                          </h3>
                          <Badge tone="success">Faol</Badge>
                        </div>
                        <p className="mt-1 text-xs text-[var(--color-muted)]">
                          Yaratilgan: {formatDateTime(k.created_at)} ·{' '}
                          {k.last_used_at
                            ? `Oxirgi so'rov: ${formatDateTime(k.last_used_at)}`
                            : 'Hali so‘rov kelmagan'}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          setRevokeTarget({ item: k, permanent: false })
                        }
                      >
                        Bekor qilish
                      </Button>
                    </div>

                    <div className="mt-4 flex items-center gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-muted)] px-3 py-2.5">
                      <code className="min-w-0 flex-1 truncate font-mono text-xs font-semibold text-[var(--color-ink)]">
                        {displayKey}
                      </code>
                      {k.api_key ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedIds((prev) => ({
                                ...prev,
                                [k.id]: !prev[k.id],
                              }))
                            }
                            aria-label={isRevealed ? 'Yashirish' : "Ko'rsatish"}
                            className="rounded-lg p-1.5 text-[var(--color-muted)] transition hover:bg-white hover:text-[var(--color-ink)]"
                          >
                            {isRevealed ? (
                              <svg
                                width="16"
                                height="16"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                                <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                                <line x1="1" y1="1" x2="23" y2="23" />
                              </svg>
                            ) : (
                              <svg
                                width="16"
                                height="16"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                <circle cx="12" cy="12" r="3" />
                              </svg>
                            )}
                          </button>
                          <Button
                            size="sm"
                            onClick={() =>
                              void copyText(k.api_key!, 'API kalit nusxalandi')
                            }
                          >
                            Nusxalash
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </Card>
                )
              })}
            </div>
          )}

          {revokedKeys.length > 0 && (
            <Card title={`Bekor qilingan kalitlar (${revokedKeys.length})`}>
              <div className="divide-y divide-[var(--color-border)]/70">
                {revokedKeys.map((k) => (
                  <div
                    key={k.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-[var(--color-ink)]">
                          {k.name}
                        </span>
                        <Badge tone="danger">Bekor qilingan</Badge>
                      </div>
                      <p className="mt-0.5 font-mono text-xs text-[var(--color-muted)]">
                        {k.key_prefix}•••••• · {formatDateTime(k.created_at)}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        setRevokeTarget({ item: k, permanent: true })
                      }
                    >
                      O&apos;chirish
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      <Card
        title="Yuboraman integratsiya yo‘riqnomasi"
        action={
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void copyText(curlText, 'cURL namuna nusxalandi')}
          >
            cURL nusxalash
          </Button>
        }
      >
        <div className="space-y-3 text-sm text-[var(--color-muted)]">
          <p>
            Yuboraman adminiga quyidagi tayyor so‘rovni yuboring. Kelgan barcha
            arizalar avtomatik{' '}
            <strong className="text-[var(--color-ink)]">
              Leadlar → Targetdan leadlar
            </strong>{' '}
            bo‘limiga tushadi.
          </p>
          <div className="overflow-x-auto rounded-xl border border-[var(--color-border)] bg-slate-950 p-4 text-xs text-slate-100">
            <pre className="font-mono leading-relaxed">{curlText}</pre>
          </div>
          <p className="text-xs">
            Eslatma:{' '}
            <code className="font-mono text-[var(--color-ink)]">
              --user &quot;api:KALIT&quot;
            </code>{' '}
            o‘rniga{' '}
            <code className="font-mono text-[var(--color-ink)]">
              X-API-Key: KALIT
            </code>{' '}
            headeri ham ishlaydi.
          </p>
        </div>
      </Card>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Yangi API kalit yaratish"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Bekor qilish
            </Button>
            <Button
              loading={createMut.isPending}
              disabled={!name.trim()}
              onClick={() => createMut.mutate()}
            >
              Yaratish
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label="Integratsiya nomi"
            placeholder="Masalan: Yuboraman"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
          <p className="text-xs text-[var(--color-muted)]">
            Yaratilgan kalitni kartochkadan istalgan vaqtda ko‘rish va nusxalash
            mumkin.
          </p>
        </div>
      </Modal>

      <Modal
        open={createdKey != null}
        onClose={() => setCreatedKey(null)}
        title="API kalit yaratildi"
        footer={
          <Button onClick={() => setCreatedKey(null)}>Yopish</Button>
        }
      >
        {createdKey && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--color-muted)]">
              Yangi API kalit tayyor. Uni nusxalab Yuboraman adminiga berishingiz
              mumkin.
            </p>
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
              <code className="min-w-0 flex-1 break-all font-mono text-xs font-semibold text-emerald-900">
                {createdKey.api_key}
              </code>
              <Button
                size="sm"
                onClick={() =>
                  void copyText(createdKey.api_key, 'API kalit nusxalandi')
                }
              >
                Nusxalash
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={revokeTarget != null}
        onClose={() => setRevokeTarget(null)}
        title={
          revokeTarget?.permanent
            ? "API kalitni o'chirish"
            : 'API kalitni bekor qilish'
        }
        message={
          revokeTarget?.permanent
            ? `«${revokeTarget.item.name}» kaliti ro'yxatdan butunlay o'chiriladi.`
            : `«${revokeTarget?.item.name ?? ''}» kaliti bekor qilinsa, undan foydalanayotgan integratsiya darhol to'xtaydi.`
        }
        confirmLabel={revokeTarget?.permanent ? "O'chirish" : 'Bekor qilish'}
        cancelLabel="Orqaga"
        loading={revokeMut.isPending}
        onConfirm={() => {
          if (revokeTarget) {
            revokeMut.mutate({
              id: revokeTarget.item.id,
              permanent: revokeTarget.permanent,
            })
          }
        }}
      />
    </div>
  )
}
