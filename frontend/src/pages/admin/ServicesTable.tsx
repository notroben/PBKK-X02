import { useState } from 'react'
import { Link } from 'react-router-dom'
import { adminDeleteService, adminListServices, type AdminServiceSummary } from '../../api/adminCatalogue.ts'
import { ApiError } from '../../api/http.ts'
import { Alert } from '../../components/Alert.tsx'
import { Badge } from '../../components/Badge.tsx'
import { Button } from '../../components/Button.tsx'
import { ButtonLink } from '../../components/ButtonLink.tsx'
import { LoadError } from '../../components/LoadError.tsx'
import { Pagination } from '../../components/Pagination.tsx'
import { Cell, Table } from '../../components/Table.tsx'
import { messageForError } from '../../i18n/errors.ts'
import { id } from '../../i18n/id.ts'
import { useAsync } from '../../lib/useAsync.ts'

/** Every service, switched on or off, with a way into each one. */
export function ServicesTable() {
  const [page, setPage] = useState(1)
  const [problem, setProblem] = useState<string | null>(null)
  const list = useAsync((signal) => adminListServices(page, signal), String(page))

  async function remove(service: AdminServiceSummary) {
    setProblem(null)
    if (!window.confirm(id.admin.confirmDelete(service.name))) return
    try {
      await adminDeleteService(service.id)
      // Deleting the last row of a page would leave an empty page; step back instead.
      if (list.data?.data.length === 1 && page > 1) setPage(page - 1)
      else list.reload()
    } catch (error) {
      setProblem(error instanceof ApiError && error.code === 'IN_USE' ? id.admin.serviceInUse : messageForError(error))
    }
  }

  return (
    <section aria-labelledby="services-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="services-heading" className="text-2xl font-bold">
          {id.admin.servicesTitle}
        </h2>
        <ButtonLink to="/admin/katalog/layanan/baru">{id.admin.newService}</ButtonLink>
      </div>

      {problem && (
        <div className="mt-4">
          <Alert>{problem}</Alert>
        </div>
      )}

      <div className="mt-4">
        {list.status === 'error' ? (
          <LoadError what={id.admin.loadError} error={list.error} onRetry={list.reload} />
        ) : !list.data ? (
          <p className="text-stone-500">{id.common.loading}</p>
        ) : list.data.data.length === 0 ? (
          <p className="text-stone-600">{id.admin.noServices}</p>
        ) : (
          <Table
            caption={id.admin.servicesTitle}
            columns={[
              { label: id.admin.columns.name },
              { label: id.admin.columns.slug },
              { label: id.admin.columns.packages },
              { label: id.admin.columns.order },
              { label: id.admin.columns.status },
              { label: id.admin.columns.actions, right: true },
            ]}
          >
            {list.data.data.map((service) => (
              <tr key={service.id}>
                <Cell>
                  <Link
                    to={`/admin/katalog/layanan/${service.id}`}
                    className="font-medium text-accent underline underline-offset-4 hover:text-accent-hover"
                  >
                    {service.name}
                  </Link>
                </Cell>
                <Cell>{service.slug}</Cell>
                <Cell>{service.packageCount}</Cell>
                <Cell>{service.sortOrder}</Cell>
                <Cell>
                  <Badge tone={service.isActive ? 'neutral' : 'muted'}>
                    {service.isActive ? id.admin.active : id.admin.inactive}
                  </Badge>
                </Cell>
                <Cell right>
                  <span className="inline-flex gap-2">
                    <ButtonLink size="sm" variant="secondary" to={`/admin/katalog/layanan/${service.id}`}>
                      {id.admin.edit}
                    </ButtonLink>
                    <Button size="sm" variant="danger" onClick={() => void remove(service)}>
                      {id.admin.remove}
                    </Button>
                  </span>
                </Cell>
              </tr>
            ))}
          </Table>
        )}
        <Pagination page={page} totalPages={list.data?.meta.totalPages ?? 1} onChange={setPage} />
      </div>
    </section>
  )
}
