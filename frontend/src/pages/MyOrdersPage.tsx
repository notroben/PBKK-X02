import { Link, useSearchParams } from 'react-router-dom'
import { listMyOrders, ORDER_STATUSES, type MyOrdersQuery, type OrderStatus } from '../api/orders.ts'
import { Button } from '../components/Button.tsx'
import { ButtonLink } from '../components/ButtonLink.tsx'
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
function readFilters(params: URLSearchParams): MyOrdersQuery {
  const page = params.get('page')
  const status = params.get('status')
  const from = params.get('from')
  const to = params.get('to')
  return {
    status: ORDER_STATUSES.find((candidate) => candidate === status),
    from: isDateText(from) ? from : undefined,
    to: isDateText(to) ? to : undefined,
    q: params.get('q')?.trim().slice(0, 30) || undefined,
    page: page !== null && /^\d{1,5}$/.test(page) && Number(page) >= 1 && Number(page) <= MAX_PAGE ? Number(page) : undefined,
  }
}

/** A customer's own orders, newest first. What was chosen lives in the address bar, as on the catalogue. */
export function MyOrdersPage() {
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
  const orders = useAsync((signal) => listMyOrders(filters, signal), params.toString())
  const filtered = params.size > 0

  return (
    <section>
      <h1 className="text-3xl font-bold tracking-tight">{id.orders.myTitle}</h1>
      <p className="mt-2 text-stone-600">{id.orders.myLead}</p>

      <form
        role="search"
        onSubmit={(event) => event.preventDefault()}
        className="mt-6 grid grid-cols-2 gap-4 rounded-xl border border-stone-200 bg-white p-4 lg:grid-cols-4"
      >
        <div className="col-span-2 lg:col-span-1">
          <TextField
            label={id.orders.q}
            type="search"
            name="q"
            placeholder={id.orders.qPlaceholder}
            autoComplete="off"
            maxLength={30}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="col-span-2 lg:col-span-1">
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
        </div>
        <TextField
          label={id.orders.from}
          type="date"
          name="from"
          value={filters.from ?? ''}
          onChange={(event) => update({ from: event.target.value })}
        />
        <TextField
          label={id.orders.to}
          type="date"
          name="to"
          value={filters.to ?? ''}
          onChange={(event) => update({ to: event.target.value })}
        />
        <div className="col-span-2 flex justify-end lg:col-span-4">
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
          <div className="rounded-xl border-2 border-dashed border-stone-300 p-10 text-center">
            <p className="text-stone-600">{filtered ? id.orders.emptyFiltered : id.orders.empty}</p>
            {!filtered && (
              <p className="mt-4">
                <ButtonLink to="/pesan">{id.orders.startBooking}</ButtonLink>
              </p>
            )}
          </div>
        ) : (
          <>
            <p aria-live="polite" className="mb-2 text-sm text-stone-600">
              {id.orders.count(orders.data.meta.total)}
            </p>
            <div className={orders.status === 'loading' ? 'opacity-60' : ''}>
              <Table
                caption={id.orders.myTitle}
                columns={[
                  { label: id.orders.columns.code },
                  { label: id.orders.columns.eventDate },
                  { label: id.orders.columns.city },
                  { label: id.orders.columns.package },
                  { label: id.orders.columns.total, right: true },
                  { label: id.orders.columns.status },
                ]}
              >
                {orders.data.data.map((order) => (
                  <tr key={order.id}>
                    <Cell>
                      <Link
                        to={`/pesanan/${order.id}`}
                        className="font-semibold text-accent underline underline-offset-4 hover:text-accent-hover"
                      >
                        {order.code}
                      </Link>
                    </Cell>
                    <Cell>{formatShortDate(order.eventDate)}</Cell>
                    <Cell>{order.city}</Cell>
                    <Cell>{order.packageLabel}</Cell>
                    <Cell right>{formatRupiah(order.total)}</Cell>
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
