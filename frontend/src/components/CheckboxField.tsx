import { useId, type InputHTMLAttributes } from 'react'

interface CheckboxFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'className' | 'type'> {
  label: string
  hint?: string
}

/** A tick box with its label beside it. Clicking the label ticks the box. */
export function CheckboxField({ label, hint, ...input }: CheckboxFieldProps) {
  const inputId = useId()

  return (
    <div className="flex items-start gap-2">
      <input
        {...input}
        id={inputId}
        type="checkbox"
        aria-describedby={hint ? `${inputId}-hint` : undefined}
        className="mt-1 size-4 rounded border-stone-300 accent-accent"
      />
      <label htmlFor={inputId} className="text-sm text-stone-800">
        {label}
        {hint && (
          <span id={`${inputId}-hint`} className="block text-stone-500">
            {hint}
          </span>
        )}
      </label>
    </div>
  )
}
