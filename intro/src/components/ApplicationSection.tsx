import {
  CheckCircle2,
  MapPin,
  Phone,
  Send,
} from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import type { PublicStyle } from './StylesSection'

function normalizeSocialUrl(
  raw: string,
  baseUrl: string,
): { href: string; display: string } | null {
  const val = raw.trim()
  if (!val) return null
  if (/^https?:\/\//i.test(val)) {
    const clean = val.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')
    return { href: val, display: clean }
  }
  const handle = val.replace(/^@/, '')
  return { href: `${baseUrl}${handle}`, display: `@${handle}` }
}

export function ApplicationSection({
  styles,
  selectedStyle,
  phone: contactPhone,
  address,
  instagram,
  telegram,
}: {
  styles: PublicStyle[]
  selectedStyle: string
  phone: string
  address: string
  instagram: string
  telegram: string
}) {
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('+998 ')
  const [styleName, setStyleName] = useState(selectedStyle)
  const [clientAddress, setClientAddress] = useState('')
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  useEffect(() => {
    if (selectedStyle) setStyleName(selectedStyle)
  }, [selectedStyle])

  const ig = normalizeSocialUrl(instagram, 'https://instagram.com/')
  const tg = normalizeSocialUrl(telegram, 'https://t.me/')
  const telHref = `tel:${contactPhone.replace(/[^\d+]/g, '')}`

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!fullName.trim() || phone.replace(/\D/g, '').length < 9) {
      toast.error('Iltimos, ism va telefon raqamingizni to‘liq kiriting')
      return
    }
    setSubmitting(true)
    try {
      const res = await fetch('/api/v1/settings/landing/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName.trim(),
          phone: phone.trim(),
          style_name: styleName,
          address: clientAddress.trim(),
          notes: notes.trim(),
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => null)
        throw new Error(err?.detail || 'Xatolik yuz berdi')
      }
      setSubmitted(true)
      toast.success('Arizangiz qabul qilindi! Tez orada bog‘lanamiz.')
      setFullName('')
      setPhone('+998 ')
      setClientAddress('')
      setNotes('')
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Ariza yuborishda xatolik',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section id="ariza" className="relative py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="grid gap-10 lg:grid-cols-5 lg:items-start">
          {/* Left info & contacts */}
          <div className="lg:col-span-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
              <Send className="size-3.5" />
              Bepul maslahat va o‘lchov
            </span>
            <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-[#012b60] sm:text-4xl">
              Ariza yuborish
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              Ma’lumotlaringizni qoldiring — mutaxassisimiz 15 daqiqa ichida
              qo‘ng‘iroq qilib, aniq narx va o‘lchov vaqtini kelishib oladi.
            </p>

            <div className="mt-6 space-y-3">
              {contactPhone ? (
                <a
                  href={telHref}
                  className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-orange-300"
                >
                  <span className="flex size-10 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                    <Phone className="size-5" />
                  </span>
                  <div>
                    <p className="text-xs text-slate-500">Aloqa markazi</p>
                    <p className="text-sm font-bold text-[#012b60]">
                      {contactPhone}
                    </p>
                  </div>
                </a>
              ) : null}

              {address ? (
                <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-blue-50 text-[#012b60]">
                    <MapPin className="size-5" />
                  </span>
                  <div>
                    <p className="text-xs text-slate-500">Manzil</p>
                    <p className="text-sm font-bold text-[#012b60]">
                      {address}
                    </p>
                  </div>
                </div>
              ) : null}

              {(ig || tg) ? (
                <div className="grid grid-cols-2 gap-3">
                  {ig ? (
                    <a
                      href={ig.href}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs transition hover:border-pink-300 hover:bg-pink-50/40"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-pink-50 text-pink-600">
                        <svg
                          className="size-4"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden
                        >
                          <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                          <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                          <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                        </svg>
                      </span>
                      <div className="min-w-0">
                        <p className="text-[11px] text-slate-500">Instagram</p>
                        <p className="truncate text-xs font-bold text-[#012b60]">
                          {ig.display}
                        </p>
                      </div>
                    </a>
                  ) : null}
                  {tg ? (
                    <a
                      href={tg.href}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs transition hover:border-sky-300 hover:bg-sky-50/40"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                        <Send className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[11px] text-slate-500">Telegram</p>
                        <p className="truncate text-xs font-bold text-[#012b60]">
                          {tg.display}
                        </p>
                      </div>
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          {/* Right form */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_8px_30px_rgba(1,43,96,0.06)] sm:p-8 lg:col-span-3">
            {submitted ? (
              <div className="flex flex-col items-center py-8 text-center">
                <span className="flex size-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="size-8" />
                </span>
                <h3 className="mt-4 text-xl font-bold text-[#012b60]">
                  Arizangiz yuborildi!
                </h3>
                <p className="mt-1.5 max-w-sm text-sm text-slate-600">
                  Operatorimiz tez orada siz bilan bog‘lanadi.
                </p>
                <button
                  type="button"
                  onClick={() => setSubmitted(false)}
                  className="mt-6 rounded-xl bg-slate-100 px-4 py-2 text-xs font-semibold text-[#012b60] transition hover:bg-slate-200"
                >
                  Yana ariza yuborish
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Ismingiz *
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Masalan: Murodil aka"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-orange-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Telefon raqam *
                    </label>
                    <div className="flex overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70 focus-within:border-orange-500 focus-within:bg-white">
                      <span className="flex shrink-0 select-none items-center border-r border-slate-200 bg-slate-100/90 px-3 text-sm font-semibold text-slate-700">
                        +998
                      </span>
                      <input
                        type="tel"
                        inputMode="numeric"
                        required
                        value={(() => {
                          const d = phone.replace(/\D/g, '').replace(/^998/, '').slice(0, 9)
                          return [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)]
                            .filter(Boolean)
                            .join(' ')
                        })()}
                        onChange={(e) => {
                          const d = e.target.value.replace(/\D/g, '').slice(0, 9)
                          setPhone(d ? `+998${d}` : '')
                        }}
                        placeholder="90 123 45 67"
                        className="w-full min-w-0 bg-transparent px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Fason tanlang
                    </label>
                    <select
                      value={styleName}
                      onChange={(e) => setStyleName(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 focus:border-orange-500 focus:bg-white focus:outline-none"
                    >
                      <option value="">Fason tanlang...</option>
                      {styles.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                          {s.category_name ? ` (${s.category_name})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Manzil *
                    </label>
                    <input
                      type="text"
                      required
                      value={clientAddress}
                      onChange={(e) => setClientAddress(e.target.value)}
                      placeholder="Masalan: Andijon sh., Bog‘ishamol 12"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-orange-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Qo‘shimcha izoh
                  </label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Rang yoki qo‘shimcha istaklar..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-orange-500 focus:bg-white focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-orange-500 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-orange-500/20 transition hover:bg-orange-600 active:scale-[0.99] disabled:opacity-60"
                >
                  <Send className="size-4" />
                  {submitting ? 'Yuborilmoqda...' : 'Ariza yuborish'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
