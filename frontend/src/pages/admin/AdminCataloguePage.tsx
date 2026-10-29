import { id } from '../../i18n/id.ts'
import { AddonsManager } from './AddonsManager.tsx'
import { ServicesTable } from './ServicesTable.tsx'

/** The admin's front door to the catalogue: the services, and the add-ons they can offer. */
export function AdminCataloguePage() {
  return (
    <div className="space-y-14">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">{id.admin.title}</h1>
        <p className="mt-2 text-stone-600">{id.admin.lead}</p>
      </header>
      <ServicesTable />
      <AddonsManager />
    </div>
  )
}
