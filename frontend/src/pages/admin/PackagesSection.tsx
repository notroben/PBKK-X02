import { useState } from 'react'
import { adminDeletePackage, type AdminPackage, type AdminService } from '../../api/adminCatalogue.ts'
import { Alert } from '../../components/Alert.tsx'
import { Badge } from '../../components/Badge.tsx'
import { Button } from '../../components/Button.tsx'
import { Cell, Table } from '../../components/Table.tsx'
import { messageForError } from '../../i18n/errors.ts'
import { id } from '../../i18n/id.ts'
import { formatRupiah } from '../../lib/money.ts'
import { PackageForm } from './PackageForm.tsx'

interface PackagesSectionProps {
  service: AdminService
  /** Called after any change, so the page loads the service again. */
  onChanged: () => void
}

/** A service's packages, switched on or off, and the form to add or change one. */
export function PackagesSection({ service, onChanged }: PackagesSectionProps) {
  const [editing, setEditing] = useState<AdminPackage | 'new' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  async function remove(pkg: AdminPackage) {
    setProblem(null)
    if (!window.confirm(id.admin.confirmDelete(pkg.label))) return
    try {
      await adminDeletePackage(pkg.id)
      onChanged()
    } catch (error) {
      setProblem(messageForError(error))
    }
  }

  return (
    <section aria-labelledby="packages-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="packages-heading" className="text-xl font-bold">
          {id.admin.packages.title}
        </h2>
        <Button onClick={() => setEditing('new')}>{id.admin.packages.new}</Button>
      </div>

      {problem && (
        <div className="mt-4">
          <Alert>{problem}</Alert>
        </div>
      )}

      <div className="mt-4">
        {service.packages.length === 0 ? (
          <p className="text-stone-600">{id.admin.packages.none}</p>
        ) : (
          <Table
            caption={id.admin.packages.title}
            columns={[
              { label: id.admin.columns.name },
              { label: id.admin.columns.code },
              { label: id.admin.columns.duration },
              { label: id.admin.columns.price },
              { label: id.admin.columns.tier },
              { label: id.admin.columns.status },
              { label: id.admin.columns.actions, right: true },
            ]}
          >
            {service.packages.map((pkg) => (
              <tr key={pkg.id}>
                <Cell>
                  <span className="font-medium">{pkg.label}</span>
                </Cell>
                <Cell>{pkg.code}</Cell>
                <Cell>{id.catalogue.hoursBadge(pkg.durationHours)}</Cell>
                <Cell>{formatRupiah(pkg.price)}</Cell>
                <Cell>{pkg.isTopTier ? <Badge tone="accent">{id.catalogue.topTier}</Badge> : '–'}</Cell>
                <Cell>
                  <Badge tone={pkg.isActive ? 'neutral' : 'muted'}>
                    {pkg.isActive ? id.admin.active : id.admin.inactive}
                  </Badge>
                </Cell>
                <Cell right>
                  <span className="inline-flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setEditing(pkg)}>
                      {id.admin.edit}
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => void remove(pkg)}>
                      {id.admin.remove}
                    </Button>
                  </span>
                </Cell>
              </tr>
            ))}
          </Table>
        )}
      </div>

      {editing && (
        <PackageForm
          // A different package is a different form: start it from that package's values.
          key={editing === 'new' ? 'new' : editing.id}
          serviceId={service.id}
          pkg={editing === 'new' ? null : editing}
          onSaved={() => {
            setEditing(null)
            onChanged()
          }}
          onCancel={() => setEditing(null)}
        />
      )}
    </section>
  )
}
