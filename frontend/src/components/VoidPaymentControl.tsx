import { useState } from 'react'
import { voidPayment, type Payment } from '../api/payments.ts'
import { id } from '../i18n/id.ts'
import { problemsFrom } from '../lib/formErrors.ts'
import { formatRupiah } from '../lib/money.ts'
import { Alert } from './Alert.tsx'
import { Button } from './Button.tsx'
import { TextAreaField } from './TextAreaField.tsx'

interface VoidPaymentControlProps {
  payment: Payment
  orderCode: string
  /** Called after the payment was voided, so the page loads the order again. */
  onVoided: () => void
}

/**
 * The admin's way to take back an accepted payment that was recorded in error. It opens on a button,
 * asks for the reason, and confirms once more, because it moves money off the order and may release
 * the date. Whether it is allowed (admin only, newest payment first) is the API's decision.
 */
export function VoidPaymentControl({ payment, orderCode, onVoided }: VoidPaymentControlProps) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [reasonProblem, setReasonProblem] = useState<string | undefined>()
  const [problem, setProblem] = useState<string | null>(null)

  async function send() {
    if (!window.confirm(id.payments.void.confirm(formatRupiah(payment.amount), orderCode))) return
    setBusy(true)
    setProblem(null)
    setReasonProblem(undefined)
    try {
      await voidPayment(payment.id, reason)
      onVoided()
    } catch (error) {
      const problems = problemsFrom(error)
      setReasonProblem(problems.fields.reason)
      setProblem(problems.fields.reason ? null : problems.general)
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        {id.payments.void.open}
      </Button>
    )
  }

  return (
    <div className="space-y-3 rounded-lg bg-stone-50 p-4">
      <p className="text-sm text-stone-700">{id.payments.void.lead}</p>
      <TextAreaField
        label={id.payments.void.reason}
        name="reason"
        rows={3}
        maxLength={300}
        value={reason}
        error={reasonProblem}
        hint={id.payments.void.hint}
        onChange={(event) => {
          setReason(event.target.value)
          setReasonProblem(undefined)
        }}
      />
      {problem && <Alert>{problem}</Alert>}
      <div className="flex flex-wrap gap-3">
        <Button variant="danger" busy={busy} onClick={() => void send()}>
          {busy ? id.payments.void.sending : id.payments.void.submit}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>
          {id.payments.void.close}
        </Button>
      </div>
    </div>
  )
}
