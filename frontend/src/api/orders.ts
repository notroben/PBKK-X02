import { toQuery } from '../lib/query.ts'
import { request } from './http.ts'
import type { Payment, PaymentMethod } from './payments.ts'
import type { Paginated } from './types.ts'

/** Quotes, orders and invoices (TECHNICAL_DESIGN.md §7.2). Every call here needs an account. */

export type OrderStatus = 'awaiting_payment' | 'partially_paid' | 'paid' | 'cancelled' | 'expired'

export const ORDER_STATUSES: readonly OrderStatus[] = [
  'awaiting_payment',
  'partially_paid',
  'paid',
  'cancelled',
  'expired',
]

export type PaymentChoice = 'full' | 'dp'

export interface AddonSelection {
  code: string
  qty: number
}

/** What a customer picks. Never a price: the server prices it from the catalogue. */
export interface QuoteRequest {
  serviceSlug: string
  packageCode: string
  addons: AddonSelection[]
  paymentChoice: PaymentChoice
  /** The city and the date go together: send both or neither. */
  locationId?: string
  eventDate?: string
}

export interface QuoteLine {
  kind: 'package' | 'addon'
  code: string
  label: string
  qty: number
  unitPrice: number
  lineTotal: number
}

export interface Quote {
  lines: QuoteLine[]
  total: number
  paymentChoice: PaymentChoice
  /** The deposit that locks the date. */
  dpRequired: number
  /** What to pay now: the deposit for `dp`, the whole total for `full`. */
  amountDueNow: number
  /** Whether a deposit may be chosen for the date. `null` while no date has been chosen. */
  dpAllowed: boolean | null
  /** For a deposit: when the rest is due. */
  balanceDueBy: string | null
}

export interface OrderRequest extends QuoteRequest {
  locationId: string
  eventDate: string
  /** `19:00`, Jakarta time. */
  eventStartTime: string
  eventAddress: string
  customerName: string
  customerWhatsapp: string
  billingName?: string
  billingAddress?: string
}

export interface OrderSummary {
  id: string
  code: string
  status: OrderStatus
  eventDate: string
  city: string
  packageLabel: string
  total: number
  amountPaid: number
  dateLocked: boolean
  createdAt: string
}

export interface StaffOrderSummary extends OrderSummary {
  customerName: string
  customerWhatsapp: string
  paymentChoice: PaymentChoice
}

export interface InvoiceSummary {
  id: string
  /** 1 is the opening bill; 2, 3 … record a payment each. */
  seq: number
  number: string
  issuedAt: string
  paymentId: string | null
  /** `void` once the payment it records was voided: the document is kept, but no longer counts. */
  status: 'issued' | 'void'
  /** True when this invoice is marked LUNAS: its payment cleared the balance. Never true for a void one. */
  paidInFull: boolean
}

export interface OrderDetail {
  id: string
  code: string
  status: OrderStatus
  event: {
    date: string
    startTime: string
    address: string
    city: { id: string; slug: string; name: string }
  }
  contact: { name: string; whatsapp: string; billingName: string | null; billingAddress: string | null }
  account: { fullName: string; email: string }
  items: QuoteLine[]
  total: number
  payment: {
    choice: PaymentChoice
    dpRequired: number
    amountPaid: number
    balance: number
    balanceDueBy: string | null
  }
  /** True once enough has been paid for the date to be held. Placing an order does not hold it. */
  dateLocked: boolean
  expiresAt: string
  createdAt: string
  cancelledAt: string | null
  cancelReason: string | null
  invoices: InvoiceSummary[]
  /** Every payment, oldest first: proofs waiting for staff, accepted ones and rejected ones. */
  payments: Payment[]
}

/** Everything an invoice says, frozen when it was issued. */
export interface InvoiceSnapshot {
  number: string
  orderCode: string
  issuedAt: string
  company: { name: string; address: string; bankName: string; bankAccount: string; bankHolder: string }
  customer: { name: string; whatsapp: string; billingName: string | null; billingAddress: string | null }
  event: { date: string; startTime: string; city: string; address: string }
  items: { kind: 'package' | 'addon'; label: string; qty: number; unitPrice: number; lineTotal: number }[]
  total: number
  payment: {
    choice: PaymentChoice
    dpRequired: number
    amountDueNow: number
    balanceDueBy: string | null
    expiresAt: string
  }
  /** Only on the invoice of a payment (`/02` onwards). */
  settlement?: {
    payment: { amount: number; method: PaymentMethod; paidOn: string }
    /** Every settled payment up to and including this one, oldest first. */
    payments: { amount: number; method: PaymentMethod; paidOn: string }[]
    totalPaid: number
    balance: number
    /** The LUNAS mark. */
    paidInFull: boolean
  }
}

export interface Invoice extends InvoiceSummary {
  orderId: string
  orderCode: string
  snapshot: InvoiceSnapshot
}

/** The filters of "my orders". A value left out is not filtered on. */
export interface MyOrdersQuery {
  status?: OrderStatus
  from?: string
  to?: string
  q?: string
  page?: number
}

export type StaffOrderSort = 'newest' | 'oldest' | 'event' | '-event'

export const STAFF_ORDER_SORTS: readonly StaffOrderSort[] = ['newest', 'oldest', 'event', '-event']

/** The staff list's filters. Its event dates are called `eventFrom` and `eventTo`, as the API names them. */
export interface StaffOrdersQuery {
  q?: string
  status?: OrderStatus
  locationId?: string
  eventFrom?: string
  eventTo?: string
  /** Only the orders still waiting for money. */
  unpaid?: boolean
  sort?: StaffOrderSort
  page?: number
}

export function quoteOrder(selection: QuoteRequest, signal?: AbortSignal): Promise<Quote> {
  return request('/orders/quote', { method: 'POST', body: selection, signal })
}

export function placeOrder(order: OrderRequest): Promise<OrderDetail> {
  return request('/orders', { method: 'POST', body: order })
}

export function listMyOrders(query: MyOrdersQuery, signal?: AbortSignal): Promise<Paginated<OrderSummary>> {
  return request(`/orders${toQuery({ ...query })}`, { signal })
}

export function getOrder(orderId: string, signal?: AbortSignal): Promise<OrderDetail> {
  return request(`/orders/${encodeURIComponent(orderId)}`, { signal })
}

export function cancelOrder(orderId: string): Promise<OrderDetail> {
  return request(`/orders/${encodeURIComponent(orderId)}/cancel`, { method: 'POST', body: {} })
}

export function getInvoice(invoiceId: string, signal?: AbortSignal): Promise<Invoice> {
  return request(`/invoices/${encodeURIComponent(invoiceId)}`, { signal })
}

export function listStaffOrders(
  query: StaffOrdersQuery,
  signal?: AbortSignal,
): Promise<Paginated<StaffOrderSummary>> {
  const { unpaid, ...rest } = query
  return request(`/staff/orders${toQuery({ ...rest, unpaid: unpaid === undefined ? undefined : String(unpaid) })}`, {
    signal,
  })
}
