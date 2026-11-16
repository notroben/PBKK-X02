import { id } from '../i18n/id.ts'
import { MONTHS_AHEAD, monthsBetween, shiftMonth } from '../lib/calendar.ts'
import { Button } from './Button.tsx'

interface MonthNavProps {
  /** The month shown, `2026-11`. */
  month: string
  /** This month in Jakarta: the buttons do not go before it. */
  thisMonth: string
  onChange: (month: string) => void
}

/** "← Sebelumnya", the month's name, "Berikutnya →": the way both calendars step through months. */
export function MonthNav({ month, thisMonth, onChange }: MonthNavProps) {
  const monthsAhead = monthsBetween(thisMonth, month)

  return (
    <div className="flex items-center justify-between gap-2">
      <Button variant="secondary" size="sm" disabled={monthsAhead <= 0} onClick={() => onChange(shiftMonth(month, -1))}>
        {/* One line, so the arrow stays beside its word on a narrow phone. */}
        <span className="whitespace-nowrap">{id.availability.previousMonth}</span>
      </Button>
      <h2 aria-live="polite" className="text-center text-base font-bold sm:text-lg">
        {id.availability.monthLabel(month)}
      </h2>
      <Button
        variant="secondary"
        size="sm"
        disabled={monthsAhead >= MONTHS_AHEAD}
        onClick={() => onChange(shiftMonth(month, 1))}
      >
        <span className="whitespace-nowrap">{id.availability.nextMonth}</span>
      </Button>
    </div>
  )
}
