import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchSplitRules, previewSplit } from '../../api/finance'
import type { AllocationLine } from '../../api/orders'
import type { FinanceSplitRule } from '../../types'
import { Button } from '../ui/Button'
import { MoneyInput } from '../ui/MoneyInput'
import { formatMoney } from '../../utils/format'

export function usePaymentAllocations(enabled: boolean = true) {
  const { data: rules } = useQuery({
    queryKey: ['finance', 'split-rules'],
    queryFn: fetchSplitRules,
    enabled,
  })

  const activeRules = useMemo(
    () => (rules ?? []).filter((r) => r.is_active),
    [rules],
  )

  const [amounts, setAmounts] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!enabled || activeRules.length === 0) return
    setAmounts((prev) => {
      const next: Record<string, string> = {}
      for (const r of activeRules) {
        next[r.category_key] = prev[r.category_key] ?? ''
      }
      return next
    })
  }, [enabled, activeRules])

  const allocationSum = useMemo(
    () =>
      Object.values(amounts).reduce((s, v) => s + (Number(v) || 0), 0),
    [amounts],
  )

  function toAllocations(): AllocationLine[] {
    return Object.entries(amounts)
      .filter(([, v]) => Number(v) > 0)
      .map(([category_key, v]) => ({
        category_key,
        amount: Number(v),
      }))
  }

  async function fillFromTemplate(paymentAmount: number) {
    const rows = await previewSplit(paymentAmount)
    const next = { ...amounts }
    for (const row of rows) {
      const key =
        row.category_key ??
        activeRules.find((r) => r.label === row.label)?.category_key
      if (key && key in next) {
        next[key] = String(row.amount)
      }
    }
    setAmounts(next)
  }

  function resetAmounts() {
    const init: Record<string, string> = {}
    for (const r of activeRules) {
      init[r.category_key] = ''
    }
    setAmounts(init)
  }

  return {
    activeRules,
    amounts,
    setAmounts,
    allocationSum,
    toAllocations,
    fillFromTemplate,
    resetAmounts,
  }
}

export function PaymentAllocationFields({
  paymentAmount,
  activeRules,
  amounts,
  setAmounts,
  allocationSum,
  onFillTemplate,
  fillLoading,
}: {
  paymentAmount: number
  activeRules: FinanceSplitRule[]
  amounts: Record<string, string>
  setAmounts: (v: Record<string, string>) => void
  allocationSum: number
  onFillTemplate: () => void
  fillLoading?: boolean
}) {
  const mismatch =
    paymentAmount > 0 && Math.abs(allocationSum - paymentAmount) > 0.01

  return (
    <div className="space-y-3 rounded-lg border border-[var(--color-border)] bg-stone-50/80 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-[var(--color-ink)]">
          Kategoriya bo&apos;yicha taqsimlash
        </p>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          loading={fillLoading}
          disabled={paymentAmount <= 0}
          onClick={onFillTemplate}
        >
          Shablon bo&apos;yicha to&apos;ldirish
        </Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {activeRules.map((rule) => (
          <MoneyInput
            key={rule.category_key}
            label={rule.label}
            value={amounts[rule.category_key] ?? ''}
            onValueChange={(raw) =>
              setAmounts({
                ...amounts,
                [rule.category_key]: raw,
              })
            }
          />
        ))}
      </div>
      <p
        className={`text-sm ${mismatch ? 'text-amber-800' : 'text-emerald-700'}`}
      >
        Taqsimlangan: {formatMoney(allocationSum)} /{' '}
        {formatMoney(paymentAmount)}
        {mismatch && ' — jami to\'lov summasiga teng bo\'lishi kerak'}
      </p>
    </div>
  )
}