import { ButtonLink } from '../components/ButtonLink.tsx'
import { id } from '../i18n/id.ts'

export function NotFoundPage() {
  return (
    <section className="max-w-md">
      {/* Placeholder for the Tompel mascot illustration (decision D8). */}
      <div className="grid h-40 place-items-center rounded-xl border-2 border-dashed border-stone-300 text-sm text-stone-400">
        {id.notFound.mascot}
      </div>
      <h1 className="mt-6 text-2xl font-bold">{id.notFound.title}</h1>
      <p className="mt-2 text-stone-600">{id.notFound.body}</p>
      <div className="mt-6">
        <ButtonLink to="/">{id.notFound.back}</ButtonLink>
      </div>
    </section>
  )
}
