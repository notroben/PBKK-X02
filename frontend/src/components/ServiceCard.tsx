import { Link } from 'react-router-dom'
import type { ServiceSummary } from '../api/catalogue.ts'
import { id } from '../i18n/id.ts'
import { formatRupiah } from '../lib/money.ts'
import { ServiceThumb } from './ServiceThumb.tsx'

/** A service on the home page: its picture, its name, and what it costs at the least. */
export function ServiceCard({ service }: { service: ServiceSummary }) {
  return (
    <Link
      to={`/layanan/${service.slug}`}
      className="flex h-full flex-col gap-3 rounded-xl border border-stone-200 bg-white p-4 transition hover:border-stone-400 hover:shadow-sm"
    >
      <ServiceThumb slug={service.slug} name={service.name} />
      <div>
        <h3 className="text-lg font-bold">{service.name}</h3>
        {service.tagline && <p className="mt-1 text-sm text-stone-600">{service.tagline}</p>}
      </div>
      <p className="mt-auto text-sm text-stone-500">
        {service.startingPrice === null ? (
          id.home.noPackagesYet
        ) : (
          <>
            {id.home.startingFrom}{' '}
            <span className="font-semibold text-stone-900">{formatRupiah(service.startingPrice)}</span>
          </>
        )}
      </p>
    </Link>
  )
}
