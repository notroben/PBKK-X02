import type { ReactNode } from 'react'

const TONE = {
  error: 'bg-red-50 text-red-700',
  success: 'bg-emerald-50 text-emerald-800',
} as const

/** A short message in a box. `role="alert"` makes a screen reader read it out as soon as it appears. */
export function Alert({ tone = 'error', children }: { tone?: keyof typeof TONE; children: ReactNode }) {
  return (
    <p role="alert" className={`rounded-lg p-3 text-sm ${TONE[tone]}`}>
      {children}
    </p>
  )
}
