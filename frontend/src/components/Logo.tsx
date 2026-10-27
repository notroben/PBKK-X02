import { id } from '../i18n/id.ts'

/** Placeholder wordmark. It is swapped for the real logo when the artwork is ready (decision D8). */
export function Logo() {
  return (
    <span className="inline-flex items-center gap-2 text-lg font-bold tracking-tight">
      <span
        aria-hidden="true"
        className="grid size-8 place-items-center rounded-lg bg-amber-500 text-white"
      >
        F
      </span>
      {id.brand}
    </span>
  )
}
