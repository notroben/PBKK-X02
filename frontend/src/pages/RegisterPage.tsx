import { useState, type ChangeEvent, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import type { RegistrationValues } from '../api/auth.ts'
import { ApiError } from '../api/http.ts'
import type { FieldIssue } from '../api/types.ts'
import { useAuth } from '../auth/useAuth.ts'
import { Button } from '../components/Button.tsx'
import { TextField } from '../components/TextField.tsx'
import { messageForError, messageForField } from '../i18n/errors.ts'
import { id } from '../i18n/id.ts'
import {
  validateRegistration,
  type FieldErrors,
  type RegistrationField,
} from '../lib/registration.ts'

const FIELDS: RegistrationField[] = ['email', 'password', 'fullName', 'whatsapp']

/** The API's list of broken rules, reduced to the first one for each field this form has. */
function errorsFromIssues(issues: FieldIssue[]): FieldErrors {
  const errors: FieldErrors = {}
  for (const { field, code } of issues) {
    const known = FIELDS.find((name) => name === field)
    if (known && !errors[known]) errors[known] = code
  }
  return errors
}

export function RegisterPage() {
  const { register } = useAuth()
  const [values, setValues] = useState<RegistrationValues>({
    email: '',
    password: '',
    fullName: '',
    whatsapp: '',
  })
  const [errors, setErrors] = useState<FieldErrors>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const change = (field: RegistrationField) => (event: ChangeEvent<HTMLInputElement>) => {
    setValues((current) => ({ ...current, [field]: event.target.value }))
    setErrors((current) => ({ ...current, [field]: undefined })) // typing answers the complaint
  }

  const errorFor = (field: RegistrationField): string | undefined => {
    const code = errors[field]
    return code ? (messageForField(field, code) ?? id.errors.unknown) : undefined
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setProblem(null)

    // The same rules the API applies, so most mistakes are caught without a round trip.
    const found = validateRegistration(values)
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setBusy(true)
    try {
      await register(values)
      // Registered and signed in; GuestOnly moves on to the home page.
    } catch (error) {
      // The API has the last word, and can know things the form cannot (the email is taken).
      const fromApi =
        error instanceof ApiError && error.code === 'EMAIL_TAKEN'
          ? ({ email: 'EMAIL_TAKEN' } satisfies FieldErrors)
          : error instanceof ApiError
            ? errorsFromIssues(error.details)
            : {}
      setErrors(fromApi)
      if (Object.keys(fromApi).length === 0) setProblem(messageForError(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto max-w-md">
      <h1 className="text-2xl font-bold">{id.auth.registerTitle}</h1>
      <p className="mt-2 text-stone-600">{id.auth.registerLead}</p>

      <form onSubmit={submit} noValidate className="mt-6 space-y-4">
        {problem && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {problem}
          </p>
        )}
        <TextField
          label={id.auth.fullName}
          name="name"
          autoComplete="name"
          value={values.fullName}
          onChange={change('fullName')}
          error={errorFor('fullName')}
        />
        <TextField
          label={id.auth.email}
          type="email"
          name="email"
          autoComplete="email"
          value={values.email}
          onChange={change('email')}
          error={errorFor('email')}
        />
        <TextField
          label={id.auth.whatsapp}
          type="tel"
          name="whatsapp"
          autoComplete="tel"
          value={values.whatsapp}
          onChange={change('whatsapp')}
          error={errorFor('whatsapp')}
          hint={id.auth.whatsappHint}
        />
        <TextField
          label={id.auth.password}
          type="password"
          name="password"
          autoComplete="new-password"
          value={values.password}
          onChange={change('password')}
          error={errorFor('password')}
          hint={id.auth.passwordHint}
        />
        <Button type="submit" busy={busy}>
          {busy ? id.auth.registerBusy : id.auth.registerSubmit}
        </Button>
      </form>

      <p className="mt-6 text-sm text-stone-600">
        {id.auth.hasAccount}{' '}
        <Link to="/masuk" className="font-medium text-amber-700 hover:underline">
          {id.nav.login}
        </Link>
      </p>
    </section>
  )
}
