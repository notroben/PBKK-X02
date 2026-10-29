import { Link, useNavigate, useParams } from 'react-router-dom'
import { adminGetService } from '../../api/adminCatalogue.ts'
import { ApiError } from '../../api/http.ts'
import { LoadError } from '../../components/LoadError.tsx'
import { TextLink } from '../../components/TextLink.tsx'
import { id } from '../../i18n/id.ts'
import { useAsync } from '../../lib/useAsync.ts'
import { AddonRulesSection } from './AddonRulesSection.tsx'
import { PackagesSection } from './PackagesSection.tsx'
import { ServiceForm } from './ServiceForm.tsx'

const BACK = (
  <Link to="/admin/katalog" className="text-sm font-medium text-accent underline underline-offset-4">
    {id.admin.back}
  </Link>
)

/** The address of this page for a service that does not exist yet. */
const NEW_SERVICE = 'baru'

/**
 * One service: its own details, its packages, and which add-ons it offers. A new service gets only
 * the details form; once it is saved the page moves to the service itself, where packages and
 * add-ons can be added.
 */
export function AdminServicePage() {
  const { serviceId = '' } = useParams()
  const navigate = useNavigate()
  const creating = serviceId === NEW_SERVICE
  const service = useAsync(
    (signal) => (creating ? Promise.resolve(null) : adminGetService(serviceId, signal)),
    serviceId,
  )

  if (creating) {
    return (
      <div className="space-y-6">
        {BACK}
        <h1 className="text-3xl font-bold tracking-tight">{id.admin.service.newTitle}</h1>
        <ServiceForm
          service={null}
          onSaved={(created) => navigate(`/admin/katalog/layanan/${created.id}`, { replace: true })}
        />
      </div>
    )
  }

  if (service.status === 'error') {
    if (service.error instanceof ApiError && service.error.code === 'SERVICE_NOT_FOUND') {
      return (
        <section className="max-w-md space-y-3">
          <h1 className="text-2xl font-bold">{id.servicePage.notFoundTitle}</h1>
          <p>
            <TextLink to="/admin/katalog">{id.admin.back}</TextLink>
          </p>
        </section>
      )
    }
    return <LoadError what={id.admin.loadError} error={service.error} onRetry={service.reload} />
  }
  if (!service.data) return <p className="text-stone-500">{id.common.loading}</p>

  const current = service.data

  return (
    <div className="space-y-10">
      <div className="space-y-6">
        {BACK}
        <h1 className="text-3xl font-bold tracking-tight">{id.admin.service.editTitle(current.name)}</h1>
        {/* Keyed by id: opening another service starts its form from that service's values. */}
        <ServiceForm key={current.id} service={current} onSaved={() => service.reload()} />
      </div>
      <PackagesSection service={current} onChanged={service.reload} />
      <AddonRulesSection service={current} onSaved={service.reload} />
    </div>
  )
}
