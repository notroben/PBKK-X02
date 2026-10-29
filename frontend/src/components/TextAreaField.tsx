import { useId, type TextareaHTMLAttributes } from 'react'
import { controlClasses, noteIdOf } from './fieldStyles.ts'
import { FieldFrame } from './FieldFrame.tsx'

interface TextAreaFieldProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id' | 'className'> {
  label: string
  error?: string
  hint?: string
}

/** A labelled box for text over several lines. */
export function TextAreaField({ label, error, hint, ...textarea }: TextAreaFieldProps) {
  const textareaId = useId()

  return (
    <FieldFrame controlId={textareaId} label={label} error={error} hint={hint}>
      <textarea
        rows={5}
        {...textarea}
        id={textareaId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ?? hint ? noteIdOf(textareaId) : undefined}
        className={controlClasses(Boolean(error))}
      />
    </FieldFrame>
  )
}
