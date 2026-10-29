/** How the box of a text field, a select or a text area looks. The error state turns the border red. */
export function controlClasses(hasError: boolean): string {
  return `mt-1 block w-full rounded-lg border bg-white px-3 py-2 text-stone-900 shadow-sm focus:outline-none focus:ring-2 ${
    hasError ? 'border-red-400 focus:ring-red-200' : 'border-stone-300 focus:border-accent focus:ring-accent/25'
  }`
}

/** The id of the note under a field, so the control can point at it with `aria-describedby`. */
export function noteIdOf(controlId: string): string {
  return `${controlId}-note`
}
