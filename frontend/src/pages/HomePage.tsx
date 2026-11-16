import { listServices } from '../api/catalogue.ts'
import { useAuth } from '../auth/useAuth.ts'
import { ButtonLink } from '../components/ButtonLink.tsx'
import { LoadError } from '../components/LoadError.tsx'
import { ServiceCard } from '../components/ServiceCard.tsx'
import { TextLink } from '../components/TextLink.tsx'
import { id } from '../i18n/id.ts'
import { useAsync } from '../lib/useAsync.ts'

/** How many services the home page shows. More are one click away in the catalogue. */
const FEATURED = 6

export function HomePage() {
  const { status, user } = useAuth()
  const services = useAsync((signal) => listServices(FEATURED, signal), '')

  return (
    <div className="space-y-14">
      <section className="max-w-2xl">
        <p className="text-sm font-semibold uppercase tracking-wide text-stone-500">{id.home.eyebrow}</p>
        <h1 className="mt-2 text-4xl font-bold tracking-tight">{id.home.title}</h1>
        <p className="mt-4 text-lg text-stone-600">{id.home.lead}</p>

        {user && (
          <>
            <p className="mt-6 text-lg font-semibold">{id.home.greeting(user.fullName.split(' ')[0])}</p>
            <p className="mt-1 text-sm text-stone-500">{id.home.signedIn}</p>
          </>
        )}

        <div className="mt-8 flex flex-wrap items-center gap-4">
          {user?.role === 'customer' && <ButtonLink to="/pesan">{id.home.bookNow}</ButtonLink>}
          <ButtonLink to="/katalog" variant={user?.role === 'customer' ? 'secondary' : 'primary'}>
            {id.home.browse}
          </ButtonLink>
          <ButtonLink to="/ketersediaan" variant="secondary">
            {id.home.checkDates}
          </ButtonLink>
          {/* Hidden while the silent sign-in is still being checked, so the links do not flash. */}
          {user?.role === 'customer' && (
            <TextLink to="/pesanan">{id.home.myOrders}</TextLink>
          )}
          {status === 'anonymous' && (
            <>
              <ButtonLink to="/daftar" variant="secondary">
                {id.home.register}
              </ButtonLink>
              <TextLink to="/masuk">{id.home.login}</TextLink>
            </>
          )}
        </div>
      </section>

      <section aria-labelledby="services-heading">
        <h2 id="services-heading" className="text-2xl font-bold">
          {id.home.servicesTitle}
        </h2>
        <p className="mt-1 text-stone-600">{id.home.servicesLead}</p>

        <div className="mt-6">
          {services.status === 'error' && (
            <LoadError what={id.home.servicesError} error={services.error} onRetry={services.reload} />
          )}
          {services.status === 'loading' && !services.data && (
            <p className="text-stone-500">{id.common.loading}</p>
          )}
          {services.data && (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {services.data.data.map((service) => (
                <li key={service.id}>
                  <ServiceCard service={service} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  )
}
