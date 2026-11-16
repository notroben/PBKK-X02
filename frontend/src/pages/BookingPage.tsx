import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { listCities } from '../api/availability.ts'
import { ApiError } from '../api/http.ts'
import { placeOrder, quoteOrder } from '../api/orders.ts'
import type { SessionUser } from '../api/types.ts'
import { useAuth } from '../auth/useAuth.ts'
import { Alert } from '../components/Alert.tsx'
import { Button } from '../components/Button.tsx'
import { LoadError } from '../components/LoadError.tsx'
import {
  addonList,
  clearDraft,
  contactProblems,
  LAST_STEP,
  loadDraft,
  saveDraft,
  type BookingDraft,
  type ContactField,
} from '../booking/draft.ts'
import { BookingSummary } from '../booking/BookingSummary.tsx'
import { StepDate } from '../booking/StepDate.tsx'
import { StepPackage } from '../booking/StepPackage.tsx'
import { StepPayment } from '../booking/StepPayment.tsx'
import { StepReview } from '../booking/StepReview.tsx'
import { messageForError, messageForField } from '../i18n/errors.ts'
import { id } from '../i18n/id.ts'
import { problemsFrom } from '../lib/formErrors.ts'
import { useAsync } from '../lib/useAsync.ts'

/** The draft to start from: the saved one, or the package named in the address (`?layanan=&paket=`), with the account's own details filled in. */
function startingDraft(params: URLSearchParams, user: SessionUser | null): BookingDraft {
  let draft = loadDraft()
  const service = params.get('layanan')
  const pkg = params.get('paket')
  if (service && pkg) draft = { ...draft, step: 1, serviceSlug: service, packageCode: pkg, addons: {} }
  if (user) {
    draft = {
      ...draft,
      customerName: draft.customerName || user.fullName,
      customerWhatsapp: draft.customerWhatsapp || user.whatsapp || '',
    }
  }
  return draft
}

/** The codes of a refusal that mean "this date will not do", which sends the customer back to the calendar. */
const DATE_CODES = ['DATE_UNAVAILABLE', 'DATE_OUT_OF_RANGE']

/**
 * The booking wizard (design §9): package, date, payment and contact, review. Selecting never moves
 * on by itself; only "Lanjut" does. Everything chosen is kept in `sessionStorage`, so a refresh does
 * not lose it. The price is always the server's: each change asks `POST /orders/quote`.
 */
export function BookingPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [draft, setDraft] = useState(() => startingDraft(params, user))
  const [billingOpen, setBillingOpen] = useState(() => draft.billingName !== '' || draft.billingAddress !== '')
  const [showProblems, setShowProblems] = useState(false)
  const [serverProblems, setServerProblems] = useState<Partial<Record<ContactField, string>>>({})
  const [submitProblem, setSubmitProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Once the order exists the draft must stay deleted, even if the page renders once more.
  const finished = useRef(false)
  useEffect(() => {
    if (!finished.current) saveDraft(draft)
  }, [draft])

  // A link such as /pesan?layanan=…&paket=… has done its job once the draft holds it. Dropping it
  // from the address means a refresh keeps the draft instead of starting again from the link.
  useEffect(() => {
    if (params.size > 0) navigate('/pesan', { replace: true })
  }, [params, navigate])

  function update(changes: Partial<BookingDraft>) {
    setDraft((current) => ({ ...current, ...changes }))
    // Typing in a field answers the server's complaint about it.
    setServerProblems((current) => {
      const next = { ...current }
      for (const field of Object.keys(changes)) delete next[field as ContactField]
      return next
    })
  }

  const goTo = (step: number) => {
    setShowProblems(false)
    setSubmitProblem(null)
    update({ step })
  }

  const cities = useAsync(listCities, '')
  const city = cities.data?.find((candidate) => candidate.slug === draft.citySlug)

  // ---- the price, always from the server --------------------------------------------------------
  const hasPackage = draft.serviceSlug !== '' && draft.packageCode !== ''
  const selection = {
    serviceSlug: draft.serviceSlug,
    packageCode: draft.packageCode,
    addons: addonList(draft.addons),
    ...(city && draft.eventDate ? { locationId: city.id, eventDate: draft.eventDate } : {}),
  }
  const quoteKey = JSON.stringify(selection)

  /** The price as if paid in full: it knows the total, the deposit, and whether a deposit may be chosen. */
  const fullQuote = useAsync(
    async (signal) => (hasPackage ? await quoteOrder({ ...selection, paymentChoice: 'full' }, signal) : undefined),
    `${quoteKey}|full`,
  )
  /** The price as if a deposit were paid; `null` when the server says this date cannot take a deposit. */
  const dpQuote = useAsync(async (signal) => {
    if (!hasPackage || !selection.eventDate) return undefined
    try {
      return await quoteOrder({ ...selection, paymentChoice: 'dp' }, signal)
    } catch (error) {
      if (error instanceof ApiError && error.code === 'DP_NOT_ALLOWED') return null
      throw error
    }
  }, `${quoteKey}|dp`)

  // A deposit chosen earlier stops counting when a later date cannot take one.
  const choice = draft.paymentChoice === 'dp' && dpQuote.data ? 'dp' : 'full'
  const chosenQuote = choice === 'dp' && dpQuote.data ? dpQuote.data : fullQuote.data

  const quoteReady = fullQuote.status === 'ready' && fullQuote.data !== undefined
  const dpSettled = dpQuote.status !== 'loading'
  const dateRefused =
    fullQuote.status === 'error' && fullQuote.error instanceof ApiError && DATE_CODES.includes(fullQuote.error.code)

  const clientProblems = (): Partial<Record<ContactField, string>> => {
    const found: Partial<Record<ContactField, string>> = {}
    for (const [field, code] of Object.entries(contactProblems(draft))) {
      found[field as ContactField] = messageForField(field, code) ?? id.errors.unknown
    }
    return found
  }
  const problems = { ...(showProblems ? clientProblems() : {}), ...serverProblems }

  function next() {
    if (draft.step === 3) {
      if (Object.keys(contactProblems(draft)).length > 0) {
        setShowProblems(true)
        return
      }
    }
    goTo(draft.step + 1)
  }

  const canNext =
    (draft.step === 1 && hasPackage && quoteReady) ||
    (draft.step === 2 && city !== undefined && draft.eventDate !== '' && quoteReady) ||
    (draft.step === 3 && quoteReady && dpSettled)

  async function submit() {
    if (!city || !chosenQuote) return
    setBusy(true)
    setSubmitProblem(null)
    try {
      const order = await placeOrder({
        ...selection,
        paymentChoice: choice,
        locationId: city.id,
        eventDate: draft.eventDate,
        eventStartTime: draft.eventStartTime,
        eventAddress: draft.eventAddress.trim(),
        customerName: draft.customerName.trim(),
        customerWhatsapp: draft.customerWhatsapp,
        billingName: draft.billingName.trim() || undefined,
        billingAddress: draft.billingAddress.trim() || undefined,
      })
      finished.current = true
      clearDraft()
      navigate(`/pesanan/${order.id}`, { state: { placed: true } })
    } catch (error) {
      const refusal = problemsFrom(error)
      if (Object.keys(refusal.fields).length > 0) {
        // The API found a field wrong that the form did not: show it where it belongs.
        setServerProblems(refusal.fields as Partial<Record<ContactField, string>>)
        goTo(3)
      } else {
        setSubmitProblem(messageForError(error))
      }
      setBusy(false)
    }
  }

  function startOver() {
    clearDraft() // the effect saves the fresh draft below, so the new start is what a refresh keeps
    setDraft(startingDraft(new URLSearchParams(), user))
    setBillingOpen(false)
    setShowProblems(false)
    setServerProblems({})
    setSubmitProblem(null)
  }

  return (
    <section>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{id.booking.title}</h1>
          <p className="mt-2 max-w-2xl text-stone-600">{id.booking.lead}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={startOver}>
          {id.booking.startOver}
        </Button>
      </div>

      <nav aria-label={id.booking.stepsLabel} className="mt-6">
        <ol className="flex flex-wrap gap-2">
          {id.booking.steps.map((label, index) => {
            const number = index + 1
            const current = number === draft.step
            return (
              <li key={label}>
                <button
                  type="button"
                  aria-current={current ? 'step' : undefined}
                  disabled={number > draft.step}
                  onClick={() => goTo(number)}
                  className={`rounded-full px-4 py-1.5 text-sm font-medium ${
                    current
                      ? 'bg-accent text-white'
                      : number < draft.step
                        ? 'border border-stone-300 bg-white text-stone-800 hover:bg-stone-100'
                        : 'bg-stone-100 text-stone-400'
                  }`}
                >
                  {number}. {label}
                </button>
              </li>
            )
          })}
        </ol>
      </nav>
      <p className="mt-2 text-sm text-stone-500">{id.booking.stepOf(draft.step, LAST_STEP)}</p>

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div>
          {cities.status === 'error' ? (
            <LoadError what={id.availability.citiesError} error={cities.error} onRetry={cities.reload} />
          ) : (
            <>
              {draft.step === 1 && <StepPackage draft={draft} update={update} />}
              {draft.step === 2 && <StepDate draft={draft} update={update} cities={cities.data ?? []} />}
              {draft.step === 3 && (
                <StepPayment
                  draft={draft}
                  update={update}
                  fullQuote={fullQuote.data}
                  dpQuote={dpQuote.data}
                  problems={problems}
                  billingOpen={billingOpen}
                  onBillingOpen={(open) => {
                    setBillingOpen(open)
                    if (!open) update({ billingName: '', billingAddress: '' })
                  }}
                />
              )}
              {draft.step === 4 && <StepReview draft={draft} city={city} quote={chosenQuote} goTo={goTo} />}
            </>
          )}

          {submitProblem && (
            <div className="mt-4">
              <Alert>{submitProblem}</Alert>
            </div>
          )}

          <div className="mt-8 flex items-center justify-between gap-3">
            {draft.step > 1 ? (
              <Button variant="secondary" onClick={() => goTo(draft.step - 1)}>
                {id.booking.back}
              </Button>
            ) : (
              <span />
            )}
            {draft.step < LAST_STEP ? (
              <Button onClick={next} disabled={!canNext}>
                {id.booking.next}
              </Button>
            ) : (
              <Button onClick={() => void submit()} busy={busy} disabled={!chosenQuote || !city}>
                {busy ? id.booking.submitting : id.booking.submit}
              </Button>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <BookingSummary
            quote={chosenQuote}
            loading={fullQuote.status === 'loading'}
            error={fullQuote.status === 'error' ? fullQuote.error : undefined}
            onRetry={fullQuote.reload}
          />
          {dateRefused && (
            <Button variant="secondary" wide onClick={() => update({ eventDate: '', step: 2 })}>
              {id.booking.review.dateGone}
            </Button>
          )}
        </div>
      </div>
    </section>
  )
}

