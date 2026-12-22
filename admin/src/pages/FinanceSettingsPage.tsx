import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  fetchSplitRules,
  updateSplitRules,
} from '../api/finance'
import { extractErrorMessage } from '../api/client'
import { IconPlus, IconTrash } from '../components/icons'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Input } from '../components/ui/Input'
import { PageHeader } from '../components/ui/PageHeader'
import { Spinner } from '../components/ui/Spinner'
import { formatMoney } from '../utils/format'

type DraftRule = {
  key: string
  category_key: string
  label: string
  percent: string
}

function slugify(label: string, fallback: string): string {
  const raw = label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\u0400-\u04FF]+/gi, '_')
    .replace(/^_+|_+$/g, '')
  return (raw || fallback).slice(0, 64)
}

export function FinanceSettingsPage() {
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({
    queryKey: ['finance', 'split-rules'],
    queryFn: fetchSplitRules,
  })
  const [drafts, setDrafts] = useState<DraftRule[]>([])
  const [formError, setFormError] = useState('')
  const [exampleAmount, setExampleAmount] = useState('1000000')

  useEffect(() => {
    if (!data) return
    const active = data.filter((r) => r.is_active)
    setDrafts(
      active.map((r, i) => ({
        key: `${r.id}-${i}`,
        category_key: r.category_key,
        label: r.label,
        percent: String(Number(r.percent) || 0),
      })),
    )
    setFormError('')
  }, [data])

  const totalPct = useMemo(
    () =>
      drafts.reduce((sum, d) => sum + (Number(d.percent.replace(',', '.')) || 0), 0),
    [drafts],
  )
  const example = Number(String(exampleAmount).replace(/\s/g, '').replace(',', '.')) || 0
  const previewRows = useMemo(() => {
    let allocated = 0
    return drafts.map((d, i) => {
      const pct = Number(d.percent.replace(',', '.')) || 0
      let amount: number
      if (i === drafts.length - 1) {
        amount = Math.round(example - allocated)
      } else {
        amount = Math.round((example * pct) / 100)
        allocated += amount
      }
      return { ...d, pct, amount }
    })
  }, [drafts, example])

  const saveMut = useMutation({
    mutationFn: () => {
      if (drafts.length === 0) {
        throw new Error('Kamida bitta qism kerak')
      }
      for (const d of drafts) {
        if (!d.label.trim()) throw new Error('Har bir qismda nom bo‘lishi kerak')
      }
      const rounded = Math.round(totalPct * 10000) / 10000
      if (Math.abs(rounded - 100) > 0.0001) {
        throw new Error(`Foizlar jami 100% bo‘lishi kerak (hozir ${rounded}%)`)
      }
      const usedKeys = new Set<string>()
      const payload = drafts.map((d, idx) => {
        let key = d.category_key.trim().toLowerCase()
        if (!key) key = slugify(d.label, `cat_${idx + 1}`)
        let unique = key
        let n = 2
        while (usedKeys.has(unique)) {
          unique = `${key}_${n}`
          n += 1
        }
        usedKeys.add(unique)
        return {
          category_key: unique,
          label: d.label.trim(),
          percent: Number(d.percent.replace(',', '.')) || 0,
          is_active: true,
          sort_order: idx + 1,
        }
      })
      return updateSplitRules(payload)
    },
    onSuccess: () => {
      setFormError('')
      void qc.invalidateQueries({ queryKey: ['finance', 'split-rules'] })
      void qc.invalidateQueries({ queryKey: ['finance'] })
    },
    onError: (err) => setFormError(extractErrorMessage(err)),
  })

  function addRow() {
    setDrafts((prev) => [
      ...prev,
      {
        key: `new-${Date.now()}`,
        category_key: '',
        label: '',
        percent: '0',
      },
    ])
  }

  function removeRow(key: string) {
    setDrafts((prev) => prev.filter((d) => d.key !== key))
  }

  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <PageHeader
        title="Moliya sozlamalari"
        subtitle="Buyurtmadan harajatdan ortgan summa qayerga ketishini foizlarda belgilang."
        actions={
          <Link
            to="/finance/stats"
            className="text-sm font-medium text-[var(--color-accent)] hover:underline"
          >
            Statistikaga qaytish
          </Link>
        }
      />

      {isLoading ? (
        <Spinner label="Sozlamalar yuklanmoqda..." />
      ) : error ? (
        <Card>
          <p className="text-sm text-[var(--color-danger)]">
            {extractErrorMessage(error)}
          </p>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-5">
          <Card title="Foiz taqsimoti" className="lg:col-span-3">
            <div className="space-y-4">
              <p className="text-sm text-[var(--color-muted)]">
                Masalan: Tonika 50%, Ustanovka 20%, Foyda 20%, Marketing 10%. Jami
                doim 100% bo‘lishi shart.
              </p>

              <div className="space-y-3">
                {drafts.map((d) => (
                  <div
                    key={d.key}
                    className="grid gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-3 sm:grid-cols-[1fr_120px_auto] sm:items-end"
                  >
                    <Input
                      label="Qism nomi"
                      value={d.label}
                      onChange={(e) =>
                        setDrafts((prev) =>
                          prev.map((row) =>
                            row.key === d.key
                              ? { ...row, label: e.target.value }
                              : row,
                          ),
                        )
                      }
                      placeholder="Masalan: Foyda"
                    />
                    <Input
                      label="Foiz %"
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      value={d.percent}
                      onChange={(e) =>
                        setDrafts((prev) =>
                          prev.map((row) =>
                            row.key === d.key
                              ? { ...row, percent: e.target.value }
                              : row,
                          ),
                        )
                      }
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      className="sm:mb-0.5"
                      onClick={() => removeRow(d.key)}
                      disabled={drafts.length <= 1}
                    >
                      <IconTrash size={16} />
                    </Button>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button type="button" variant="secondary" onClick={addRow}>
                  <IconPlus size={16} />
                  Qism qo‘shish
                </Button>
                <p
                  className={`text-sm font-semibold ${
                    Math.abs(totalPct - 100) < 0.0001
                      ? 'text-emerald-700'
                      : 'text-amber-800'
                  }`}
                >
                  Jami: {totalPct}%
                </p>
              </div>

              {formError ? (
                <p className="text-sm text-[var(--color-danger)]">{formError}</p>
              ) : null}

              <div className="flex justify-end">
                <Button
                  type="button"
                  loading={saveMut.isPending}
                  onClick={() => saveMut.mutate()}
                >
                  Saqlash
                </Button>
              </div>
            </div>
          </Card>

          <Card title="Misoli" className="lg:col-span-2">
            <div className="space-y-4">
              <Input
                label="Ortiqcha summa (misol)"
                value={exampleAmount}
                onChange={(e) => setExampleAmount(e.target.value)}
              />
              <p className="text-xs text-[var(--color-muted)]">
                Bu summa foizlarga qanday bo‘linishini ko‘rsatadi.
              </p>
              <ul className="space-y-2">
                {previewRows.map((r) => (
                  <li
                    key={r.key}
                    className="flex items-center justify-between rounded-xl border border-[var(--color-border)] px-3 py-2.5 text-sm"
                  >
                    <div>
                      <p className="font-medium text-[var(--color-ink)]">
                        {r.label.trim() || 'Nomsiz'}
                      </p>
                      <p className="text-xs text-[var(--color-muted)]">{r.pct}%</p>
                    </div>
                    <p className="font-semibold text-[var(--color-accent)]">
                      {formatMoney(r.amount)}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
