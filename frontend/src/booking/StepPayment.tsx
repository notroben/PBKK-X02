import type { Quote } from '../api/orders.ts'
import { CheckboxField } from '../components/CheckboxField.tsx'
import { TextAreaField } from '../components/TextAreaField.tsx'
import { TextField } from '../components/TextField.tsx'
import { id } from '../i18n/id.ts'
import { formatDate } from '../lib/dates.ts'
import { formatRupiah } from '../lib/money.ts'
import type { BookingDraft, ContactField } from './draft.ts'

interface StepPaymentProps {
  draft: BookingDraft
  update: (changes: Partial<BookingDraft>) => void
  /** The price as if paid in full: it knows the total, the deposit and whether a deposit is allowed. */
  fullQuote: Quote | undefined
  /** The price as if a deposit were paid; `null` when the server said a deposit is not allowed for this date. */
  dpQuote: Quote | null | undefined
  /** One sentence per field to complain about; shown under the field. */
  problems: Partial<Record<ContactField, string>>
  /** Whether the billing fields are open (kept by the page, so it survives a trip to another step). */
  billingOpen: boolean
  onBillingOpen: (open: boolean) => void
}

/** Step 3: how to pay, what the customer must know before committing, and who to contact. */
export function StepPayment({ draft, update, fullQuote, dpQuote, problems, billingOpen, onBillingOpen }: StepPaymentProps) {
  const errorFor = (field: ContactField) => problems[field]
  const text =
    (field: ContactField) => (event: { target: { value: string } }) => update({ [field]: event.target.value })

  const dpAllowed = dpQuote != null
  const choice = draft.paymentChoice === 'dp' && dpAllowed ? 'dp' : 'full'

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-bold">{id.booking.payment.title}</h2>

      <fieldset>
        <legend className="text-sm font-medium text-stone-700">{id.booking.payment.choiceTitle}</legend>
        <div className="mt-2 space-y-2">
          <label
            className={`flex cursor-pointer items-start gap-3 rounded-xl border bg-white p-4 ${choice === 'full' ? 'border-accent ring-2 ring-accent' : 'border-stone-200'}`}
          >
            <input
              type="radio"
              name="pembayaran"
              value="full"
              className="mt-1 size-4 accent-accent"
              checked={choice === 'full'}
              onChange={() => update({ paymentChoice: 'full' })}
            />
            <span>
              <span className="block font-semibold">{id.booking.payment.full}</span>
              {fullQuote && <span className="text-sm text-stone-600">{id.booking.payment.fullHint(formatRupiah(fullQuote.total))}</span>}
            </span>
          </label>

          <label
            className={`flex items-start gap-3 rounded-xl border bg-white p-4 ${
              dpAllowed ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
            } ${choice === 'dp' ? 'border-accent ring-2 ring-accent' : 'border-stone-200'}`}
          >
            <input
              type="radio"
              name="pembayaran"
              value="dp"
              className="mt-1 size-4 accent-accent"
              checked={choice === 'dp'}
              disabled={!dpAllowed}
              onChange={() => update({ paymentChoice: 'dp' })}
            />
            <span>
              <span className="block font-semibold">{id.booking.payment.dp}</span>
              {dpQuote?.balanceDueBy ? (
                <span className="text-sm text-stone-600">
                  {id.booking.payment.dpHint(formatRupiah(dpQuote.amountDueNow), formatDate(dpQuote.balanceDueBy))}
                </span>
              ) : (
                dpQuote === null && <span className="text-sm text-stone-600">{id.booking.payment.dpTooClose}</span>
              )}
            </span>
          </label>
        </div>
      </fieldset>

      <section aria-labelledby="rules-heading" className="rounded-xl bg-stone-100 p-4 text-sm text-stone-700">
        <h3 id="rules-heading" className="font-semibold">
          {id.booking.payment.rulesTitle}
        </h3>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>{id.booking.payment.ruleLock(formatRupiah(fullQuote?.dpRequired ?? 0))}</li>
          <li>{id.booking.payment.ruleBalance}</li>
          <li>{id.booking.payment.ruleValid}</li>
          <li>{id.booking.payment.ruleMethod}</li>
        </ul>
      </section>

      <div className="space-y-4">
        <h3 className="text-lg font-bold">{id.booking.payment.contactTitle}</h3>
        <TextField
          label={id.booking.payment.customerName}
          name="nama-kontak"
          autoComplete="name"
          maxLength={100}
          value={draft.customerName}
          onChange={text('customerName')}
          error={errorFor('customerName')}
          hint={id.booking.payment.customerNameHint}
        />
        <TextField
          label={id.booking.payment.whatsapp}
          type="tel"
          name="whatsapp"
          autoComplete="tel"
          value={draft.customerWhatsapp}
          onChange={text('customerWhatsapp')}
          error={errorFor('customerWhatsapp')}
          hint={id.auth.whatsappHint}
        />
        <TextField
          label={id.booking.payment.startTime}
          type="time"
          name="jam-mulai"
          value={draft.eventStartTime}
          onChange={text('eventStartTime')}
          error={errorFor('eventStartTime')}
          hint={id.booking.payment.startTimeHint}
        />
        <TextAreaField
          label={id.booking.payment.eventAddress}
          name="alamat-acara"
          rows={3}
          maxLength={300}
          value={draft.eventAddress}
          onChange={text('eventAddress')}
          error={errorFor('eventAddress')}
          hint={id.booking.payment.eventAddressHint}
        />
        <CheckboxField
          label={id.booking.payment.billingToggle}
          hint={id.booking.payment.billingToggleHint}
          checked={billingOpen}
          onChange={(event) => onBillingOpen(event.target.checked)}
        />
        {billingOpen && (
          <>
            <TextField
              label={id.booking.payment.billingName}
              name="nama-faktur"
              maxLength={100}
              value={draft.billingName}
              onChange={text('billingName')}
              error={errorFor('billingName')}
            />
            <TextAreaField
              label={id.booking.payment.billingAddress}
              name="alamat-faktur"
              rows={3}
              maxLength={300}
              value={draft.billingAddress}
              onChange={text('billingAddress')}
              error={errorFor('billingAddress')}
            />
          </>
        )}
      </div>
    </div>
  )
}
