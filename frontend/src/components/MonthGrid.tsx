import type { DateState, DayState } from '../api/availability.ts'
import { id } from '../i18n/id.ts'
import { weeksOf } from '../lib/calendar.ts'

type Look = DateState | 'unlisted' | 'loading'

/**
 * How each kind of day is drawn. These colours carry meaning (free, partly taken, gone) and not
 * branding, so they are not the accent's; they live here, once, for the grid and its legend to
 * share. The words written in the boxes matter as much as the colours: a colour alone cannot be
 * seen by everyone.
 */
const LOOK: Record<Look, string> = {
  available: 'border-stone-300 bg-white text-stone-900',
  half: 'border-amber-300 bg-amber-50 text-amber-900',
  full: 'border-stone-300 bg-stone-200 text-stone-500',
  unlisted: 'border-dashed border-stone-200 text-stone-300',
  loading: 'border-stone-200 bg-stone-100 text-stone-400',
}

const DAY_BOX = 'flex h-14 w-full flex-col items-center justify-center rounded-lg border text-sm sm:h-16'

interface DayProps {
  date: string
  look: Look
  selected: boolean
  /** Present only on a calendar that lets the visitor choose a day. */
  onSelect?: (date: string) => void
}

function Day({ date, look, selected, onSelect }: DayProps) {
  const content = (
    <>
      <time dateTime={date} className="font-semibold">
        {Number(date.slice(8))}
      </time>
      {look === 'available' && <span className="sr-only">{id.availability.cell.available}</span>}
      {(look === 'half' || look === 'full') && (
        <span className="text-[10px] leading-tight sm:text-xs">{id.availability.cell[look]}</span>
      )}
      {look === 'unlisted' && <span className="sr-only">{id.availability.unlisted}</span>}
    </>
  )

  // A day can be chosen only when it can still be booked: a full or closed day, and a date the
  // server did not list, stay plain boxes that cannot be pressed.
  if (onSelect && (look === 'available' || look === 'half')) {
    return (
      <button
        type="button"
        aria-pressed={selected}
        onClick={() => onSelect(date)}
        className={`${DAY_BOX} ${LOOK[look]} cursor-pointer hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
          selected ? 'border-accent ring-2 ring-accent' : ''
        }`}
      >
        {content}
      </button>
    )
  }
  return <div className={`${DAY_BOX} ${LOOK[look]}`}>{content}</div>
}

interface MonthGridProps {
  /** The month to draw, `2026-11`. */
  month: string
  /** What the API said about that month. A date it did not list cannot be booked. */
  days: DayState[]
  /** The answer is on its way: draw the month without any state, rather than another month's. */
  loading?: boolean
  /** The chosen day, `2026-11-04`, on a calendar where the visitor chooses one. */
  selected?: string
  /** Makes the days that can be booked pressable. Left out, the grid only displays. */
  onSelect?: (date: string) => void
}

/**
 * One month as a table, Monday first, each day showing whether it is free, partly taken or full.
 * It knows nothing of today's date, because the server already left out the dates that can no
 * longer (or not yet) be booked. It only displays, unless given `onSelect`: then the days that
 * can be booked can be pressed, which is how the booking wizard chooses the date.
 */
export function MonthGrid({ month, days, loading = false, selected, onSelect }: MonthGridProps) {
  const stateOf = new Map(days.map((day) => [day.date, day.state]))

  return (
    <table aria-busy={loading} className={`w-full table-fixed border-separate border-spacing-0 ${loading ? 'opacity-70' : ''}`}>
      <caption className="sr-only">{id.availability.monthLabel(month)}</caption>
      <thead>
        <tr>
          {id.availability.weekdays.map((weekday) => (
            <th key={weekday.short} scope="col" abbr={weekday.long} className="pb-1 text-xs font-semibold text-stone-500">
              {weekday.short}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weeksOf(month).map((week) => (
          <tr key={week.find(Boolean)}>
            {week.map((date, place) => (
              <td key={date ?? `empty-${place}`} className="p-0.5 sm:p-1">
                {date && (
                  <Day
                    date={date}
                    look={loading ? 'loading' : (stateOf.get(date) ?? 'unlisted')}
                    selected={date === selected}
                    onSelect={onSelect}
                  />
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** What the colours in the grid mean, drawn with the same looks the grid uses. */
export function StateLegend() {
  const items: { look: Look; label: string }[] = [
    { look: 'available', label: id.availability.states.available },
    { look: 'half', label: id.availability.states.half },
    { look: 'full', label: id.availability.states.full },
    { look: 'unlisted', label: id.availability.unlisted },
  ]

  return (
    <ul aria-label={id.availability.legend} className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-stone-600">
      {items.map((item) => (
        <li key={item.look} className="flex items-center gap-2">
          <span aria-hidden="true" className={`inline-block size-4 rounded border ${LOOK[item.look]}`} />
          {item.label}
        </li>
      ))}
    </ul>
  )
}
