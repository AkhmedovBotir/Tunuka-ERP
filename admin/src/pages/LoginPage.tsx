import { motion } from 'framer-motion'
import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { extractErrorMessage } from '../api/client'
import { BrandLogo } from '../components/BrandLogo'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Input'

export function LoginPage() {
  const { login, isAuthenticated, isLoading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: { pathname: string } })?.from
    ?.pathname

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (!isLoading && isAuthenticated) {
    return <Navigate to={from ?? '/'} replace />
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await login(username.trim(), password)
      navigate(from ?? '/', { replace: true })
    } catch (err) {
      setError(extractErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="relative flex min-h-svh items-center justify-center overflow-hidden px-4 py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#011f47] via-[var(--color-primary)] to-[#02387a]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-24 -top-24 size-[28rem] rounded-full bg-[var(--color-accent)]/20 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-32 -left-16 size-[24rem] rounded-full bg-sky-300/15 blur-3xl"
      />

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className="relative z-10 w-full max-w-[400px]"
      >
        <div className="mb-7 flex flex-col items-center text-center">
          <BrandLogo className="mb-3 max-w-[200px]" />
          <p className="font-display text-xs font-semibold tracking-[0.25em] text-white/65 uppercase">
            ERP Tizimi
          </p>
        </div>

        <div className="overflow-hidden rounded-2xl border border-white/15 bg-white p-6 shadow-2xl shadow-black/30 sm:p-7">
          <div className="mb-5">
            <h1 className="font-display text-lg font-bold text-[var(--color-primary)]">
              Hisobga kirish
            </h1>
            <p className="mt-0.5 text-xs text-[var(--color-muted)]">
              Davom etish uchun login va parolingizni kiriting.
            </p>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <Input
              label="Login"
              name="username"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin"
              required
            />
            <Input
              label="Parol"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
            />
            <Button
              type="submit"
              size="lg"
              className="mt-1 w-full"
              loading={submitting}
            >
              Kirish
            </Button>
          </form>
        </div>
      </motion.div>
    </div>
  )
}
