/**
 * Business dates (an event day, a balance deadline) are calendar days in Jakarta, not instants.
 * They are written as text, `2026-11-04`, the way PostgreSQL's `date` column and the API write
 * them. A JavaScript `Date` appears only inside these helpers, and only in UTC, so neither the
 * server's own time zone nor daylight saving time can move a date by a day.
 */

/** Jakarta (WIB) is UTC+7 all year round: Indonesia does not use daylight saving time. */
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Today's date in Jakarta at the instant `now` (pass `clock.now()`). Taking the date from the UTC
 * clock instead is wrong for seven hours every day: at 00:30 on the 4th in Jakarta it is still
 * the 3rd in UTC, and a "today" that lags like that shifts every deadline counted from it.
 */
export function todayWib(now: Date): string {
  return new Date(now.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 10);
}

/** The date `days` after `date`, or before it when `days` is negative. `date` must be a real date. */
export function addDays(date: string, days: number): string {
  const milliseconds = Date.parse(`${date}T00:00:00Z`) + days * MS_PER_DAY;
  return new Date(milliseconds).toISOString().slice(0, 10);
}

/** Every date of a month in order: `2026-11` gives `2026-11-01` up to `2026-11-30`. */
export function datesOfMonth(month: string): string[] {
  const dates: string[] = [];
  for (
    let date = `${month}-01`;
    date.startsWith(month);
    date = addDays(date, 1)
  ) {
    dates.push(date);
  }
  return dates;
}

/**
 * Whether `text` is a real calendar day written `2026-11-04`, years 2000 to 2099. A pattern alone
 * would accept `2026-02-30`, and some date parsers quietly turn that into 2 March; so the day is
 * also required to come back unchanged from a round trip through a real date.
 */
export function isRealDate(text: string): boolean {
  if (!/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(text)) {
    return false;
  }
  const milliseconds = Date.parse(`${text}T00:00:00Z`);
  return (
    Number.isFinite(milliseconds) &&
    new Date(milliseconds).toISOString().slice(0, 10) === text
  );
}
