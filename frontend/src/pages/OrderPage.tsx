import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ApiError } from '../api/http.ts'
import { cancelOrder, getInvoice, getOrder, type OrderDetail } from '../api/orders.ts'
import { useAuth } from '../auth/useAuth.ts'
import { Alert } from '../components/Alert.tsx'
import { Button } from '../components/Button.tsx'
import { LoadError } from '../components/LoadError.tsx'
import { OrderStatusBadge } from '../components/OrderStatusBadge.tsx'
import { PaymentsSection } from '../components/PaymentsSection.tsx'
import { TextLink } from '../components/TextLink.tsx'
import { messageForError } from '../i18n/errors.ts'
import { id } from '../i18n/id.ts'
import { formatDate, formatMoment } from '../lib/dates.ts'
import { formatRupiah } from '../lib/money.ts'
import { useAsync } from '../lib/useAsync.ts'

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm font-medium text-stone-500">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  )
}

/** Shown right after an order is placed: the code to keep, how to pay, and that the date is not locked yet. */
function PlacedNotice({ order }: { order: OrderDetail }) {
  const [copied, setCopied] = useState(false)
  const first = order.invoices[0]
  const invoice = useAsync(async (signal) => (first ? await getInvoice(first.id, signal) : undefined), first?.id ?? '')
  const snapshot = invoice.data?.snapshot

  async function copy() {
    try {
      await navigator.clipboard.writeText(order.code)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // The browser refused (an insecure page, a blocked permission): the code is on the screen to copy by hand.
    }
  }

  return (
    <div className="rounded-xl border-2 border-accent bg-white p-5">
      <h2 className="text-xl font-bold">{id.orders.placedTitle}</h2>
      <p className="mt-1 text-stone-600">{id.orders.placedLead}</p>
      <p className="mt-4 flex flex-wrap items-center gap-3">
        <span className="rounded-lg bg-stone-100 px-4 py-2 font-mono text-xl font-bold tracking-wide">{order.code}</span>
        <Button variant="secondary" size="sm" onClick={() => void copy()}>
          {copied ? id.orders.copied : id.orders.copyCode}
        </Button>
      </p>

      {snapshot && (
        <div className="mt-5">
          <h3 className="font-semibold">{id.orders.howToPay}</h3>
          <p className="mt-1">{id.orders.payNow(formatRupiah(snapshot.payment.amountDueNow))}</p>
          <p className="mt-1 font-semibold">
            {snapshot.company.bankName} · {snapshot.company.bankAccount}
          </p>
          <p className="text-stone-600">a.n. {snapshot.company.bankHolder}</p>
          {snapshot.payment.balanceDueBy && (
            <p className="mt-2 text-sm text-stone-600">{id.orders.payRest(formatDate(snapshot.payment.balanceDueBy))}</p>
          )}
          <p className="mt-2 text-sm text-stone-600">{id.invoice.validUntil(formatMoment(snapshot.payment.expiresAt))}</p>
          <p className="mt-2 text-sm text-stone-500">{id.orders.proofBelow}</p>
        </div>
      )}
      <p role="note" className="mt-5 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        {id.orders.dateNotLocked}
      </p>
    </div>
  )
}

/**
 * One order. A customer sees their own (the API answers `403` for anyone else's); staff see any, at
 * `/staf/pesanan/:id`. Cancelling is the customer's, and only while nothing has been paid.
 */
export function OrderPage() {
  const { orderId = '' } = useParams()
  const location = useLocation()
  const { user } = useAuth()
  const isStaff = user !== null && user.role !== 'customer'
  const isAdmin = user?.role === 'admin'
  const justPlaced = (location.state as { placed?: boolean } | null)?.placed === true

  const order = useAsync((signal) => getOrder(orderId, signal), orderId)
  const [cancelling, setCancelling] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const back = isStaff ? { to: '/staf', label: id.staff.detailBack } : { to: '/pesanan', label: id.orders.back }

  if (order.status === 'error') {
    if (order.error instanceof ApiError && (order.error.code === 'ORDER_NOT_FOUND' || order.error.code === 'FORBIDDEN')) {
      return (
        <section className="max-w-md">
          <h1 className="text-2xl font-bold">{id.orders.notFoundTitle}</h1>
          <p className="mt-2 text-stone-600">{id.orders.notFoundBody}</p>
          <p className="mt-6">
            <TextLink to={back.to}>{back.label}</TextLink>
          </p>
        </section>
      )
    }
    return <LoadError what={id.orders.loadError} error={order.error} onRetry={order.reload} />
  }
  if (!order.data) return <p className="text-stone-500">{id.common.loading}</p>

  const detail = order.data
  // A proof that is waiting for staff is money on its way, so it blocks a cancel just as paid money does (the API enforces it too).
  const proofWaiting = detail.payments.some((payment) => payment.status === 'pending')
  const cancellable = !isStaff && detail.status === 'awaiting_payment' && detail.payment.amountPaid === 0 && !proofWaiting

  async function cancel() {
    if (!window.confirm(id.orders.cancelConfirm(detail.code))) return
    setCancelling(true)
    setProblem(null)
    try {
      await cancelOrder(detail.id)
      order.reload()
    } catch (error) {
      setProblem(messageForError(error))
    } finally {
      setCancelling(false)
    }
  }

  return (
    <article className="space-y-6">
      <Link to={back.to} className="text-sm font-medium text-accent underline underline-offset-4">
        {back.label}
      </Link>

      {justPlaced && !isStaff && detail.status === 'awaiting_payment' && <PlacedNotice order={detail} />}

      <header className="flex flex-wrap items-center gap-3">
        <h1 className="font-mono text-3xl font-bold tracking-tight">{detail.code}</h1>
        <OrderStatusBadge status={detail.status} />
      </header>
      <p className="-mt-3 text-sm text-stone-500">{id.orders.placedAt(formatMoment(detail.createdAt))}</p>

      {problem && <Alert>{problem}</Alert>}

      {detail.status === 'expired' && (
        <div role="note" className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
          {isStaff ? (
            <p>{id.orders.expiredForStaff(formatMoment(detail.expiresAt))}</p>
          ) : (
            <>
              <p>{id.orders.expiredForCustomer(formatMoment(detail.expiresAt))}</p>
              <p className="mt-2">
                <TextLink to="/katalog">{id.orders.bookAgain}</TextLink>
              </p>
            </>
          )}
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <section aria-labelledby="event-heading" className="rounded-xl border border-stone-200 bg-white p-5">
          <h2 id="event-heading" className="text-lg font-bold">
            {id.orders.event}
          </h2>
          <dl className="mt-3 space-y-3">
            <Fact label={id.availability.city}>{detail.event.city.name}</Fact>
            <Fact label={id.orders.columns.eventDate}>
              {formatDate(detail.event.date)}, {id.orders.at(detail.event.startTime)}
            </Fact>
            <Fact label={id.booking.payment.eventAddress}>
              <span className="whitespace-pre-line">{detail.event.address}</span>
            </Fact>
            <Fact label={id.orders.columns.status}>{(isStaff ? id.staff : id.orders)[detail.dateLocked ? 'dateLocked' : 'dateNotLocked']}</Fact>
          </dl>
        </section>

        <section aria-labelledby="contact-heading" className="rounded-xl border border-stone-200 bg-white p-5">
          <h2 id="contact-heading" className="text-lg font-bold">
            {id.orders.contact}
          </h2>
          <dl className="mt-3 space-y-3">
            <Fact label={id.booking.payment.customerName}>{detail.contact.name}</Fact>
            <Fact label={id.booking.payment.whatsapp}>
              {isStaff ? (
                <a
                  href={`https://wa.me/${detail.contact.whatsapp}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-accent underline underline-offset-4"
                >
                  {detail.contact.whatsapp} · {id.orders.whatsappLink}
                </a>
              ) : (
                detail.contact.whatsapp
              )}
            </Fact>
            {detail.contact.billingName && (
              <Fact label={id.orders.billing}>
                {detail.contact.billingName}
                {detail.contact.billingAddress && (
                  <span className="block whitespace-pre-line text-stone-600">{detail.contact.billingAddress}</span>
                )}
              </Fact>
            )}
            {isStaff && (
              <Fact label={id.orders.account}>
                {detail.account.fullName} · {detail.account.email}
              </Fact>
            )}
          </dl>
        </section>
      </div>

      <section aria-labelledby="items-heading" className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 id="items-heading" className="text-lg font-bold">
          {id.orders.items}
        </h2>
        <ul className="mt-3 space-y-2">
          {detail.items.map((item) => (
            <li key={item.code} className="flex justify-between gap-4">
              <span>
                {item.label}
                {item.kind === 'addon' && <span className="text-stone-500"> × {item.qty}</span>}
              </span>
              <span className="whitespace-nowrap">{formatRupiah(item.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 flex justify-between border-t border-stone-200 pt-3 text-lg font-bold">
          <span>{id.orders.total}</span>
          <span>{formatRupiah(detail.total)}</span>
        </p>
      </section>

      <section aria-labelledby="payment-heading" className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 id="payment-heading" className="text-lg font-bold">
          {id.orders.payment}
        </h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          <Fact label={id.orders.payment}>{id.orders.choice[detail.payment.choice]}</Fact>
          <Fact label={id.orders.dpRequired}>{formatRupiah(detail.payment.dpRequired)}</Fact>
          <Fact label={id.orders.paid}>{formatRupiah(detail.payment.amountPaid)}</Fact>
          <Fact label={id.orders.balance}>{formatRupiah(detail.payment.balance)}</Fact>
          {detail.payment.balanceDueBy && <Fact label={id.orders.balanceDueBy}>{formatDate(detail.payment.balanceDueBy)}</Fact>}
          {detail.status === 'awaiting_payment' && <Fact label={id.orders.expiresAt}>{formatMoment(detail.expiresAt)}</Fact>}
        </dl>
      </section>

      <PaymentsSection order={detail} isStaff={isStaff} isAdmin={isAdmin} onChanged={order.reload} />

      <section aria-labelledby="invoices-heading" className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 id="invoices-heading" className="text-lg font-bold">
          {id.orders.invoices}
        </h2>
        <ul className="mt-3 divide-y divide-stone-200">
          {detail.invoices.map((invoice) => (
            <li key={invoice.id} className="flex items-center justify-between gap-4 py-2">
              <span>
                <span className={`font-mono font-semibold ${invoice.status === 'void' ? 'text-stone-400 line-through' : ''}`}>
                  {invoice.number}
                </span>
                <span className="ml-2 text-sm text-stone-500">{formatMoment(invoice.issuedAt)}</span>
                {invoice.paidInFull && <span className="ml-2 rounded border border-accent px-1.5 text-xs font-bold text-accent">{id.invoice.paid}</span>}
                {invoice.status === 'void' && (
                  <span className="ml-2 rounded border border-red-700 px-1.5 text-xs font-bold text-red-700">{id.invoice.voidStamp}</span>
                )}
              </span>
              <TextLink to={`/faktur/${invoice.id}`}>{id.orders.openInvoice}</TextLink>
            </li>
          ))}
        </ul>
      </section>

      {detail.status === 'cancelled' && detail.cancelledAt && (
        <p className="text-sm text-stone-600">
          {id.orders.cancelledAt(formatMoment(detail.cancelledAt))}
          {detail.cancelReason && ` · ${detail.cancelReason}`}
        </p>
      )}

      {!isStaff && (
        <div>
          {cancellable ? (
            <Button variant="danger" busy={cancelling} onClick={() => void cancel()}>
              {cancelling ? id.orders.cancelling : id.orders.cancel}
            </Button>
          ) : (
            detail.status !== 'cancelled' &&
            detail.status !== 'expired' && (
              <p className="text-sm text-stone-500">{proofWaiting ? id.orders.cancelProofWaiting : id.orders.cancelOnlyUnpaid}</p>
            )
          )}
        </div>
      )}
    </article>
  )
}
