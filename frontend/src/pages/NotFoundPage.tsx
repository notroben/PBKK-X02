import { ButtonLink } from '../components/ButtonLink.tsx'
import { id } from '../i18n/id.ts'

export function NotFoundPage() {
  return (
    <section className="max-w-md">
      <img src="/art/tompel/404.webp" alt={id.notFound.mascotAlt} width={214} height={160} className="h-40 w-auto" />
      <h1 className="mt-6 text-2xl font-bold">{id.notFound.title}</h1>
      <p className="mt-2 text-stone-600">{id.notFound.body}</p>
      <div className="mt-6">
        <ButtonLink to="/">{id.notFound.back}</ButtonLink>
      </div>
    </section>
  )
}
