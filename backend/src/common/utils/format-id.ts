/**
 * Numbers and dates the way an Indonesian customer reads them, for the text the server writes
 * itself: emails and invoices. (The web app has its own copy of the rupiah rule in
 * `frontend/src/lib/money.ts`; they are two programs and share no code.)
 */

const rupiah = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

/** Whole rupiah with dots between the thousands: `Rp 1.400.000`. */
export function formatRupiah(amount: number): string {
  return rupiah.format(amount);
}

const longDate = new Intl.DateTimeFormat('id-ID', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  // A business date has no time of day. Reading `2026-12-12` as midnight UTC and printing it in
  // UTC keeps the day exactly as it is, whatever the server's own time zone.
  timeZone: 'UTC',
});

/** A business date `2026-12-12` as `Sabtu, 12 Desember 2026`. */
export function formatDate(date: string): string {
  return longDate.format(new Date(`${date}T00:00:00Z`));
}

const longMoment = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'Asia/Jakarta',
});

/** An instant as Jakarta's clock shows it: `17 November 2026 pukul 10.30 WIB`. */
export function formatMoment(instant: Date): string {
  return `${longMoment.format(instant)} WIB`;
}
