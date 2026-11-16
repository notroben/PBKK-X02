/**
 * Dates and moments the way an Indonesian reads them. A business date is the text `2026-12-12`; it
 * is read as midnight UTC and printed in UTC, so the visitor's own time zone cannot move it by a
 * day. An instant (`createdAt`, `expiresAt`) is shown on Jakarta's clock, whatever the device says.
 */

const longDate = new Intl.DateTimeFormat('id-ID', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

const shortDate = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

const moment = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'Asia/Jakarta',
})

/** `Sabtu, 12 Desember 2026` */
export function formatDate(date: string): string {
  return longDate.format(new Date(`${date}T00:00:00Z`))
}

/** `12 Des 2026`, for tables. */
export function formatShortDate(date: string): string {
  return shortDate.format(new Date(`${date}T00:00:00Z`))
}

/** `17 November 2026 pukul 10.30 WIB` */
export function formatMoment(instant: string): string {
  return `${moment.format(new Date(instant))} WIB`
}

/** Whether `text` is a real day written `2026-12-12`. The address bar can be edited by hand, so a date in it is checked before it is sent on. */
export function isDateText(text: string | null): text is string {
  if (text === null || !/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(text)) return false
  const milliseconds = Date.parse(`${text}T00:00:00Z`)
  return Number.isFinite(milliseconds) && new Date(milliseconds).toISOString().slice(0, 10) === text
}
