import { id } from '../i18n/id.ts'

/**
 * Stand-in for a service's photo (decision D8: the artwork arrives later, and nothing waits on it).
 * It draws the service's first letter on a soft background. When real pictures exist this is the
 * one place that changes.
 */
export function ServiceThumb({ name, large = false }: { name: string; large?: boolean }) {
  return (
    <div
      role="img"
      aria-label={id.catalogue.thumbAlt(name)}
      className={`grid place-items-center rounded-xl bg-accent-soft font-bold text-accent/40 ${
        large ? 'h-48 text-7xl' : 'h-32 text-5xl'
      }`}
    >
      {name.charAt(0).toUpperCase()}
    </div>
  )
}
