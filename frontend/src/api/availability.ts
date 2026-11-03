import { toQuery } from '../lib/query.ts'
import { request } from './http.ts'

/**
 * The cities and their calendars (TECHNICAL_DESIGN.md §7.2). Neither call needs an account. A city
 * is called `City` here because `Location` is a type the browser already has.
 */

export interface City {
  id: string
  slug: string
  name: string
}

/** `half` means part of the day is taken. `full` means no room left, or closed: a visitor cannot tell which. */
export type DateState = 'available' | 'half' | 'full'

export interface DayState {
  /** A calendar day in Jakarta, `2026-11-04`. */
  date: string
  state: DateState
}

export function listCities(signal?: AbortSignal): Promise<City[]> {
  return request('/locations', { auth: false, signal })
}

/**
 * The dates of `month` (`2026-11`) that can still be booked, with their state. A date that is not
 * in the answer cannot be booked: it is already past, too soon, or too far ahead. The server
 * decides that, so the page never judges "today" with its own clock.
 */
export function getAvailability(cityId: string, month: string, signal?: AbortSignal): Promise<DayState[]> {
  return request(`/locations/${encodeURIComponent(cityId)}/availability${toQuery({ month })}`, {
    auth: false,
    signal,
  })
}
