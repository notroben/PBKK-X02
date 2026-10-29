import { useState } from 'react'
import { adminDeleteAddon, adminListAddons, type AdminAddon } from '../../api/adminCatalogue.ts'
import { ApiError } from '../../api/http.ts'
import { Alert } from '../../components/Alert.tsx'
import { Badge } from '../../components/Badge.tsx'
import { Button } from '../../components/Button.tsx'
import { LoadError } from '../../components/LoadError.tsx'
import { Pagination } from '../../components/Pagination.tsx'
import { Cell, Table } from '../../components/Table.tsx'
import { messageForError } from '../../i18n/errors.ts'
import { id } from '../../i18n/id.ts'
import { formatRupiah } from '../../lib/money.ts'
import { useAsync } from '../../lib/useAsync.ts'
import { AddonForm } from './AddonForm.tsx'

/** The add-ons: a table, with the form to create or change one opening underneath it. */
export function AddonsManager() {
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<AdminAddon | 'new' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const list = useAsync((signal) => adminListAddons(page, signal), String(page))

  async function remove(addon: AdminAddon) {
    setProblem(null)
    if (!window.confirm(id.admin.confirmDelete(addon.label))) return
    try {
      await adminDeleteAddon(addon.id)
      // Deleting the last row of a page would leave an empty page; step back instead.
      if (list.data?.data.length === 1 && page > 1) setPage(page - 1)
      else list.reload()
    } catch (error) {
      setProblem(error instanceof ApiError && error.code === 'IN_USE' ? id.admin.addonInUse : messageForError(error))
    }
  }

  return (
    <section aria-labelledby="addons-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="addons-heading" className="text-2xl font-bold">
            {id.admin.addonsTitle}
          </h2>
          <p className="mt-1 max-w-2xl text-stone-600">{id.admin.addonsLead}</p>
        </div>
        <Button onClick={() => setEditing('new')}>{id.admin.newAddon}</Button>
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
          <p className="text-stone-600">{id.admin.noAddons}</p>
        ) : (
          <Table
            caption={id.admin.addonsTitle}
            columns={[
              { label: id.admin.columns.name },
              { label: id.admin.columns.code },
              { label: id.admin.columns.price },
              { label: id.admin.columns.limit },
              { label: id.admin.columns.status },
              { label: id.admin.columns.actions, right: true },
            ]}
          >
            {list.data.data.map((addon) => (
              <tr key={addon.id}>
                <Cell>
                  <span className="font-medium">{addon.label}</span>
                </Cell>
                <Cell>{addon.code}</Cell>
                <Cell>
                  {formatRupiah(addon.price)} / {addon.unit}
                </Cell>
                <Cell>
                  {addon.maxQty === null ? id.admin.addon.noLimit : `${addon.maxQty} ${addon.unit}`}
                  {addon.capByDuration && ` · ${id.servicePage.capByDuration}`}
                </Cell>
                <Cell>
                  <Badge tone={addon.isActive ? 'neutral' : 'muted'}>
                    {addon.isActive ? id.admin.active : id.admin.inactive}
                  </Badge>
                </Cell>
                <Cell right>
                  <span className="inline-flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setEditing(addon)}>
                      {id.admin.edit}
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => void remove(addon)}>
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

      {editing && (
        <AddonForm
          // A different add-on is a different form: start it from that add-on's values.
          key={editing === 'new' ? 'new' : editing.id}
          addon={editing === 'new' ? null : editing}
          onSaved={() => {
            setEditing(null)
            list.reload()
          }}
          onCancel={() => setEditing(null)}
        />
      )}
    </section>
  )
}
