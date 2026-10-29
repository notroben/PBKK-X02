/**
 * Turns what was typed into a whole number, or NaN when it is not one. Blank must not become 0: a
 * price left empty would then be saved as free. NaN travels to the API as `null`, which the API
 * refuses with a message the form shows.
 */
export function parseWhole(text: string): number {
  const trimmed = text.trim()
  return /^\d{1,15}$/.test(trimmed) ? Number(trimmed) : Number.NaN
}
