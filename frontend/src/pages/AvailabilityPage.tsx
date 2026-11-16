import { useSearchParams } from 'react-router-dom'
import { getAvailability, listCities } from '../api/availability.ts'
import { LoadError } from '../components/LoadError.tsx'
import { MonthGrid, StateLegend } from '../components/MonthGrid.tsx'
import { MonthNav } from '../components/MonthNav.tsx'
import { SelectField } from '../components/SelectField.tsx'
import { id } from '../i18n/id.ts'
import { currentMonthWib, readMonth } from '../lib/calendar.ts'
import { useAsync } from '../lib/useAsync.ts'

/**
 * Which dates a city can still take. The city and the month live in the address bar (`?kota=` and
 * `?bulan=`), so a view can be shared and walked back with the Back button.
 */
export function AvailabilityPage() {
  const [params, setParams] = useSearchParams()
  const thisMonth = currentMonthWib()

  const cities = useAsync(listCities, '')
  // An address with a city nobody knows (a stale link) falls back to the first city.
  const city = cities.data?.find((candidate) => candidate.slug === params.get('kota')) ?? cities.data?.[0]

  const month = readMonth(params.get('bulan'), thisMonth)

  const calendar = useAsync(
    async (signal) => (city ? await getAvailability(city.id, month, signal) : []),
    `${city?.id ?? ''}|${month}`,
  )

  function show(changes: { kota?: string; bulan?: string }) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next) // each choice is a step of its own, so Back returns to the one before
  }

  return (
    <section>
      <h1 className="text-3xl font-bold tracking-tight">{id.availability.title}</h1>
      <p className="mt-2 max-w-2xl text-stone-600">{id.availability.lead}</p>

      <div className="mt-6 max-w-xl">
        {cities.status === 'error' ? (
          <LoadError what={id.availability.citiesError} error={cities.error} onRetry={cities.reload} />
        ) : !cities.data ? (
          <p className="text-stone-500">{id.common.loading}</p>
        ) : !city ? (
          <p className="rounded-xl border-2 border-dashed border-stone-300 p-10 text-center text-stone-600">
            {id.availability.noCities}
          </p>
        ) : (
          <div className="space-y-4">
            <SelectField
              label={id.availability.city}
              name="kota"
              value={city.slug}
              onChange={(event) => show({ kota: event.target.value })}
            >
              {cities.data.map((option) => (
                <option key={option.id} value={option.slug}>
                  {option.name}
                </option>
              ))}
            </SelectField>

            <MonthNav month={month} thisMonth={thisMonth} onChange={(next) => show({ bulan: next })} />

            {calendar.status === 'error' ? (
              <LoadError what={id.availability.calendarError} error={calendar.error} onRetry={calendar.reload} />
            ) : (
              <>
                <MonthGrid
                  month={month}
                  days={calendar.status === 'ready' ? calendar.data : []}
                  loading={calendar.status === 'loading'}
                />
                {calendar.status === 'ready' && calendar.data.length === 0 && (
                  <p className="text-sm text-stone-600">{id.availability.nothingToBook}</p>
                )}
              </>
            )}

            <StateLegend />
            <p className="text-sm text-stone-500">{id.availability.note}</p>
          </div>
        )}
      </div>
    </section>
  )
}
