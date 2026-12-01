import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiError } from '../api/http.ts'
import {
  approvePayment,
  listStaffPayments,
  PAYMENT_SORTS,
  PAYMENT_STATUSES,
  rejectPayment,
  type PaymentStatus,
  type StaffPayment,
  type StaffPaymentsQuery,
} from '../api/payments.ts'
import { Alert } from '../components/Alert.tsx'
import { Button } from '../components/Button.tsx'
import { LoadError } from '../components/LoadError.tsx'
import { OrderStatusBadge } from '../components/OrderStatusBadge.tsx'
import { Pagination } from '../components/Pagination.tsx'
import { PaymentStatusBadge } from '../components/PaymentStatusBadge.tsx'
import { ProofViewer } from '../components/ProofViewer.tsx'
import { SelectField } from '../components/SelectField.tsx'
import { TextAreaField } from '../components/TextAreaField.tsx'
import { TextField } from '../components/TextField.tsx'
import { messageForError } from '../i18n/errors.ts'
import { id } from '../i18n/id.ts'
import { formatDate, formatMoment, isDateText } from '../lib/dates.ts'
import { problemsFrom } from '../lib/formErrors.ts'
import { formatRupiah } from '../lib/money.ts'
import { useAsync } from '../lib/useAsync.ts'
import { useDebouncedDraft } from '../lib/useDebouncedDraft.ts'

const MAX_PAGE = 10_000

/** The address bar as filters. It can be edited by hand, so nonsense is dropped and never sent to the API. */
function readFilters(params: URLSearchParams): StaffPaymentsQuery {
  const page = params.get('page')
  const from = params.get('dari')
  const to = params.get('sampai')
  return {
    status: PAYMENT_STATUSES.find((candidate) => candidate === params.get('status')),
    q: params.get('q')?.trim().slice(0, 60) || undefined,
    from: isDateText(from) ? from : undefined,
    to: isDateText(to) ? to : undefined,
    sort: PAYMENT_SORTS.find((candidate) => candidate === params.get('urut')),
    page: page !== null && /^\d{1,5}$/.test(page) && Number(page) >= 1 && Number(page) <= MAX_PAGE ? Number(page) : undefined,
  }
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  )
}

/**
 * One payment in the queue, with what staff need to decide on it and the two ways to decide.
 * Approving asks for a confirmation (it counts money, and may lock a date). Rejecting asks for the
 * reason first, which the customer reads. If the API says the date was taken or closed, the payment
 * is still pending and unchanged, and the card says what to do about it.
 */
function QueueItem({ payment, onDecided }: { payment: StaffPayment; onDecided: (message: string) => void }) {
  const { order } = payment
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [reasonProblem, setReasonProblem] = useState<string | undefined>()
  const [dateIssue, setDateIssue] = useState(false)
  const pending = payment.status === 'pending'

  async function approve() {
    if (!window.confirm(id.verification.approveConfirm(formatRupiah(payment.amount), order.code))) return
    setBusy('approve')
    setProblem(null)
    setDateIssue(false)
    try {
      const decided = await approvePayment(payment.id)
      onDecided(
        decided.order.dateLocked && !order.dateLocked
          ? id.verification.approvedLocked(order.code, formatDate(order.eventDate))
          : id.verification.approved(order.code),
      )
    } catch (error) {
      setProblem(messageForError(error))
      setDateIssue(error instanceof ApiError && (error.code === 'DATE_TAKEN' || error.code === 'DATE_CLOSED'))
      setBusy(null)
    }
  }

  async function reject() {
    setBusy('reject')
    setProblem(null)
    setReasonProblem(undefined)
    try {
      await rejectPayment(payment.id, reason)
      onDecided(id.verification.rejected(order.code))
    } catch (error) {
      const problems = problemsFrom(error)
      setReasonProblem(problems.fields.reason)
      setProblem(problems.fields.reason ? null : problems.general)
      setBusy(null)
    }
  }

  return (
    <li className="space-y-4 rounded-xl border border-stone-200 bg-white p-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Link to={`/staf/pesanan/${order.id}`} className="font-mono text-lg font-bold text-accent underline underline-offset-4">
            {order.code}
          </Link>
          <OrderStatusBadge status={order.status} />
        </div>
        <PaymentStatusBadge status={payment.status} />
      </header>

      <dl className="grid gap-4 sm:grid-cols-3">
        <Fact label={id.verification.columns.amount}>
          <span className="text-xl font-bold">{formatRupiah(payment.amount)}</span>
          <span className="block text-sm text-stone-600">
            {id.payments.method[payment.method]} · {id.payments.paidOn(formatDate(payment.paidOn))}
          </span>
        </Fact>
        <Fact label={id.verification.columns.customer}>
          {order.customerName}
          <span className="block text-sm text-stone-600">{order.customerWhatsapp}</span>
        </Fact>
        <Fact label={id.verification.order}>
          {id.verification.eventOn(formatDate(order.eventDate), order.city)}
          <span className="block text-sm text-stone-600">{id.verification.orderMoney(formatRupiah(order.total), formatRupiah(order.amountPaid))}</span>
          <span className="block text-sm text-stone-600">
            {order.dateLocked ? id.verification.dateLocked : id.verification.dpNeeded(formatRupiah(order.dpRequired))}
          </span>
        </Fact>
      </dl>

      <p className="text-sm text-stone-500">
        {id.payments.submittedAt(formatMoment(payment.submittedAt))}
        {payment.reviewedAt && ` · ${id.verification.decidedBy(formatMoment(payment.reviewedAt))}`}
      </p>
      {payment.status === 'rejected' && payment.rejectReason && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{id.payments.rejectedBecause(payment.rejectReason)}</p>
      )}

      {payment.status === 'voided' && payment.voidReason && (
        <p className="rounded-lg bg-stone-100 p-3 text-sm text-stone-700">
          {id.payments.voidedBecause(payment.voidReason)}
          {payment.voidedAt && <span className="block text-stone-500">{id.payments.voidedAt(formatMoment(payment.voidedAt))}</span>}
        </p>
      )}

      {payment.hasProof ? <ProofViewer paymentId={payment.id} /> : <p className="text-sm text-stone-500">{id.payments.noProof}</p>}

      {problem && <Alert>{problem}</Alert>}
      {dateIssue && (
        <p role="note" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          {id.verification.dateTakenHint}
        </p>
      )}

      {pending &&
        (rejecting ? (
          <div className="space-y-3 rounded-lg bg-stone-50 p-4">
            <TextAreaField
              label={id.verification.rejectReason}
              name="reason"
              rows={3}
              maxLength={300}
              value={reason}
              error={reasonProblem}
              hint={id.verification.rejectHint}
              onChange={(event) => {
                setReason(event.target.value)
                setReasonProblem(undefined)
              }}
            />
            <div className="flex flex-wrap gap-3">
              <Button variant="danger" busy={busy === 'reject'} onClick={() => void reject()}>
                {busy === 'reject' ? id.verification.rejecting : id.verification.rejectSend}
              </Button>
              <Button variant="secondary" disabled={busy !== null} onClick={() => setRejecting(false)}>
                {id.verification.cancelReject}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-3">
            <Button busy={busy === 'approve'} disabled={busy !== null} onClick={() => void approve()}>
              {busy === 'approve' ? id.verification.approving : id.verification.approve}
            </Button>
            <Button variant="secondary" disabled={busy !== null} onClick={() => setRejecting(true)}>
              {id.verification.reject}
            </Button>
          </div>
        ))}
    </li>
  )
}

/**
 * The verification queue for operators and admins: the proofs customers uploaded, oldest first, to
 * approve or reject. As on the other lists, everything chosen lives in the address bar. After a
 * decision the list is loaded again and the result is said once above it.
 */
export function StaffPaymentsPage() {
  const [params, setParams] = useSearchParams()
  const filters = readFilters(params)
  const shown: PaymentStatus = filters.status ?? 'pending'
  const [notice, setNotice] = useState<string | null>(null)

  function update(changes: Record<string, string | undefined>, { push = false } = {}) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (!('page' in changes)) next.delete('page')
    setParams(next, { replace: !push })
  }

  const [search, setSearch] = useDebouncedDraft(filters.q ?? '', (value) => update({ q: value.trim() }))
  const payments = useAsync((signal) => listStaffPayments(filters, signal), params.toString())
  const filtered = params.has('q') || params.has('dari') || params.has('sampai') || params.has('urut')

  return (
    <section>
      <h1 className="text-3xl font-bold tracking-tight">{id.verification.title}</h1>
      <p className="mt-2 max-w-2xl text-stone-600">{id.verification.lead}</p>

      <div role="group" aria-label={id.verification.statusLabel} className="mt-6 flex flex-wrap gap-2">
        {PAYMENT_STATUSES.map((status) => (
          <button
            key={status}
            type="button"
            aria-pressed={shown === status}
            onClick={() => update({ status: status === 'pending' ? undefined : status })}
            className={`rounded-full px-4 py-1.5 text-sm font-medium ${
              shown === status ? 'bg-accent text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {id.verification.status[status]}
          </button>
        ))}
      </div>

      <form
        role="search"
        onSubmit={(event) => event.preventDefault()}
        className="mt-4 grid grid-cols-2 gap-4 rounded-xl border border-stone-200 bg-white p-4 lg:grid-cols-4"
      >
        <div className="col-span-2">
          <TextField
            label={id.verification.search}
            type="search"
            name="q"
            placeholder={id.verification.searchPlaceholder}
            autoComplete="off"
            maxLength={60}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <TextField label={id.verification.from} type="date" name="dari" value={filters.from ?? ''} onChange={(event) => update({ dari: event.target.value })} />
        <TextField label={id.verification.to} type="date" name="sampai" value={filters.to ?? ''} onChange={(event) => update({ sampai: event.target.value })} />
        <SelectField label={id.verification.sort} name="urut" value={filters.sort ?? ''} onChange={(event) => update({ urut: event.target.value })}>
          <option value="">{id.verification.sorts.oldest}</option>
          <option value="newest">{id.verification.sorts.newest}</option>
        </SelectField>
        <div className="col-span-2 flex items-end justify-end lg:col-span-3">
          <Button variant="secondary" disabled={!filtered} onClick={() => update({ q: undefined, dari: undefined, sampai: undefined, urut: undefined })}>
            {id.verification.reset}
          </Button>
        </div>
      </form>

      {notice && (
        <div className="mt-4">
          <Alert tone="success">{notice}</Alert>
        </div>
      )}

      <div className="mt-6">
        {payments.status === 'error' ? (
          <LoadError what={id.verification.loadError} error={payments.error} onRetry={payments.reload} />
        ) : !payments.data ? (
          <p className="text-stone-500">{id.common.loading}</p>
        ) : payments.data.data.length === 0 ? (
          <p className="rounded-xl border-2 border-dashed border-stone-300 p-10 text-center text-stone-600">
            {filtered || shown !== 'pending' ? id.verification.emptyFiltered : id.verification.empty}
          </p>
        ) : (
          <>
            <p aria-live="polite" className="mb-3 text-sm text-stone-600">
              {id.verification.count(payments.data.meta.total)}
            </p>
            <ul className={`space-y-4 ${payments.status === 'loading' ? 'opacity-60' : ''}`}>
              {payments.data.data.map((payment) => (
                <QueueItem
                  key={payment.id}
                  payment={payment}
                  onDecided={(message) => {
                    setNotice(message)
                    payments.reload()
                  }}
                />
              ))}
            </ul>
            <Pagination
              page={payments.data.meta.page}
              totalPages={payments.data.meta.totalPages}
              onChange={(next) => update({ page: String(next) }, { push: true })}
            />
          </>
        )}
      </div>
    </section>
  )
}
