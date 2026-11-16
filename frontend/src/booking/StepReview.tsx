import type { City } from '../api/availability.ts'
import type { Quote } from '../api/orders.ts'
import { Button } from '../components/Button.tsx'
import { id } from '../i18n/id.ts'
import { formatDate } from '../lib/dates.ts'
import { formatRupiah } from '../lib/money.ts'
import type { BookingDraft } from './draft.ts'

interface StepReviewProps {
  draft: BookingDraft
  city: City | undefined
  /** The quote for the payment the customer will actually be charged under. */
  quote: Quote | undefined
  goTo: (step: number) => void
}

function Row({ label, onEdit, children }: { label: string; onEdit: () => void; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div>
        <dt className="text-sm font-medium text-stone-500">{label}</dt>
        <dd className="mt-0.5">{children}</dd>
      </div>
      <Button variant="secondary" size="sm" onClick={onEdit}>
        {id.booking.review.edit}
      </Button>
    </div>
  )
}

/** Step 4: everything in one place before the order is made, with a way back to change any part. */
export function StepReview({ draft, city, quote, goTo }: StepReviewProps) {
  return (
    <div className="space-y-5">
      <h2 className="text-xl font-bold">{id.booking.review.title}</h2>

      <dl className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white px-4">
        <Row label={id.booking.review.package} onEdit={() => goTo(1)}>
          <ul>
            {quote?.lines.map((line) => (
              <li key={line.code}>
                {line.label}
                {line.kind === 'addon' && ` × ${line.qty}`}
              </li>
            ))}
          </ul>
        </Row>
        <Row label={id.booking.review.event} onEdit={() => goTo(2)}>
          <p>{draft.eventDate && formatDate(draft.eventDate)}</p>
          <p>
            {city?.name}, {id.booking.review.at(draft.eventStartTime)}
          </p>
          <p className="whitespace-pre-line text-stone-600">{draft.eventAddress}</p>
        </Row>
        <Row label={id.booking.review.contact} onEdit={() => goTo(3)}>
          <p>{draft.customerName}</p>
          <p className="text-stone-600">{draft.customerWhatsapp}</p>
          {draft.billingName && <p className="text-stone-600">{`${id.orders.billing}: ${draft.billingName}`}</p>}
        </Row>
        <Row label={id.booking.review.payment} onEdit={() => goTo(3)}>
          {quote && (
            <>
              <p>{quote.paymentChoice === 'dp' ? id.booking.payment.dp : id.booking.payment.full}</p>
              <p className="text-stone-600">
                {id.booking.summary.dueNow}: {formatRupiah(quote.amountDueNow)}
                {quote.balanceDueBy && ` · ${id.orders.balanceDueBy.toLowerCase()} ${formatDate(quote.balanceDueBy)}`}
              </p>
            </>
          )}
        </Row>
      </dl>

      <p role="note" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        {id.booking.review.notLocked}
      </p>
    </div>
  )
}
