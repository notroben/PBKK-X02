import { useState } from 'react'
import type { OrderDetail } from '../api/orders.ts'
import { id } from '../i18n/id.ts'
import { formatDate, formatMoment } from '../lib/dates.ts'
import { formatRupiah } from '../lib/money.ts'
import { Alert } from './Alert.tsx'
import { PaymentStatusBadge } from './PaymentStatusBadge.tsx'
import { ProofForm } from './ProofForm.tsx'
import { ProofViewer } from './ProofViewer.tsx'
import { TextLink } from './TextLink.tsx'
import { VoidPaymentControl } from './VoidPaymentControl.tsx'

interface PaymentsSectionProps {
  order: OrderDetail
  isStaff: boolean
  /** Only an admin is offered to void a payment. */
  isAdmin: boolean
  /** Called after a payment was sent, recorded or voided, so the page loads the order again. */
  onChanged: () => void
}

/**
 * Everything about the money of one order: each payment with its status (and the reason, if it was
 * rejected), the proof on demand, and the form to send another. For a customer that form uploads a
 * proof that staff then check; for staff it records money they received directly. Whether the order
 * can take a payment is the API's decision: the form is only offered while it looks like it can.
 */
export function PaymentsSection({ order, isStaff, isAdmin, onChanged }: PaymentsSectionProps) {
  const [notice, setNotice] = useState<string | null>(null)
  const canPay = order.status === 'awaiting_payment' || order.status === 'partially_paid'
  // Payments are voided newest first. The newest one that still counts is the payment of the last
  // invoice that is still valid (invoices come oldest first; the opening bill has no payment).
  const latestPaymentId = order.invoices.findLast((invoice) => invoice.status === 'issued' && invoice.paymentId !== null)?.paymentId

  function done(message: string) {
    setNotice(message)
    onChanged()
  }

  return (
    <section aria-labelledby="payments-heading" className="rounded-xl border border-stone-200 bg-white p-5">
      <h2 id="payments-heading" className="text-lg font-bold">
        {id.payments.title}
      </h2>

      {notice && (
        <div className="mt-3">
          <Alert tone="success">{notice}</Alert>
        </div>
      )}

      {order.payments.length === 0 ? (
        <p className="mt-3 text-stone-600">{id.payments.none}</p>
      ) : (
        <ul className="mt-3 divide-y divide-stone-200">
          {order.payments.map((payment) => (
            <li key={payment.id} className="space-y-2 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-lg font-semibold">{formatRupiah(payment.amount)}</span>
                <PaymentStatusBadge status={payment.status} />
              </div>
              <p className="text-sm text-stone-600">
                {id.payments.method[payment.method]} · {id.payments.paidOn(formatDate(payment.paidOn))} ·{' '}
                {id.payments.submittedAt(formatMoment(payment.submittedAt))}
              </p>
              {payment.reviewedAt && <p className="text-sm text-stone-500">{id.payments.reviewedAt(formatMoment(payment.reviewedAt))}</p>}
              {payment.status === 'pending' && (
                <p className="text-sm text-stone-600">
                  {isStaff ? <TextLink to="/staf/pembayaran">{id.payments.openQueue}</TextLink> : id.payments.pendingNote}
                </p>
              )}
              {payment.status === 'rejected' && payment.rejectReason && (
                <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{id.payments.rejectedBecause(payment.rejectReason)}</p>
              )}
              {payment.status === 'voided' && (
                <div className="rounded-lg bg-stone-100 p-3 text-sm text-stone-700">
                  <p>{id.payments.voidedNote}</p>
                  {payment.voidedAt && <p className="text-stone-500">{id.payments.voidedAt(formatMoment(payment.voidedAt))}</p>}
                  {payment.voidReason && <p className="text-stone-500">{id.payments.voidedBecause(payment.voidReason)}</p>}
                </div>
              )}
              {payment.hasProof ? <ProofViewer paymentId={payment.id} /> : <p className="text-sm text-stone-500">{id.payments.noProof}</p>}
              {isAdmin && payment.status === 'settled' && (
                <div>
                  {payment.id === latestPaymentId ? (
                    <VoidPaymentControl payment={payment} orderCode={order.code} onVoided={() => done(id.payments.void.done)} />
                  ) : (
                    <p className="text-sm text-stone-500">{id.payments.void.newestFirst}</p>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {canPay && (
        <div className="mt-4">
          <ProofForm order={order} mode={isStaff ? 'staff' : 'customer'} onDone={done} />
        </div>
      )}
    </section>
  )
}
