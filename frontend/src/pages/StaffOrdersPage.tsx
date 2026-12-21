import { Link, useSearchParams } from 'react-router-dom'
import { listCities } from '../api/availability.ts'
import {
  listStaffOrders,
  ORDER_STATUSES,
  STAFF_ORDER_SORTS,
  type OrderStatus,
  type StaffOrdersQuery,
} from '../api/orders.ts'
import { Button } from '../components/Button.tsx'
import { CheckboxField } from '../components/CheckboxField.tsx'
import { EmptyState } from '../components/EmptyState.tsx'
import { LoadError } from '../components/LoadError.tsx'
import { OrderStatusBadge } from '../components/OrderStatusBadge.tsx'
import { Pagination } from '../components/Pagination.tsx'
import { SelectField } from '../components/SelectField.tsx'
import { Cell, Table } from '../components/Table.tsx'
import { TextField } from '../components/TextField.tsx'
import { id } from '../i18n/id.ts'
import { formatShortDate, isDateText } from '../lib/dates.ts'
import { formatRupiah } from '../lib/money.ts'
import { useAsync } from '../lib/useAsync.ts'
import { useDebouncedDraft } from '../lib/useDebouncedDraft.ts'

const MAX_PAGE = 10_000

/** The address bar as filters. It can be edited by hand, so nonsense is dropped and never sent to the API. */
function readFilters(params: URLSearchParams): StaffOrdersQuery {
  const page = params.get('page')
  const status = params.get('status')
  const from = params.get('dari')
  const to = params.get('sampai')
  const sort = params.get('sort')
  return {
    q: params.get('q')?.trim().slice(0, 60) || undefined,
    status: ORDER_STATUSES.find((candidate) => candidate === status),
    locationId: params.get('kota') || undefined,
    eventFrom: isDateText(from) ? from : undefined,
    eventTo: isDateText(to) ? to : undefined,
    unpaid: params.get('belumlunas') === '1' ? true : undefined,
    sort: STAFF_ORDER_SORTS.find((candidate) => candidate === sort),
    page: page !== null && /^\d{1,5}$/.test(page) && Number(page) >= 1 && Number(page) <= MAX_PAGE ? Number(page) : undefined,
  }
}

/**
 * Every order, for staff: search, filter, sort and page. As on the catalogue, everything chosen
 * lives in the address bar. A row opens the order at `/staf/pesanan/:id`.
 */
export function StaffOrdersPage() {
  const [params, setParams] = useSearchParams()
  const filters = readFilters(params)

  function update(changes: Record<string, string | undefined>, { push = false } = {}) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (!('page' in changes)) next.delete('page')
    setParams(next, { replace: !push })
  }

  const [search, setSearch] = useDebouncedDraft(filters.q ?? '', (value) => update({ q: value.trim() }))
  const cities = useAsync(listCities, '')
  const orders = useAsync((signal) => listStaffOrders(filters, signal), params.toString())
  const filtered = params.size > 0

  return (
    <section>
      <h1 className="text-3xl font-bold tracking-tight">{id.staff.title}</h1>
      <p className="mt-2 max-w-2xl text-stone-600">{id.staff.lead}</p>

      <form
        role="search"
        onSubmit={(event) => event.preventDefault()}
        className="mt-6 grid grid-cols-2 gap-4 rounded-xl border border-stone-200 bg-white p-4 lg:grid-cols-4"
      >
        <div className="col-span-2 lg:col-span-3">
          <TextField
            label={id.staff.search}
            type="search"
            name="q"
            placeholder={id.staff.searchPlaceholder}
            autoComplete="off"
            maxLength={60}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="col-span-2 lg:col-span-1">
          <SelectField label={id.staff.sort} name="sort" value={filters.sort ?? ''} onChange={(event) => update({ sort: event.target.value })}>
            <option value="">{id.staff.sorts.newest}</option>
            {STAFF_ORDER_SORTS.filter((sort) => sort !== 'newest').map((sort) => (
              <option key={sort} value={sort}>
                {id.staff.sorts[sort]}
              </option>
            ))}
          </SelectField>
        </div>
        <SelectField
          label={id.orders.statusLabel}
          name="status"
          value={filters.status ?? ''}
          onChange={(event) => update({ status: event.target.value })}
        >
          <option value="">{id.orders.allStatuses}</option>
          {ORDER_STATUSES.map((status: OrderStatus) => (
            <option key={status} value={status}>
              {id.orders.status[status]}
            </option>
          ))}
        </SelectField>
        <SelectField label={id.staff.city} name="kota" value={filters.locationId ?? ''} onChange={(event) => update({ kota: event.target.value })}>
          <option value="">{id.staff.allCities}</option>
          {cities.data?.map((city) => (
            <option key={city.id} value={city.id}>
              {city.name}
            </option>
          ))}
        </SelectField>
        <TextField label={id.staff.eventFrom} type="date" name="dari" value={filters.eventFrom ?? ''} onChange={(event) => update({ dari: event.target.value })} />
        <TextField label={id.staff.eventTo} type="date" name="sampai" value={filters.eventTo ?? ''} onChange={(event) => update({ sampai: event.target.value })} />
        <div className="col-span-2 flex items-center justify-between lg:col-span-4">
          <CheckboxField
            label={id.staff.unpaid}
            checked={filters.unpaid === true}
            onChange={(event) => update({ belumlunas: event.target.checked ? '1' : undefined })}
          />
          <Button variant="secondary" disabled={!filtered} onClick={() => setParams(new URLSearchParams())}>
            {id.orders.reset}
          </Button>
        </div>
      </form>

      <div className="mt-6">
        {orders.status === 'error' ? (
          <LoadError what={id.orders.loadError} error={orders.error} onRetry={orders.reload} />
        ) : !orders.data ? (
          <p className="text-stone-500">{id.common.loading}</p>
        ) : orders.data.data.length === 0 ? (
          <EmptyState>
            <p className="text-stone-600">{filtered ? id.orders.emptyFiltered : id.orders.empty}</p>
          </EmptyState>
        ) : (
          <>
            <p aria-live="polite" className="mb-2 text-sm text-stone-600">
              {id.orders.count(orders.data.meta.total)}
            </p>
            <div className={orders.status === 'loading' ? 'opacity-60' : ''}>
              <Table
                caption={id.staff.title}
                columns={[
                  { label: id.staff.columns.code },
                  { label: id.staff.columns.customer },
                  { label: id.staff.columns.event },
                  { label: id.staff.columns.package },
                  { label: id.staff.columns.total, right: true },
                  { label: id.staff.columns.paid, right: true },
                  { label: id.staff.columns.status },
                ]}
              >
                {orders.data.data.map((order) => (
                  <tr key={order.id}>
                    <Cell>
                      <Link
                        to={`/staf/pesanan/${order.id}`}
                        className="font-semibold text-accent underline underline-offset-4 hover:text-accent-hover"
                      >
                        {order.code}
                      </Link>
                    </Cell>
                    <Cell>
                      {order.customerName}
                      <span className="block text-xs text-stone-500">{order.customerWhatsapp}</span>
                    </Cell>
                    <Cell>
                      {formatShortDate(order.eventDate)}
                      <span className="block text-xs text-stone-500">{order.city}</span>
                    </Cell>
                    <Cell>{order.packageLabel}</Cell>
                    <Cell right>{formatRupiah(order.total)}</Cell>
                    <Cell right>{formatRupiah(order.amountPaid)}</Cell>
                    <Cell>
                      <OrderStatusBadge status={order.status} />
                    </Cell>
                  </tr>
                ))}
              </Table>
            </div>
            <Pagination
              page={orders.data.meta.page}
              totalPages={orders.data.meta.totalPages}
              onChange={(next) => update({ page: String(next) }, { push: true })}
            />
          </>
        )}
      </div>
    </section>
  )
}
