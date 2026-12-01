import { toQuery } from '../lib/query.ts'
import { request, requestFile } from './http.ts'
import type { OrderStatus } from './orders.ts'
import type { Paginated } from './types.ts'

/** Payment proofs and what staff decide about them (TECHNICAL_DESIGN.md §5.4, §7.2). */

/** `voided`: accepted once, then taken back by an admin because it was recorded in error. */
export type PaymentStatus = 'pending' | 'settled' | 'rejected' | 'voided'
export type PaymentMethod = 'bank_transfer' | 'cash' | 'other'

export const PAYMENT_STATUSES: readonly PaymentStatus[] = ['pending', 'settled', 'rejected', 'voided']
export const PAYMENT_METHODS: readonly PaymentMethod[] = ['bank_transfer', 'cash', 'other']

/** One payment of an order: a proof waiting for staff, an accepted payment, a rejected one or a voided one. */
export interface Payment {
  id: string
  amount: number
  method: PaymentMethod
  status: PaymentStatus
  /** The day the money was sent, `2026-12-03`. */
  paidOn: string
  hasProof: boolean
  /** Why it was rejected; only a rejected payment has one. */
  rejectReason: string | null
  submittedAt: string
  reviewedAt: string | null
  /** When an admin voided it; `null` otherwise. */
  voidedAt: string | null
  /** Why it was voided. Only staff are told: a customer always gets `null`. */
  voidReason: string | null
}

/** A payment in the verification queue, with the order it is for. */
export interface StaffPayment extends Payment {
  order: {
    id: string
    code: string
    status: OrderStatus
    total: number
    amountPaid: number
    dpRequired: number
    /** Whether the order holds its date now. */
    dateLocked: boolean
    eventDate: string
    city: string
    customerName: string
    customerWhatsapp: string
  }
}

/** The largest proof file the API accepts (5 MB). The form checks it too, so a big file is not sent for nothing. */
export const MAX_PROOF_BYTES = 5 * 1024 * 1024

export interface ProofInput {
  amount: number
  paidOn: string
  file: File | null
}

/** Builds the multipart form. The amount travels as text, as in any form; the API reads it back as a whole number. */
function proofForm({ amount, paidOn, file }: ProofInput, extra: Record<string, string> = {}): FormData {
  const form = new FormData()
  form.set('amount', String(amount))
  form.set('paidOn', paidOn)
  for (const [name, value] of Object.entries(extra)) form.set(name, value)
  if (file) form.set('proof', file)
  return form
}

/** A customer says "I paid this much, on this day" and attaches the proof. It waits for staff. */
export function submitProof(orderId: string, input: ProofInput): Promise<Payment> {
  return request(`/orders/${encodeURIComponent(orderId)}/payments`, { method: 'POST', body: proofForm(input) })
}

/** Staff record money they received themselves. It is counted at once. */
export function recordPayment(orderId: string, input: ProofInput & { method: PaymentMethod }): Promise<StaffPayment> {
  return request(`/staff/orders/${encodeURIComponent(orderId)}/payments`, {
    method: 'POST',
    body: proofForm(input, { method: input.method }),
  })
}

export function approvePayment(paymentId: string): Promise<StaffPayment> {
  return request(`/staff/payments/${encodeURIComponent(paymentId)}/approve`, { method: 'POST', body: {} })
}

export function rejectPayment(paymentId: string, reason: string): Promise<StaffPayment> {
  return request(`/staff/payments/${encodeURIComponent(paymentId)}/reject`, { method: 'POST', body: { reason } })
}

/** An admin takes back an accepted payment that was recorded in error. Operators get `403`. */
export function voidPayment(paymentId: string, reason: string): Promise<StaffPayment> {
  return request(`/admin/payments/${encodeURIComponent(paymentId)}/void`, { method: 'POST', body: { reason } })
}

export type PaymentSort = 'oldest' | 'newest'
export const PAYMENT_SORTS: readonly PaymentSort[] = ['oldest', 'newest']

/** The filters of the verification queue. A value left out is not filtered on (no status means `pending`). */
export interface StaffPaymentsQuery {
  status?: PaymentStatus
  q?: string
  from?: string
  to?: string
  sort?: PaymentSort
  page?: number
}

export function listStaffPayments(query: StaffPaymentsQuery, signal?: AbortSignal): Promise<Paginated<StaffPayment>> {
  return request(`/staff/payments${toQuery({ ...query })}`, { signal })
}

/** The bytes of a proof, for the order's owner and for staff. */
export function fetchProof(paymentId: string, signal?: AbortSignal): Promise<Blob> {
  return requestFile(`/payments/${encodeURIComponent(paymentId)}/proof`, signal)
}
