import { Link, useParams } from 'react-router-dom'
import { getService, type AddonOffer } from '../api/catalogue.ts'
import { ApiError } from '../api/http.ts'
import { Badge } from '../components/Badge.tsx'
import { ButtonLink } from '../components/ButtonLink.tsx'
import { LoadError } from '../components/LoadError.tsx'
import { ServiceThumb } from '../components/ServiceThumb.tsx'
import { TextLink } from '../components/TextLink.tsx'
import { id } from '../i18n/id.ts'
import { formatRupiah } from '../lib/money.ts'
import { useAsync } from '../lib/useAsync.ts'

/** The line under an add-on's name: its price, and every limit an order will be held to. */
function addonTerms(addon: AddonOffer): string {
  const terms = [id.servicePage.pricePerUnit(formatRupiah(addon.price), addon.unit)]
  if (addon.maxQty !== null) terms.push(id.servicePage.upTo(addon.maxQty, addon.unit))
  if (addon.capByDuration) terms.push(id.servicePage.capByDuration)
  if (addon.requiresTopTier) terms.push(id.servicePage.topTierOnly)
  return terms.join(' · ')
}

export function ServicePage() {
  const { slug = '' } = useParams()
  const service = useAsync((signal) => getService(slug, signal), slug)

  if (service.status === 'error') {
    if (service.error instanceof ApiError && service.error.code === 'SERVICE_NOT_FOUND') {
      return (
        <section className="max-w-md">
          <h1 className="text-2xl font-bold">{id.servicePage.notFoundTitle}</h1>
          <p className="mt-2 text-stone-600">{id.servicePage.notFoundBody}</p>
          <p className="mt-6">
            <TextLink to="/katalog">{id.servicePage.back}</TextLink>
          </p>
        </section>
      )
    }
    return <LoadError what={id.catalogue.loadError} error={service.error} onRetry={service.reload} />
  }
  if (!service.data) return <p className="text-stone-500">{id.common.loading}</p>

  const detail = service.data

  return (
    <article>
      <Link to="/katalog" className="text-sm font-medium text-accent underline underline-offset-4">
        {id.servicePage.back}
      </Link>

      <div className="mt-4 grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <ServiceThumb slug={detail.slug} name={detail.name} />
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{detail.name}</h1>
          {detail.tagline && <p className="mt-1 text-lg text-stone-600">{detail.tagline}</p>}
          {/* Plain text: React escapes it, and `pre-line` turns the admin's line breaks into paragraphs. */}
          {detail.description && <p className="mt-4 whitespace-pre-line text-stone-700">{detail.description}</p>}
        </div>
      </div>

      <section className="mt-12" aria-labelledby="packages-heading">
        <h2 id="packages-heading" className="text-2xl font-bold">
          {id.servicePage.packagesTitle}
        </h2>
        {detail.packages.length === 0 ? (
          <p className="mt-3 text-stone-600">{id.servicePage.noPackages}</p>
        ) : (
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {detail.packages.map((pkg) => (
              <li key={pkg.id} className="flex flex-col rounded-xl border border-stone-200 bg-white p-5">
                <h3 className="text-lg font-bold">{pkg.label}</h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Badge>{id.catalogue.hoursBadge(pkg.durationHours)}</Badge>
                  {pkg.isTopTier && <Badge tone="accent">{id.catalogue.topTier}</Badge>}
                </div>
                <p className="mt-4 text-2xl font-bold">{formatRupiah(pkg.price)}</p>
                <div className="mt-auto pt-4">
                  <ButtonLink to={`/pesan?layanan=${encodeURIComponent(detail.slug)}&paket=${encodeURIComponent(pkg.code)}`} wide>
                    {id.servicePage.book}
                  </ButtonLink>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {detail.addons.length > 0 && (
        <section className="mt-12" aria-labelledby="addons-heading">
          <h2 id="addons-heading" className="text-2xl font-bold">
            {id.servicePage.addonsTitle}
          </h2>
          <p className="mt-1 text-stone-600">{id.servicePage.addonsLead}</p>
          <ul className="mt-4 divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
            {detail.addons.map((addon) => (
              <li key={addon.code} className="px-5 py-4">
                <p className="font-semibold">{addon.label}</p>
                <p className="mt-0.5 text-sm text-stone-600">{addonTerms(addon)}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  )
}
