import { Link } from 'react-router-dom'
import { id } from '../i18n/id.ts'

/** Shown when someone signed in opens a page their role does not allow. The API refuses them too. */
export function ForbiddenPage() {
  return (
    <section className="max-w-md">
      <h1 className="text-2xl font-bold">{id.forbidden.title}</h1>
      <p className="mt-2 text-stone-600">{id.forbidden.body}</p>
      <Link
        to="/"
        className="mt-6 inline-block rounded-lg bg-amber-500 px-5 py-2.5 font-semibold text-white hover:bg-amber-600"
      >
        {id.forbidden.back}
      </Link>
    </section>
  )
}
