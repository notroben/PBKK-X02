import { getService, listServices, type AddonOffer, type PackageInfo } from '../api/catalogue.ts'
import { ApiError } from '../api/http.ts'
import { Badge } from '../components/Badge.tsx'
import { LoadError } from '../components/LoadError.tsx'
import { SelectField } from '../components/SelectField.tsx'
import { TextField } from '../components/TextField.tsx'
import { id } from '../i18n/id.ts'
import { formatRupiah } from '../lib/money.ts'
import { useAsync } from '../lib/useAsync.ts'
import type { BookingDraft } from './draft.ts'

/** Enough to list every service in the drop-down; the API allows 100 at most. */
const SERVICE_OPTIONS_LIMIT = 100
/** The largest quantity the API accepts for one add-on. */
const MAX_QTY = 100

/**
 * The most of an add-on the customer may take with this package: the tightest of its own limits.
 * This only keeps the form from offering what the server would refuse; the server checks again.
 */
function limitOf(offer: AddonOffer, pkg: PackageInfo): number {
  const limits = [offer.maxQty, offer.capByDuration ? pkg.durationHours : null].filter((limit) => limit !== null)
  return limits.length > 0 ? Math.min(...limits) : MAX_QTY
}

/** Whether this package can take this add-on at all. */
const canTake = (offer: AddonOffer, pkg: PackageInfo) => !offer.requiresTopTier || pkg.isTopTier

/** What is left of the chosen add-ons after the package changed: those it cannot take go, the rest are cut to its limits. */
function fitAddons(addons: Record<string, number>, pkg: PackageInfo, offers: AddonOffer[]): Record<string, number> {
  const fitted: Record<string, number> = {}
  for (const offer of offers) {
    const qty = addons[offer.code] ?? 0
    if (qty > 0 && canTake(offer, pkg)) fitted[offer.code] = Math.min(qty, limitOf(offer, pkg))
  }
  return fitted
}

interface StepPackageProps {
  draft: BookingDraft
  update: (changes: Partial<BookingDraft>) => void
}

/** Step 1: the service, its package, and any extras. */
export function StepPackage({ draft, update }: StepPackageProps) {
  const services = useAsync((signal) => listServices(SERVICE_OPTIONS_LIMIT, signal), '')
  const service = useAsync(
    async (signal) => (draft.serviceSlug ? await getService(draft.serviceSlug, signal) : undefined),
    draft.serviceSlug,
  )

  const detail = service.data
  const chosen = detail?.packages.find((pkg) => pkg.code === draft.packageCode)

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-bold">{id.booking.package.title}</h2>

      {services.status === 'error' ? (
        <LoadError what={id.booking.package.servicesError} error={services.error} onRetry={services.reload} />
      ) : (
        <SelectField
          label={id.booking.package.service}
          name="layanan"
          value={draft.serviceSlug}
          // A new service starts from nothing: its packages and add-ons are not the old one's.
          onChange={(event) => update({ serviceSlug: event.target.value, packageCode: '', addons: {} })}
        >
          <option value="">—</option>
          {services.data?.data.map((option) => (
            <option key={option.id} value={option.slug}>
              {option.name}
            </option>
          ))}
        </SelectField>
      )}

      {service.status === 'error' ? (
        service.error instanceof ApiError && service.error.code === 'SERVICE_NOT_FOUND' ? (
          <p className="text-sm text-red-700">{id.servicePage.notFoundBody}</p>
        ) : (
          <LoadError what={id.booking.package.serviceError} error={service.error} onRetry={service.reload} />
        )
      ) : (
        detail && (
          <>
            <fieldset>
              <legend className="text-sm font-medium text-stone-700">{id.booking.package.packages}</legend>
              {detail.packages.length === 0 ? (
                <p className="mt-2 text-sm text-stone-600">{id.booking.package.noPackages}</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {detail.packages.map((pkg) => (
                    <li key={pkg.id}>
                      <label
                        className={`flex cursor-pointer items-center gap-3 rounded-xl border bg-white p-4 ${
                          pkg.code === draft.packageCode ? 'border-accent ring-2 ring-accent' : 'border-stone-200'
                        }`}
                      >
                        <input
                          type="radio"
                          name="paket"
                          value={pkg.code}
                          checked={pkg.code === draft.packageCode}
                          className="size-4 accent-accent"
                          onChange={() => update({ packageCode: pkg.code, addons: fitAddons(draft.addons, pkg, detail.addons) })}
                        />
                        <span className="flex-1">
                          <span className="font-semibold">{pkg.label}</span>
                          <span className="ml-2 inline-flex gap-1">
                            <Badge>{id.catalogue.hoursBadge(pkg.durationHours)}</Badge>
                            {pkg.isTopTier && <Badge tone="accent">{id.catalogue.topTier}</Badge>}
                          </span>
                        </span>
                        <span className="font-bold">{formatRupiah(pkg.price)}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </fieldset>

            {chosen && (
              <fieldset>
                <legend className="text-sm font-medium text-stone-700">{id.booking.package.addons}</legend>
                {detail.addons.length === 0 ? (
                  <p className="mt-2 text-sm text-stone-600">{id.booking.package.noAddons}</p>
                ) : (
                  <ul className="mt-2 divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
                    {detail.addons.map((offer) => {
                      const allowed = canTake(offer, chosen)
                      const limit = limitOf(offer, chosen)
                      return (
                        <li key={offer.code} className="flex items-center justify-between gap-4 px-4 py-3">
                          <div>
                            <p className="font-medium">{offer.label}</p>
                            <p className="text-sm text-stone-600">
                              {id.servicePage.pricePerUnit(formatRupiah(offer.price), offer.unit)}
                              {allowed ? ` · ${id.booking.package.upTo(limit, offer.unit)}` : ` · ${id.booking.package.needsTopTier}`}
                            </p>
                          </div>
                          <div className="w-24">
                            <TextField
                              label={id.booking.package.qty(offer.label)}
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={limit}
                              disabled={!allowed}
                              value={allowed ? (draft.addons[offer.code] ?? 0) : 0}
                              onChange={(event) => {
                                const wanted = Math.floor(Number(event.target.value))
                                const qty = Number.isFinite(wanted) ? Math.max(0, Math.min(limit, wanted)) : 0
                                update({ addons: { ...draft.addons, [offer.code]: qty } })
                              }}
                            />
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </fieldset>
            )}
          </>
        )
      )}
    </div>
  )
}
