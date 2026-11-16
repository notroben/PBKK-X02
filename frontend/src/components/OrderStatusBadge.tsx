import type { OrderStatus } from '../api/orders.ts'
import { id } from '../i18n/id.ts'
import { Badge } from './Badge.tsx'

const TONE = {
  awaiting_payment: 'neutral',
  partially_paid: 'neutral',
  paid: 'accent',
  cancelled: 'muted',
  expired: 'muted',
} as const

/** An order's status in words: "Menunggu pembayaran", "Lunas", "Dibatalkan". */
export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge tone={TONE[status]}>{id.orders.status[status]}</Badge>
}
