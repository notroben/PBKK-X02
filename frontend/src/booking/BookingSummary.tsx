import type { Quote } from '../api/orders.ts'
import { Alert } from '../components/Alert.tsx'
import { Button } from '../components/Button.tsx'
import { messageForError } from '../i18n/errors.ts'
import { id } from '../i18n/id.ts'
import { formatRupiah } from '../lib/money.ts'

interface BookingSummaryProps {
  /** The price the server worked out, or undefined while there is nothing to price yet. */
  quote: Quote | undefined
  loading: boolean
  error: unknown
  onRetry: () => void
}

/**
 * The running price, drawn from what the server answered: the page adds nothing up itself, so what
 * the customer sees is what the order will be charged (design §5.2).
 */
export function BookingSummary({ quote, loading, error, onRetry }: BookingSummaryProps) {
  return (
    <aside aria-label={id.booking.summary.title} className="rounded-xl border border-stone-200 bg-white p-5">
      <h2 className="text-lg font-bold">{id.booking.summary.title}</h2>

      {error ? (
        <div className="mt-3 space-y-3">
          <Alert>
            {id.booking.summary.error} {messageForError(error)}
          </Alert>
          <Button variant="secondary" size="sm" onClick={onRetry}>
            {id.catalogue.retry}
          </Button>
        </div>
      ) : !quote ? (
        <p className="mt-3 text-sm text-stone-500">{loading ? id.booking.summary.calculating : id.booking.summary.empty}</p>
      ) : (
        <div className={loading ? 'opacity-60' : ''}>
          <ul className="mt-3 space-y-2 text-sm">
            {quote.lines.map((line) => (
              <li key={line.code} className="flex justify-between gap-3">
                <span>
                  {line.label}
                  {line.kind === 'addon' && <span className="text-stone-500"> × {line.qty}</span>}
                </span>
                <span className="whitespace-nowrap">{formatRupiah(line.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex justify-between border-t border-stone-200 pt-3 font-bold">
            <span>{id.booking.summary.total}</span>
            <span>{formatRupiah(quote.total)}</span>
          </p>
          <p className="mt-2 flex justify-between text-sm text-stone-600">
            <span>{id.booking.summary.dueNow}</span>
            <span>{formatRupiah(quote.amountDueNow)}</span>
          </p>
        </div>
      )}
    </aside>
  )
}
