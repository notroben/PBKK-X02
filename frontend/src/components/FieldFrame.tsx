import type { ReactNode } from 'react'
import { noteIdOf } from './fieldStyles.ts'

interface FieldFrameProps {
  /** The id of the control inside, so the label is tied to it. */
  controlId: string
  label: string
  /** Shown under the control, in red, when the field is wrong. */
  error?: string
  /** Shown under the control, in grey, when there is nothing wrong. */
  hint?: string
  children: ReactNode
}

/** The label above a control and the hint or error below it. The control itself is the `children`. */
export function FieldFrame({ controlId, label, error, hint, children }: FieldFrameProps) {
  const note = error ?? hint

  return (
    <div>
      <label htmlFor={controlId} className="block text-sm font-medium text-stone-700">
        {label}
      </label>
      {children}
      {note && (
        <p id={noteIdOf(controlId)} className={`mt-1 text-sm ${error ? 'text-red-600' : 'text-stone-500'}`}>
          {note}
        </p>
      )}
    </div>
  )
}
