import { useState } from 'react'
import { getAvailability, type City } from '../api/availability.ts'
import { LoadError } from '../components/LoadError.tsx'
import { MonthGrid, StateLegend } from '../components/MonthGrid.tsx'
import { MonthNav } from '../components/MonthNav.tsx'
import { SelectField } from '../components/SelectField.tsx'
import { id } from '../i18n/id.ts'
import { currentMonthWib, readMonth } from '../lib/calendar.ts'
import { formatDate } from '../lib/dates.ts'
import { useAsync } from '../lib/useAsync.ts'
import type { BookingDraft } from './draft.ts'

interface StepDateProps {
  draft: BookingDraft
  update: (changes: Partial<BookingDraft>) => void
  cities: City[]
}

/**
 * Step 2: the city, then a day on its calendar. The calendar is the one of the "Cek tanggal" page,
 * with the days that can be booked made pressable. Changing the city clears the date, because
 * another city has another calendar (design §9).
 */
export function StepDate({ draft, update, cities }: StepDateProps) {
  const thisMonth = currentMonthWib()
  const city = cities.find((candidate) => candidate.slug === draft.citySlug)
  // Start on the month of the chosen day, when there is one, and on this month otherwise.
  const [month, setMonth] = useState(() => readMonth(draft.eventDate ? draft.eventDate.slice(0, 7) : null, thisMonth))
  const [clearedByCity, setClearedByCity] = useState(false)

  const calendar = useAsync(async (signal) => (city ? await getAvailability(city.id, month, signal) : []), `${city?.id ?? ''}|${month}`)

  return (
    <div className="space-y-5">
      <h2 className="text-xl font-bold">{id.booking.date.title}</h2>

      <SelectField
        label={id.booking.date.city}
        name="kota"
        value={draft.citySlug}
        onChange={(event) => {
          setClearedByCity(draft.eventDate !== '')
          update({ citySlug: event.target.value, eventDate: '' })
        }}
      >
        <option value="">—</option>
        {cities.map((option) => (
          <option key={option.id} value={option.slug}>
            {option.name}
          </option>
        ))}
      </SelectField>

      {city && (
        <div className="max-w-xl space-y-4">
          <MonthNav month={month} thisMonth={thisMonth} onChange={setMonth} />

          {calendar.status === 'error' ? (
            <LoadError what={id.availability.calendarError} error={calendar.error} onRetry={calendar.reload} />
          ) : (
            <>
              <MonthGrid
                month={month}
                days={calendar.status === 'ready' ? calendar.data : []}
                loading={calendar.status === 'loading'}
                selected={draft.eventDate}
                onSelect={(date) => {
                  setClearedByCity(false)
                  update({ eventDate: date })
                }}
              />
              {calendar.status === 'ready' && calendar.data.length === 0 && (
                <p className="text-sm text-stone-600">{id.availability.nothingToBook}</p>
              )}
            </>
          )}

          <StateLegend />
          <p className="text-sm text-stone-500">{id.booking.date.hint}</p>
        </div>
      )}

      <p aria-live="polite" className="font-medium">
        {draft.eventDate ? id.booking.date.chosen(formatDate(draft.eventDate)) : city ? id.booking.date.noneChosen : ''}
      </p>
      {clearedByCity && <p className="text-sm text-stone-600">{id.booking.date.clearedByCity}</p>}
    </div>
  )
}
