import { useId, type InputHTMLAttributes } from 'react'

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
  const noteId = `${inputId}-note`
  const note = error ?? hint

  return (
    <div>
      <label htmlFor={inputId} className="block text-sm font-medium text-stone-700">
        {label}
      </label>
      <input
        {...input}
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? noteId : undefined}
        className={`mt-1 block w-full rounded-lg border bg-white px-3 py-2 text-stone-900 shadow-sm focus:outline-none focus:ring-2 ${
          error
            ? 'border-red-400 focus:ring-red-200'
            : 'border-stone-300 focus:border-amber-500 focus:ring-amber-200'
        }`}
      />
      {note && (
        <p id={noteId} className={`mt-1 text-sm ${error ? 'text-red-600' : 'text-stone-500'}`}>
          {note}
        </p>
      )}
    </div>
  )
}
