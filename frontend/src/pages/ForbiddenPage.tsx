import { ButtonLink } from '../components/ButtonLink.tsx'
import { id } from '../i18n/id.ts'

/** Shown when someone signed in opens a page their role does not allow. The API refuses them too. */
export function ForbiddenPage() {
  return (
    <section className="max-w-md">
      <h1 className="text-2xl font-bold">{id.forbidden.title}</h1>
      <p className="mt-2 text-stone-600">{id.forbidden.body}</p>
      <div className="mt-6">
        <ButtonLink to="/">{id.forbidden.back}</ButtonLink>
      </div>
    </section>
  )
}
