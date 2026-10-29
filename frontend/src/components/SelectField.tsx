import { useId, type SelectHTMLAttributes } from 'react'
import { controlClasses, noteIdOf } from './fieldStyles.ts'
import { FieldFrame } from './FieldFrame.tsx'

interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id' | 'className'> {
  label: string
  error?: string
  hint?: string
}

/** A labelled drop-down list. Put `<option>` elements inside it. */
export function SelectField({ label, error, hint, children, ...select }: SelectFieldProps) {
  const selectId = useId()

  return (
    <FieldFrame controlId={selectId} label={label} error={error} hint={hint}>
      <select
        {...select}
        id={selectId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ?? hint ? noteIdOf(selectId) : undefined}
        className={controlClasses(Boolean(error))}
      >
        {children}
      </select>
    </FieldFrame>
  )
}
