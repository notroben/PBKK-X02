import { Link } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.ts'
import { id } from '../i18n/id.ts'

export function HomePage() {
  const { status, user } = useAuth()

  return (
    <section className="max-w-2xl">
      <p className="text-sm font-semibold uppercase tracking-wide text-amber-600">
        {id.home.eyebrow}
      </p>
      <h1 className="mt-2 text-4xl font-bold tracking-tight">{id.home.title}</h1>
      <p className="mt-4 text-lg text-stone-600">{id.home.lead}</p>

      {user ? (
        <>
          <p className="mt-6 text-lg font-semibold">
            {id.home.greeting(user.fullName.split(' ')[0])}
          </p>
          <p className="mt-1 text-sm text-stone-500">{id.home.signedIn}</p>
        </>
      ) : (
        <>
          <p className="mt-2 text-sm text-stone-500">{id.home.soon}</p>
          {/* Hidden while the silent sign-in is still being checked, so the buttons do not flash. */}
          {status === 'anonymous' && (
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                to="/daftar"
                className="rounded-lg bg-amber-500 px-5 py-2.5 font-semibold text-white hover:bg-amber-600"
              >
                {id.home.register}
              </Link>
              <Link to="/masuk" className="text-sm font-medium text-amber-700 hover:underline">
                {id.home.login}
              </Link>
            </div>
          )}
        </>
      )}
    </section>
  )
}
