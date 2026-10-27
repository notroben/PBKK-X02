import { id } from '../i18n/id.ts'

/** Placeholder: the real form arrives with authentication in Phase 1. */
export function RegisterPage() {
  return (
    <section className="max-w-md">
      <h1 className="text-2xl font-bold">{id.auth.registerTitle}</h1>
      <p className="mt-2 text-stone-600">{id.auth.comingSoon}</p>
    </section>
  )
}
