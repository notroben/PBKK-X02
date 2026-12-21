import { useSearchParams, Link } from 'react-router-dom'
import {
  listServices,
  PACKAGE_SORTS,
  searchPackages,
  type PackageQuery,
  type PackageResult,
  type PackageSort,
} from '../api/catalogue.ts'
import { Badge } from '../components/Badge.tsx'
import { Button } from '../components/Button.tsx'
import { EmptyState } from '../components/EmptyState.tsx'
import { LoadError } from '../components/LoadError.tsx'
import { Pagination } from '../components/Pagination.tsx'
import { SelectField } from '../components/SelectField.tsx'
import { TextField } from '../components/TextField.tsx'
import { id } from '../i18n/id.ts'
import { formatRupiah } from '../lib/money.ts'
import { useAsync } from '../lib/useAsync.ts'
import { useDebouncedDraft } from '../lib/useDebouncedDraft.ts'

/** Enough to list every service in the drop-down; the API allows 100 at most. */
const SERVICE_OPTIONS_LIMIT = 100

/** The largest values the API accepts. Anything above is dropped here, not sent to be refused. */
const MAX_PRICE = 1_000_000_000
const MAX_HOURS = 24
const MAX_PAGE = 10_000

/**
 * Reads the address bar into filters. The address can be edited by hand, so anything that is not a
 * sensible value is ignored instead of being sent to the API to be refused.
 */
function readFilters(params: URLSearchParams): PackageQuery {
  const whole = (name: string, min: number, max: number): number | undefined => {
    const text = params.get(name)
    if (text === null || !/^\d{1,12}$/.test(text)) return undefined
    const value = Number(text)
    return value >= min && value <= max ? value : undefined
  }
  const sort = params.get('sort')
  return {
    q: params.get('q')?.trim() || undefined,
    service: params.get('service') || undefined,
    priceMin: whole('priceMin', 0, MAX_PRICE),
    priceMax: whole('priceMax', 0, MAX_PRICE),
    hours: whole('hours', 1, MAX_HOURS),
    sort: PACKAGE_SORTS.find((candidate) => candidate === sort),
    page: whole('page', 1, MAX_PAGE),
  }
}

/** Digits only: a price or a number of hours has no sign, no decimal point and no letters. */
const digitsOnly = (text: string) => text.replace(/\D/g, '')

function PackageCard({ pkg }: { pkg: PackageResult }) {
  return (
    <li className="flex flex-col rounded-xl border border-stone-200 bg-white p-5">
      <Link
        to={`/layanan/${pkg.service.slug}`}
        className="text-xs font-semibold uppercase tracking-wide text-stone-500 hover:underline"
      >
        {pkg.service.name}
      </Link>
      <h2 className="mt-1 text-lg font-bold">{pkg.label}</h2>
      <div className="mt-2 flex flex-wrap gap-2">
        <Badge>{id.catalogue.hoursBadge(pkg.durationHours)}</Badge>
        {pkg.isTopTier && <Badge tone="accent">{id.catalogue.topTier}</Badge>}
      </div>
      <p className="mt-4 text-2xl font-bold">{formatRupiah(pkg.price)}</p>
      <Link
        to={`/layanan/${pkg.service.slug}`}
        className="mt-auto pt-4 text-sm font-medium text-accent underline underline-offset-4 hover:text-accent-hover"
      >
        {id.catalogue.viewService}
      </Link>
    </li>
  )
}

/**
 * Search, filter, sort and page through the packages. Everything the visitor chose lives in the
 * address bar, so a search can be shared, bookmarked, and walked back with the Back button.
 */
export function CatalogPage() {
  const [params, setParams] = useSearchParams()
  const filters = readFilters(params)

  /** Changes some filters in the address. A new search starts again from page one. */
  function update(changes: Record<string, string | undefined>, { push = false } = {}) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (!('page' in changes)) next.delete('page')
    // Typing replaces the address, so Back does not step through every letter; paging adds one.
    setParams(next, { replace: !push })
  }

  const [searchText, setSearchText] = useDebouncedDraft(filters.q ?? '', (next) => update({ q: next.trim() }))
  const [minText, setMinText] = useDebouncedDraft(String(filters.priceMin ?? ''), (next) => update({ priceMin: next }))
  const [maxText, setMaxText] = useDebouncedDraft(String(filters.priceMax ?? ''), (next) => update({ priceMax: next }))
  const [hoursText, setHoursText] = useDebouncedDraft(String(filters.hours ?? ''), (next) => update({ hours: next }))

  const services = useAsync((signal) => listServices(SERVICE_OPTIONS_LIMIT, signal), '')
  const results = useAsync((signal) => searchPackages(filters, signal), params.toString())

  const page = results.data?.meta.page ?? filters.page ?? 1

  return (
    <section>
      <h1 className="text-3xl font-bold tracking-tight">{id.catalogue.title}</h1>
      <p className="mt-2 max-w-2xl text-stone-600">{id.catalogue.lead}</p>

      <form
        role="search"
        onSubmit={(event) => event.preventDefault()}
        className="mt-6 grid grid-cols-2 gap-4 rounded-xl border border-stone-200 bg-white p-4 lg:grid-cols-4"
      >
        <div className="col-span-2 lg:col-span-3">
          <TextField
            label={id.catalogue.search}
            type="search"
            name="q"
            placeholder={id.catalogue.searchPlaceholder}
            autoComplete="off"
            maxLength={100}
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
          />
        </div>
        <div className="col-span-2 lg:col-span-1">
          <SelectField
            label={id.catalogue.sort}
            name="sort"
            value={filters.sort ?? ''}
            onChange={(event) => update({ sort: event.target.value })}
          >
            <option value="">{id.catalogue.sorts.default}</option>
            {PACKAGE_SORTS.map((sort: PackageSort) => (
              <option key={sort} value={sort}>
                {id.catalogue.sorts[sort]}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <SelectField
            label={id.catalogue.service}
            name="service"
            value={filters.service ?? ''}
            onChange={(event) => update({ service: event.target.value })}
          >
            <option value="">{id.catalogue.allServices}</option>
            {services.data?.data.map((service) => (
              <option key={service.id} value={service.slug}>
                {service.name}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <TextField
            label={id.catalogue.hours}
            name="hours"
            inputMode="numeric"
            autoComplete="off"
            value={hoursText}
            onChange={(event) => setHoursText(digitsOnly(event.target.value))}
          />
        </div>
        <TextField
          label={id.catalogue.priceMin}
          name="priceMin"
          inputMode="numeric"
          autoComplete="off"
          value={minText}
          onChange={(event) => setMinText(digitsOnly(event.target.value))}
        />
        <TextField
          label={id.catalogue.priceMax}
          name="priceMax"
          inputMode="numeric"
          autoComplete="off"
          value={maxText}
          onChange={(event) => setMaxText(digitsOnly(event.target.value))}
        />
        <div className="col-span-2 flex justify-end lg:col-span-4">
          <Button variant="secondary" disabled={params.size === 0} onClick={() => setParams(new URLSearchParams())}>
            {id.catalogue.reset}
          </Button>
        </div>
      </form>

      <div className="mt-6">
        {results.status === 'error' ? (
          <LoadError what={id.catalogue.loadError} error={results.error} onRetry={results.reload} />
        ) : !results.data ? (
          <p className="text-stone-500">{id.common.loading}</p>
        ) : (
          <>
            <p aria-live="polite" className="text-sm text-stone-600">
              {id.catalogue.count(results.data.meta.total)}
            </p>
            {results.data.data.length === 0 ? (
              <EmptyState className="mt-4">
                <h2 className="text-lg font-semibold">{id.catalogue.emptyTitle}</h2>
                <p className="mt-1 text-stone-600">{id.catalogue.emptyBody}</p>
              </EmptyState>
            ) : (
              <ul
                className={`mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 ${
                  results.status === 'loading' ? 'opacity-60' : ''
                }`}
              >
                {results.data.data.map((pkg) => (
                  <PackageCard key={pkg.id} pkg={pkg} />
                ))}
              </ul>
            )}
            <Pagination
              page={page}
              totalPages={results.data.meta.totalPages}
              onChange={(next) => update({ page: String(next) }, { push: true })}
            />
          </>
        )}
      </div>
    </section>
  )
}
