import type { ReactNode } from 'react'

const TONE = {
  neutral: 'bg-stone-100 text-stone-700',
  accent: 'bg-accent text-white',
  muted: 'bg-stone-200 text-stone-500',
  danger: 'bg-red-50 text-red-700',
} as const

/** A small label such as "3 jam", "Paket teratas" or "Nonaktif". */
export function Badge({ tone = 'neutral', children }: { tone?: keyof typeof TONE; children: ReactNode }) {
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${TONE[tone]}`}>{children}</span>
  )
}
