import { Link, useParams } from 'react-router-dom'
import { ApiError } from '../api/http.ts'
import { getInvoice } from '../api/orders.ts'
import { Button } from '../components/Button.tsx'
import { LoadError } from '../components/LoadError.tsx'
import { TextLink } from '../components/TextLink.tsx'
import { id } from '../i18n/id.ts'
import { formatDate, formatMoment } from '../lib/dates.ts'
import { formatRupiah } from '../lib/money.ts'
import { useAsync } from '../lib/useAsync.ts'

/**
 * An invoice, drawn only from what was frozen when it was issued (the snapshot): not from the
 * order, the catalogue or the company settings as they are today. "Cetak" opens the browser's print
 * dialog, which can also save a PDF; the page's own header and footer are hidden when printing.
 */
export function InvoicePage() {
  const { invoiceId = '' } = useParams()
  const invoice = useAsync((signal) => getInvoice(invoiceId, signal), invoiceId)

  if (invoice.status === 'error') {
    if (invoice.error instanceof ApiError && (invoice.error.code === 'INVOICE_NOT_FOUND' || invoice.error.code === 'FORBIDDEN')) {
      return (
        <section className="max-w-md">
          <h1 className="text-2xl font-bold">{id.invoice.notFoundTitle}</h1>
          <p className="mt-2 text-stone-600">{id.invoice.notFoundBody}</p>
        </section>
      )
    }
    return <LoadError what={id.orders.loadError} error={invoice.error} onRetry={invoice.reload} />
  }
  if (!invoice.data) return <p className="text-stone-500">{id.common.loading}</p>

  const { snapshot } = invoice.data
  const { settlement } = snapshot
  // The document itself is never edited. A voided one is shown as it was, under a stamp that says so.
  const isVoid = invoice.data.status === 'void'

  return (
    <article className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between gap-3 print:hidden">
        <Link to={`/pesanan/${invoice.data.orderId}`} className="text-sm font-medium text-accent underline underline-offset-4">
          {id.invoice.back}
        </Link>
        <Button onClick={() => window.print()}>{id.invoice.print}</Button>
      </div>

      <div className="rounded-xl border border-stone-200 bg-white p-8 print:rounded-none print:border-0 print:p-0">
        {isVoid && (
          <div role="note" className="mb-6 flex flex-wrap items-center gap-4 rounded-lg border-4 border-red-700 p-4 text-red-700">
            <span className="text-3xl font-extrabold tracking-widest">{id.invoice.voidStamp}</span>
            <span className="font-medium">{id.invoice.voidNote}</span>
          </div>
        )}
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 pb-6">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">{id.invoice.title}</h1>
            <p className="mt-1 font-mono text-lg font-semibold">{snapshot.number}</p>
            <p className="text-sm text-stone-500">
              {id.invoice.issuedAt}: {formatMoment(snapshot.issuedAt)}
            </p>
            <p className="text-sm text-stone-500">
              {id.invoice.order}: {snapshot.orderCode}
            </p>
          </div>
          <div className="text-right text-sm">
            <p className="text-base font-bold">{snapshot.company.name}</p>
            <p className="text-stone-600">{snapshot.company.address}</p>
          </div>
        </header>

        <div className="grid gap-6 border-b border-stone-200 py-6 sm:grid-cols-2">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{id.invoice.to}</h2>
            <p className="mt-1 font-semibold">{snapshot.customer.billingName ?? snapshot.customer.name}</p>
            {snapshot.customer.billingAddress && (
              <p className="whitespace-pre-line text-stone-600">{snapshot.customer.billingAddress}</p>
            )}
            <p className="text-stone-600">{snapshot.customer.whatsapp}</p>
          </div>
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{id.invoice.event}</h2>
            <p className="mt-1 font-semibold">{formatDate(snapshot.event.date)}</p>
            <p className="text-stone-600">
              {id.orders.at(snapshot.event.startTime)} · {snapshot.event.city}
            </p>
            <p className="whitespace-pre-line text-stone-600">{snapshot.event.address}</p>
          </div>
        </div>

        <table className="mt-6 w-full text-left text-sm">
          <thead className="text-stone-500">
            <tr>
              <th scope="col" className="pb-2 font-medium">
                {id.invoice.item}
              </th>
              <th scope="col" className="pb-2 text-right font-medium">
                {id.invoice.qty}
              </th>
              <th scope="col" className="pb-2 text-right font-medium">
                {id.invoice.unitPrice}
              </th>
              <th scope="col" className="pb-2 text-right font-medium">
                {id.invoice.amount}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-200">
            {snapshot.items.map((item, index) => (
              <tr key={`${item.label}-${index}`}>
                <td className="py-2">{item.label}</td>
                <td className="py-2 text-right">{item.qty}</td>
                <td className="py-2 text-right">{formatRupiah(item.unitPrice)}</td>
                <td className="py-2 text-right">{formatRupiah(item.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-stone-300 text-base font-bold">
              <td colSpan={3} className="pt-3 text-right">
                {id.invoice.total}
              </td>
              <td className="pt-3 text-right">{formatRupiah(snapshot.total)}</td>
            </tr>
          </tfoot>
        </table>

        {settlement && (
          <section aria-labelledby="received-heading" className="mt-8 rounded-lg bg-stone-50 p-5 print:border print:border-stone-300 print:bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="received-heading" className="font-semibold">
                {id.invoice.received}
              </h2>
              {settlement.paidInFull && !isVoid && (
                <span className="rounded-md border-4 border-accent px-4 py-1 text-2xl font-extrabold tracking-widest text-accent">
                  {id.invoice.paid}
                </span>
              )}
            </div>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-stone-500">{id.invoice.receivedAmount}</dt>
                <dd className="text-lg font-bold">{formatRupiah(settlement.payment.amount)}</dd>
                <dd className="text-stone-600">
                  {id.payments.method[settlement.payment.method]} · {id.invoice.receivedOn(formatDate(settlement.payment.paidOn))}
                </dd>
              </div>
              <div>
                <dt className="text-stone-500">{id.invoice.totalPaid}</dt>
                <dd className="font-semibold">{formatRupiah(settlement.totalPaid)}</dd>
              </div>
              <div>
                <dt className="text-stone-500">{id.invoice.balanceLeft}</dt>
                <dd className="font-semibold">{formatRupiah(settlement.balance)}</dd>
              </div>
              {settlement.balance > 0 && snapshot.payment.balanceDueBy && (
                <div>
                  <dt className="text-stone-500">{id.invoice.balanceDueBy}</dt>
                  <dd className="font-semibold">{formatDate(snapshot.payment.balanceDueBy)}</dd>
                </div>
              )}
            </dl>
            {settlement.payments.length > 1 && (
              <div className="mt-4">
                <h3 className="text-sm font-medium text-stone-500">{id.invoice.paymentsSoFar}</h3>
                <ul className="mt-1 divide-y divide-stone-200 text-sm">
                  {settlement.payments.map((paid, index) => (
                    <li key={`${paid.paidOn}-${index}`} className="flex justify-between gap-4 py-1">
                      <span>
                        {formatDate(paid.paidOn)} · {id.payments.method[paid.method]}
                      </span>
                      <span className="whitespace-nowrap">{formatRupiah(paid.amount)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {settlement.paidInFull && !isVoid && <p className="mt-3 text-sm text-stone-600">{id.invoice.paidInFull}</p>}
          </section>
        )}

        {/* The opening bill says how to pay; the invoice of a payment says what was received instead. */}
        {!settlement && (
        <section aria-labelledby="pay-heading" className="mt-8 rounded-lg bg-stone-50 p-5 print:border print:border-stone-300 print:bg-white">
          <h2 id="pay-heading" className="font-semibold">
            {id.invoice.toPay}
          </h2>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-stone-500">{id.invoice.payNow}</dt>
              <dd className="text-lg font-bold">{formatRupiah(snapshot.payment.amountDueNow)}</dd>
            </div>
            <div>
              <dt className="text-stone-500">{id.invoice.dp}</dt>
              <dd className="font-semibold">{formatRupiah(snapshot.payment.dpRequired)}</dd>
            </div>
            {snapshot.payment.balanceDueBy && (
              <div>
                <dt className="text-stone-500">{id.invoice.balanceDueBy}</dt>
                <dd className="font-semibold">{formatDate(snapshot.payment.balanceDueBy)}</dd>
              </div>
            )}
            <div>
              <dt className="text-stone-500">{id.invoice.payTo}</dt>
              <dd className="font-semibold">
                {snapshot.company.bankName} · {snapshot.company.bankAccount}
                <span className="block font-normal text-stone-600">a.n. {snapshot.company.bankHolder}</span>
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-sm text-stone-600">{id.invoice.validUntil(formatMoment(snapshot.payment.expiresAt))}</p>
          <p className="text-sm text-stone-600">{id.invoice.dpNote}</p>
        </section>
        )}

        <p className="mt-6 text-xs text-stone-400">{id.invoice.frozen}</p>
      </div>
      <p className="mt-4 text-sm print:hidden">
        <TextLink to={`/pesanan/${invoice.data.orderId}`}>{id.invoice.back}</TextLink>
      </p>
    </article>
  )
}
