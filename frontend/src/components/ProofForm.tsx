import { useId, useState, type FormEvent } from 'react'
import type { OrderDetail } from '../api/orders.ts'
import {
  MAX_PROOF_BYTES,
  PAYMENT_METHODS,
  recordPayment,
  submitProof,
  type PaymentMethod,
} from '../api/payments.ts'
import { id } from '../i18n/id.ts'
import { formatRupiah } from '../lib/money.ts'
import { todayInJakarta } from '../lib/dates.ts'
import { problemsFrom, withoutField, type FormProblems } from '../lib/formErrors.ts'
import { Alert } from './Alert.tsx'
import { Button } from './Button.tsx'
import { FieldFrame } from './FieldFrame.tsx'
import { controlClasses, noteIdOf } from './fieldStyles.ts'
import { SelectField } from './SelectField.tsx'
import { TextField } from './TextField.tsx'

interface ProofFormProps {
  order: OrderDetail
  /** `customer`: uploads a proof that waits for staff. `staff`: records money received, counted at once. */
  mode: 'customer' | 'staff'
  /** Called after the API accepted it, with a sentence for the person. */
  onDone: (message: string) => void
}

/**
 * What to suggest in the amount box: what is needed to lock the date if it is not locked yet, else
 * what is left. Only a suggestion, and the person can change it: it saves typing, and decides nothing.
 */
function suggestedAmount(order: OrderDetail): number {
  const { choice, dpRequired, amountPaid, balance } = order.payment
  if (choice === 'dp' && !order.dateLocked && dpRequired > amountPaid) return dpRequired - amountPaid
  return balance
}

/**
 * The form for one payment: how much, on which day, and the proof file. The same form is the
 * customer's upload and the staff's "record a payment I received", which differ in whether the
 * file is required, what is sent, and what is said afterwards. It checks what it cheaply can before
 * sending (a file chosen, not over 5 MB, a whole amount), and shows the API's answer to the rest
 * under the field it is about.
 */
export function ProofForm({ order, mode, onDone }: ProofFormProps) {
  const fileId = useId()
  const isStaff = mode === 'staff'
  const [amount, setAmount] = useState(String(suggestedAmount(order)))
  const [paidOn, setPaidOn] = useState(todayInJakarta())
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer')
  const [file, setFile] = useState<File | null>(null)
  const [fileProblem, setFileProblem] = useState<string | null>(null)
  const [problems, setProblems] = useState<FormProblems>({ fields: {}, general: null })
  const [busy, setBusy] = useState(false)
  // Changing the key of the form starts it afresh: the only way to empty a file input.
  const [round, setRound] = useState(0)

  const text = isStaff ? id.payments.record : id.payments.upload

  function pickFile(chosen: File | null) {
    setFile(chosen)
    setFileProblem(chosen && chosen.size > MAX_PROOF_BYTES ? id.payments.upload.tooBig : null)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!/^\d+$/.test(amount.trim())) {
      setProblems({ fields: { amount: id.payments.upload.amountWhole }, general: null })
      return
    }
    if (!isStaff && !file) {
      setFileProblem(id.payments.upload.pickFile)
      return
    }
    if (file && file.size > MAX_PROOF_BYTES) return

    setBusy(true)
    setProblems({ fields: {}, general: null })
    try {
      const input = { amount: Number(amount.trim()), paidOn, file }
      if (isStaff) {
        const recorded = await recordPayment(order.id, { ...input, method })
        onDone(recorded.order.dateLocked && !order.dateLocked ? id.payments.record.doneLocked : id.payments.record.done)
      } else {
        await submitProof(order.id, input)
        onDone(id.payments.upload.sent)
      }
      setFile(null)
      setRound((current) => current + 1)
    } catch (error) {
      // A rule about one box is shown under that box; the rest are said once, above the form.
      setProblems(
        problemsFrom(error, {
          AMOUNT_EXCEEDS_BALANCE: 'amount',
          PAID_ON_IN_FUTURE: 'paidOn',
          PAID_ON_BEFORE_ORDER: 'paidOn',
        }),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <form key={round} onSubmit={(event) => void submit(event)} className="space-y-4 rounded-lg bg-stone-50 p-4">
      <div>
        <h3 className="font-semibold">{text.title}</h3>
        <p className="mt-1 text-sm text-stone-600">{text.lead}</p>
      </div>

      {problems.general && <Alert>{problems.general}</Alert>}

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={id.payments.upload.amount}
          name="amount"
          inputMode="numeric"
          autoComplete="off"
          value={amount}
          error={problems.fields.amount}
          hint={id.payments.upload.amountHint(formatRupiah(order.payment.balance))}
          onChange={(event) => {
            setAmount(event.target.value)
            setProblems((current) => withoutField(current, 'amount'))
          }}
        />
        <TextField
          label={id.payments.upload.paidOn}
          name="paidOn"
          type="date"
          max={todayInJakarta()}
          value={paidOn}
          error={problems.fields.paidOn}
          onChange={(event) => {
            setPaidOn(event.target.value)
            setProblems((current) => withoutField(current, 'paidOn'))
          }}
        />
        {isStaff && (
          <SelectField
            label={id.payments.record.method}
            name="method"
            value={method}
            error={problems.fields.method}
            onChange={(event) => setMethod(event.target.value as PaymentMethod)}
          >
            {PAYMENT_METHODS.map((option) => (
              <option key={option} value={option}>
                {id.payments.method[option]}
              </option>
            ))}
          </SelectField>
        )}
        <FieldFrame
          controlId={fileId}
          label={isStaff ? id.payments.record.file : id.payments.upload.file}
          error={fileProblem ?? undefined}
          hint={id.payments.upload.fileHint}
        >
          <input
            id={fileId}
            name="proof"
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            aria-invalid={fileProblem ? true : undefined}
            aria-describedby={noteIdOf(fileId)}
            className={controlClasses(Boolean(fileProblem))}
            onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
          />
        </FieldFrame>
      </div>

      <Button type="submit" busy={busy}>
        {busy ? text.sending : text.submit}
      </Button>
    </form>
  )
}
