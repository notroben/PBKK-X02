import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.ts'
import { Button } from '../components/Button.tsx'
import { TextField } from '../components/TextField.tsx'
import { messageForError } from '../i18n/errors.ts'
import { id } from '../i18n/id.ts'

export function LoginPage() {
  const { login } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setProblem(null)
    if (email.trim() === '' || password === '') {
      setProblem(id.errors.codes.VALIDATION_FAILED)
      return
    }

    setBusy(true)
    try {
      await login(email.trim(), password)
      // Nothing to do on success: GuestOnly sees the new session and moves on, back to the page
      // that asked for the login, or to the home page.
    } catch (error) {
      setProblem(messageForError(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto max-w-md">
      <h1 className="text-2xl font-bold">{id.auth.loginTitle}</h1>
      <p className="mt-2 text-stone-600">{id.auth.loginLead}</p>

      {/* noValidate: the browser's own error bubbles speak the browser's language, not ours. */}
      <form onSubmit={submit} noValidate className="mt-6 space-y-4">
        {problem && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {problem}
          </p>
        )}
        <TextField
          label={id.auth.email}
          type="email"
          name="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <TextField
          label={id.auth.password}
          type="password"
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <Button type="submit" busy={busy}>
          {busy ? id.auth.loginBusy : id.auth.loginSubmit}
        </Button>
      </form>

      <p className="mt-6 text-sm text-stone-600">
        {id.auth.noAccount}{' '}
        <Link to="/daftar" className="font-medium text-amber-700 hover:underline">
          {id.nav.register}
        </Link>
      </p>
    </section>
  )
}
