import type { PaymentStatus } from '../api/payments.ts'
import { id } from '../i18n/id.ts'
import { Badge } from './Badge.tsx'

const TONE = {
  pending: 'neutral',
  settled: 'accent',
  rejected: 'danger',
  voided: 'muted',
} as const

/** A payment's status in words: "Menunggu verifikasi", "Diterima", "Ditolak", "Dibatalkan". */
export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return <Badge tone={TONE[status]}>{id.payments.status[status]}</Badge>
}
