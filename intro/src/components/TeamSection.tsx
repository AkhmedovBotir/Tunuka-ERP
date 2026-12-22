import NumberFlow from '@number-flow/react'
import { motion } from 'framer-motion'
import { Award, ShieldCheck, Truck, Users } from 'lucide-react'
import Tilt from 'react-parallax-tilt'

export interface LandingStatItem {
  value: number
  suffix: string
  label: string
}

export interface LandingTeamMember {
  name: string
  role: string
  exp: string
  bio: string
}

const TONES = [
  'from-[#012b60] to-blue-800',
  'from-orange-500 to-amber-500',
  'from-emerald-600 to-teal-600',
  'from-slate-700 to-slate-900',
]

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'TG'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[1][0]).toUpperCase()
}

const GUARANTEES = [
  {
    icon: ShieldCheck,
    title: 'Original xomashyo',
    desc: '0.40 mm dan 0.55 mm gacha sertifikatlangan, zangga chidamli po‘lat.',
  },
  {
    icon: Truck,
    title: 'Tezkor yetkazib berish',
    desc: 'O‘lchovdan so‘ng 24–48 soat ichida tayyorlab obyektga yetkazamiz.',
  },
  {
    icon: Award,
    title: 'Kafolatli o‘rnatish',
    desc: 'Tajribali brigadalarimiz har bir tomga rasmiy kafolat beradi.',
  },
]

export function TeamSection({
  companyName,
  stats,
  team,
}: {
  companyName: string
  stats: LandingStatItem[]
  team: LandingTeamMember[]
}) {
  return (
    <section
      id="jamoa"
      className="relative border-y border-slate-200 bg-white py-20 sm:py-28"
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-[#012b60] ring-1 ring-inset ring-blue-200">
            <Users className="size-3.5" />
            Jamoa haqida
          </span>
          <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-[#012b60] sm:text-4xl">
            Tajribali jamoa va ishonchli natija
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-base">
            {companyName} — zamonaviy uskunalar, aniq hisob-kitob va o‘z ishining
            ustalari jamlangan jamoa.
          </p>
        </div>

        {/* Animated counters */}
        {stats.length > 0 ? (
          <div className="mt-10 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {stats.map((s) => (
              <div
                key={s.label}
                className="rounded-2xl border border-slate-200 bg-[#f8fafc] p-5"
              >
                <div className="flex items-baseline gap-0.5 text-3xl font-extrabold tracking-tight text-[#012b60] sm:text-4xl">
                  <NumberFlow value={s.value} />
                  <span className="text-orange-500">{s.suffix}</span>
                </div>
                <p className="mt-1.5 text-xs font-medium text-slate-600 sm:text-sm">
                  {s.label}
                </p>
              </div>
            ))}
          </div>
        ) : null}

        {/* Guarantees */}
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {GUARANTEES.map((g) => (
            <div
              key={g.title}
              className="flex items-start gap-3.5 rounded-2xl border border-slate-200/80 bg-[#f8fafc] p-5"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-600">
                <g.icon className="size-5" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-[#012b60]">{g.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {g.desc}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Team cards */}
        {team.length > 0 ? (
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {team.map((member, idx) => (
              <motion.div
                key={`${member.name}-${idx}`}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.4, delay: idx * 0.06 }}
              >
                <Tilt tiltMaxAngleX={5} tiltMaxAngleY={5} className="h-full">
                  <div className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-orange-300 hover:shadow-md">
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-sm font-black text-white shadow-sm ${TONES[idx % TONES.length]}`}
                      >
                        {initialsOf(member.name)}
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-bold text-[#012b60]">
                          {member.name}
                        </h3>
                        <p className="truncate text-xs font-semibold text-orange-600">
                          {member.role}
                        </p>
                      </div>
                    </div>
                    {member.bio ? (
                      <p className="mt-3.5 flex-1 text-xs leading-relaxed text-slate-600">
                        {member.bio}
                      </p>
                    ) : null}
                    {member.exp ? (
                      <span className="mt-4 inline-flex w-fit rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                        {member.exp}
                      </span>
                    ) : null}
                  </div>
                </Tilt>
              </motion.div>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  )
}
