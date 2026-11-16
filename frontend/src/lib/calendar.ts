/**
 * Calendar arithmetic for the month grid. Months are written `2026-11` and days `2026-11-04`, the
 * way the API and the address bar write them. A `Date` is used only to ask what weekday a day is
 * and how long a month is, always in UTC, so the visitor's own time zone cannot shift a day.
 */

/** Years 2000 to 2099, as the API accepts them. */
export const MONTH_PATTERN = /^20\d{2}-(0[1-9]|1[0-2])$/

export function isMonth(text: string | null): text is string {
  return text !== null && MONTH_PATTERN.test(text)
}

/** Jakarta is UTC+7 all year round, and the business keeps its dates in Jakarta time (design §5.1). */
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000

/** The month it is now in Jakarta. The page starts there, whatever time zone the visitor's device is in. */
export function currentMonthWib(now: Date = new Date()): string {
  return new Date(now.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 7)
}

function monthIndex(month: string): number {
  const [year, number] = month.split('-').map(Number)
  return year * 12 + (number - 1)
}

/** The month `delta` months after `month`, or before it when `delta` is negative: `2026-12` and 1 give `2027-01`. */
export function shiftMonth(month: string, delta: number): string {
  const index = monthIndex(month) + delta
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`
}

/** How many months `to` is after `from` (negative when it is before). */
export function monthsBetween(from: string, to: string): number {
  return monthIndex(to) - monthIndex(from)
}

/**
 * The weeks of a month, Monday first, as rows of seven. Each entry is a day (`2026-11-04`), or
 * null for a place that belongs to the neighbouring month and is left empty.
 */
export function weeksOf(month: string): (string | null)[][] {
  const [year, number] = month.split('-').map(Number)
  const weekdayOfFirst = new Date(Date.UTC(year, number - 1, 1)).getUTCDay() // 0 is Sunday
  const emptyBefore = (weekdayOfFirst + 6) % 7 // Monday is 0
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate() // day 0 of next month is this month's last

  const places: (string | null)[] = Array.from({ length: emptyBefore }, () => null)
  for (let day = 1; day <= length; day++) places.push(`${month}-${String(day).padStart(2, '0')}`)
  while (places.length % 7 !== 0) places.push(null)

  const weeks: (string | null)[][] = []
  for (let start = 0; start < places.length; start += 7) weeks.push(places.slice(start, start + 7))
  return weeks
}

/**
 * How many months ahead the month buttons go: a year, which is what the default booking horizon
 * allows (design §3.5). The server still decides which dates in those months can really be
 * booked; this only keeps the buttons from walking into years where nothing ever can.
 */
export const MONTHS_AHEAD = 12

/** The month asked for in the address, or this month when it is missing, nonsense, past or too far ahead. */
export function readMonth(wanted: string | null, thisMonth: string): string {
  if (!isMonth(wanted)) return thisMonth
  const ahead = monthsBetween(thisMonth, wanted)
  return ahead >= 0 && ahead <= MONTHS_AHEAD ? wanted : thisMonth
}
