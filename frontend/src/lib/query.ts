/**
 * Builds a query string (`?q=photobooth&page=2`) from the values that are set. A value that is
 * `undefined` or empty is left out, so a blank search box does not send `?q=`.
 */
export function toQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value))
  }
  const text = search.toString()
  return text === '' ? '' : `?${text}`
}
