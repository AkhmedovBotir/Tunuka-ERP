import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  fetchLandingSettings,
  updateLandingSettings,
  uploadLandingImage,
  type LandingHeroSlide,
  type LandingSettings,
  type LandingStatItem,
  type LandingTeamMember,
} from '../api/settings'
import { extractErrorMessage } from '../api/client'
import { Button } from './ui/Button'
import { Card } from './ui/Card'
import { Input } from './ui/Input'
import { PhoneInput } from './ui/PhoneInput'
import { Spinner } from './ui/Spinner'
import { snackbar } from './ui/Snackbar'

export function LandingSettingsSection() {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: ['landing-settings'],
    queryFn: fetchLandingSettings,
  })

  const [form, setForm] = useState<LandingSettings | null>(null)
  const [uploadingIdx, setUploadingIdx] = useState<number | null>(null)

  useEffect(() => {
    if (data && !form) {
      setForm({
        ...data,
        hero_slides: Array.isArray(data.hero_slides) ? data.hero_slides : [],
      })
    }
  }, [data, form])

  const mut = useMutation({
    mutationFn: (payload: LandingSettings) => updateLandingSettings(payload),
    onSuccess: (saved) => {
      setForm({
        ...saved,
        hero_slides: Array.isArray(saved.hero_slides) ? saved.hero_slides : [],
      })
      qc.setQueryData(['landing-settings'], saved)
      qc.invalidateQueries({ queryKey: ['receipt-settings'] })
    },
  })

  if (isLoading || !form) {
    return (
      <Card title="Landing / Sayt sozlamalari">
        <Spinner label="Yuklanmoqda..." />
      </Card>
    )
  }

  const saveAction = (
    <Button
      size="sm"
      loading={mut.isPending}
      onClick={() => mut.mutate(form)}
    >
      Saqlash
    </Button>
  )

  const addHeroSlide = () => {
    setForm((prev) =>
      prev
        ? {
            ...prev,
            hero_slides: [
              ...prev.hero_slides,
              { image_url: '', badge: '', title: '', subtitle: '' },
            ],
          }
        : prev,
    )
  }

  const updateHeroSlide = (
    idx: number,
    field: keyof LandingHeroSlide,
    val: string,
  ) => {
    setForm((prev) => {
      if (!prev) return prev
      const hero_slides = prev.hero_slides.map((s, i) =>
        i === idx ? { ...s, [field]: val } : s,
      )
      return { ...prev, hero_slides }
    })
  }

  const moveHeroSlide = (idx: number, dir: -1 | 1) => {
    setForm((prev) => {
      if (!prev) return prev
      const target = idx + dir
      if (target < 0 || target >= prev.hero_slides.length) return prev
      const next = [...prev.hero_slides]
      const [moved] = next.splice(idx, 1)
      next.splice(target, 0, moved)
      return { ...prev, hero_slides: next }
    })
  }

  const removeHeroSlide = (idx: number) => {
    setForm((prev) =>
      prev
        ? { ...prev, hero_slides: prev.hero_slides.filter((_, i) => i !== idx) }
        : prev,
    )
  }

  async function handleUploadSlide(idx: number, file: File) {
    setUploadingIdx(idx)
    try {
      const res = await uploadLandingImage(file)
      updateHeroSlide(idx, 'image_url', res.url)
    } catch (err) {
      snackbar.error(extractErrorMessage(err))
    } finally {
      setUploadingIdx(null)
    }
  }

  const updateStat = (
    idx: number,
    field: keyof LandingStatItem,
    val: string,
  ) => {
    setForm((prev) => {
      if (!prev) return prev
      const stats = prev.stats.map((s, i) =>
        i === idx
          ? { ...s, [field]: field === 'value' ? Number(val) || 0 : val }
          : s,
      )
      return { ...prev, stats }
    })
  }

  const addStat = () => {
    setForm((prev) =>
      prev
        ? {
            ...prev,
            stats: [...prev.stats, { value: 0, suffix: '+', label: '' }],
          }
        : prev,
    )
  }

  const removeStat = (idx: number) => {
    setForm((prev) =>
      prev ? { ...prev, stats: prev.stats.filter((_, i) => i !== idx) } : prev,
    )
  }

  const updateTeamMember = (
    idx: number,
    field: keyof LandingTeamMember,
    val: string,
  ) => {
    setForm((prev) => {
      if (!prev) return prev
      const team = prev.team.map((m, i) =>
        i === idx ? { ...m, [field]: val } : m,
      )
      return { ...prev, team }
    })
  }

  const addTeamMember = () => {
    setForm((prev) =>
      prev
        ? {
            ...prev,
            team: [...prev.team, { name: '', role: '', exp: '', bio: '' }],
          }
        : prev,
    )
  }

  const removeTeamMember = (idx: number) => {
    setForm((prev) =>
      prev ? { ...prev, team: prev.team.filter((_, i) => i !== idx) } : prev,
    )
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 1-blok: Hero karusel slaydlari */}
      <Card
        title={`1. Bosh qism karuseli (${form.hero_slides.length} ta slayd)`}
        action={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={addHeroSlide}>
              + Slayd qo&apos;shish
            </Button>
            {saveAction}
          </div>
        }
      >
        {form.hero_slides.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-[var(--color-border)] bg-[var(--color-surface-muted)]/50 px-4 py-4">
            <p className="text-xs text-[var(--color-muted)] sm:text-sm">
              Hali karusel slaydlari qo&apos;shilmagan. Slayd qo&apos;shsangiz,
              saytning bosh qismida avtomatik aylanadigan karusel chiqadi.
            </p>
            <Button variant="secondary" size="sm" onClick={addHeroSlide}>
              + Slayd qo&apos;shish
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-[var(--color-muted)]">
              Har bir slaydga rasm yuklang yoki havola kiriting. Yorliq, sarlavha
              va tavsif ixtiyoriy.
            </p>
            <div className="grid gap-3 lg:grid-cols-2">
              {form.hero_slides.map((slide, idx) => (
                <div
                  key={idx}
                  className="space-y-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-muted)]/60 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--color-primary)]">
                      Slayd #{idx + 1}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveHeroSlide(idx, -1)}
                        className="rounded-lg border border-[var(--color-border)] bg-white px-2 py-0.5 text-xs font-semibold text-[var(--color-ink)] disabled:opacity-40"
                        title="Yuqoriga"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={idx === form.hero_slides.length - 1}
                        onClick={() => moveHeroSlide(idx, 1)}
                        className="rounded-lg border border-[var(--color-border)] bg-white px-2 py-0.5 text-xs font-semibold text-[var(--color-ink)] disabled:opacity-40"
                        title="Pastga"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => removeHeroSlide(idx)}
                        className="ml-1 text-xs font-semibold text-[var(--color-danger)] hover:underline"
                      >
                        O&apos;chirish
                      </button>
                    </div>
                  </div>

                  <div className="relative flex h-36 items-center justify-center overflow-hidden rounded-xl border border-[var(--color-border)] bg-white">
                    {slide.image_url ? (
                      <img
                        src={slide.image_url}
                        alt={slide.title || `Slayd ${idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="text-xs text-[var(--color-muted)]">
                        Rasm yuklanmagan
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center rounded-xl border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-primary)] transition hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]">
                      {uploadingIdx === idx ? 'Yuklanmoqda...' : 'Rasm yuklash'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingIdx === idx}
                        onChange={(e) => {
                          const file = e.target.files?.[0]
                          e.target.value = ''
                          if (file) void handleUploadSlide(idx, file)
                        }}
                      />
                    </label>
                    <div className="min-w-[180px] flex-1">
                      <Input
                        placeholder="yoki rasm URL (/uploads/...)"
                        value={slide.image_url}
                        onChange={(e) =>
                          updateHeroSlide(idx, 'image_url', e.target.value)
                        }
                      />
                    </div>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      label="Yorliq (ixtiyoriy)"
                      placeholder="Masalan: Yangi aksiya"
                      value={slide.badge}
                      onChange={(e) =>
                        updateHeroSlide(idx, 'badge', e.target.value)
                      }
                    />
                    <Input
                      label="Sarlavha (ixtiyoriy)"
                      placeholder="Asosiy sarlavha"
                      value={slide.title}
                      onChange={(e) =>
                        updateHeroSlide(idx, 'title', e.target.value)
                      }
                    />
                  </div>
                  <Input
                    label="Qisqa tavsif (ixtiyoriy)"
                    placeholder="Slayd tavsifi..."
                    value={slide.subtitle}
                    onChange={(e) =>
                      updateHeroSlide(idx, 'subtitle', e.target.value)
                    }
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* 2-blok: Fasonlar */}
      <Card title="2. Bizdagi fasonlar">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[var(--color-muted)] sm:text-sm">
            Landingdagi fasonlar katalogi to&apos;g&apos;ridan-to&apos;g&apos;ri{' '}
            <span className="font-semibold text-[var(--color-ink)]">
              Katalog → Fasonlar
            </span>{' '}
            bo&apos;limidan olinadi.
          </p>
          <Link to="/styles">
            <Button variant="secondary" size="sm">
              Fasonlarni boshqarish →
            </Button>
          </Link>
        </div>
      </Card>

      {/* 3-blok: Statistika raqamlari */}
      <Card
        title={`3. Statistika raqamlari (${form.stats.length} ta)`}
        action={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={addStat}>
              + Qo&apos;shish
            </Button>
            {saveAction}
          </div>
        }
      >
        {form.stats.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-[var(--color-border)] bg-[var(--color-surface-muted)]/50 px-4 py-4">
            <p className="text-xs text-[var(--color-muted)] sm:text-sm">
              Hali statistika qo&apos;shilmagan — saytda bu blok bo&apos;sh
              turadi.
            </p>
            <Button variant="secondary" size="sm" onClick={addStat}>
              + Statistika qo&apos;shish
            </Button>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {form.stats.map((stat, idx) => (
              <div
                key={idx}
                className="space-y-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-muted)]/60 p-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--color-muted)]">
                    #{idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeStat(idx)}
                    className="text-xs font-semibold text-[var(--color-danger)] hover:underline"
                  >
                    O&apos;chirish
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    label="Raqam"
                    type="number"
                    value={String(stat.value)}
                    onChange={(e) => updateStat(idx, 'value', e.target.value)}
                  />
                  <Input
                    label="Qo'shimcha"
                    placeholder="+, yil, %"
                    value={stat.suffix}
                    onChange={(e) => updateStat(idx, 'suffix', e.target.value)}
                  />
                </div>
                <Input
                  label="Nomi"
                  placeholder="Masalan: Bitkazilgan obyektlar"
                  value={stat.label}
                  onChange={(e) => updateStat(idx, 'label', e.target.value)}
                />
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* 4-blok: Jamoa haqida */}
      <Card
        title={`4. Jamoa haqida (${form.team.length} ta)`}
        action={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={addTeamMember}>
              + A&apos;zo qo&apos;shish
            </Button>
            {saveAction}
          </div>
        }
      >
        {form.team.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-[var(--color-border)] bg-[var(--color-surface-muted)]/50 px-4 py-4">
            <p className="text-xs text-[var(--color-muted)] sm:text-sm">
              Hali jamoa a&apos;zosi qo&apos;shilmagan — saytda bu qism bo&apos;sh
              turadi.
            </p>
            <Button variant="secondary" size="sm" onClick={addTeamMember}>
              + A&apos;zo qo&apos;shish
            </Button>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {form.team.map((member, idx) => (
              <div
                key={idx}
                className="space-y-2.5 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-muted)]/60 p-3.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--color-muted)]">
                    #{idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeTeamMember(idx)}
                    className="text-xs font-semibold text-[var(--color-danger)] hover:underline"
                  >
                    O&apos;chirish
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
                    label="Ism"
                    value={member.name}
                    onChange={(e) =>
                      updateTeamMember(idx, 'name', e.target.value)
                    }
                  />
                  <Input
                    label="Lavozim"
                    value={member.role}
                    onChange={(e) =>
                      updateTeamMember(idx, 'role', e.target.value)
                    }
                  />
                </div>
                <Input
                  label="Tajriba"
                  placeholder="Masalan: 8 yillik tajriba"
                  value={member.exp}
                  onChange={(e) =>
                    updateTeamMember(idx, 'exp', e.target.value)
                  }
                />
                <Input
                  label="Qisqa ma'lumot"
                  value={member.bio}
                  onChange={(e) =>
                    updateTeamMember(idx, 'bio', e.target.value)
                  }
                />
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* 5-blok: Kontaktlar & Ijtimoiy tarmoqlar */}
      <Card title="5. Kontaktlar & Ijtimoiy tarmoqlar" action={saveAction}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Kompaniya nomi"
            placeholder="Masalan: Tunika Group"
            value={form.company_name}
            onChange={(e) =>
              setForm({ ...form, company_name: e.target.value })
            }
            className="sm:col-span-2"
          />
          <PhoneInput
            label="Telefon raqam"
            value={form.phone}
            onChange={(val) => setForm({ ...form, phone: val })}
          />
          <Input
            label="Manzil"
            placeholder="Andijon viloyati..."
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
          <Input
            label="Instagram (havola yoki @username)"
            placeholder="https://instagram.com/tunikagroup"
            value={form.instagram}
            onChange={(e) => setForm({ ...form, instagram: e.target.value })}
          />
          <Input
            label="Telegram (havola yoki @username)"
            placeholder="https://t.me/tunikagroup"
            value={form.telegram}
            onChange={(e) => setForm({ ...form, telegram: e.target.value })}
          />
        </div>
      </Card>
    </div>
  )
}
