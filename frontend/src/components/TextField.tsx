import { useId, type InputHTMLAttributes } from 'react'
import { controlClasses, noteIdOf } from './fieldStyles.ts'
import { FieldFrame } from './FieldFrame.tsx'

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'className'> {
  label: string
  /** Shown under the field, in red, when the field is wrong. */
  error?: string
  /** Shown under the field, in grey, when there is nothing wrong. */
  hint?: string
}

/** A labelled input. The label, the hint and the error are tied to it, so screen readers announce them. */
export function TextField({ label, error, hint, ...input }: TextFieldProps) {
  const inputId = useId()

  return (
    <FieldFrame controlId={inputId} label={label} error={error} hint={hint}>
      <input
        {...input}
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ?? hint ? noteIdOf(inputId) : undefined}
        className={controlClasses(Boolean(error))}
      />
    </FieldFrame>
  )
}
