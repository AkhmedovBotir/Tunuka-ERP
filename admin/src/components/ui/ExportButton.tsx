import { useState } from 'react'
import { downloadExport } from '../../api/exportDownload'
import { extractErrorMessage } from '../../api/client'
import { Button } from './Button'

export function ExportButton({
  path,
  params,
  filename,
  label = 'Excel',
  size = 'md',
  className,
}: {
  path: string
  params?: Record<string, string | number | boolean | null | undefined>
  filename?: string
  label?: string
  size?: 'sm' | 'md'
  className?: string
}) {
  const [loading, setLoading] = useState(false)
  const [error] = useState('')

  return (
    <div
      className={`inline-flex flex-col items-stretch gap-1 sm:items-end ${className ?? ''}`}
    >
      <Button
        type="button"
        variant="secondary"
        size={size}
        loading={loading}
        onClick={() => {
          void (async () => {
            setError('')
            setLoading(true)
            try {
              await downloadExport(path, params, filename)
            } catch (err) {
              setError(extractErrorMessage(err))
            } finally {
              setLoading(false)
            }
          })()
        }}
      >
        {!loading && (
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-emerald-700"
            aria-hidden
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
        )}
        {label}
      </Button>
    </div>
  )
}
