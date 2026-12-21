import { useState } from 'react'
import { id } from '../i18n/id.ts'

/**
 * A service's picture: `public/art/services/<slug>.webp`, named after the service's slug. A service an admin adds later has
 * no file, so when the picture fails to load the service's first letter is drawn on a soft background instead. Both have the
 * pictures' 2 : 1 shape, so nothing is cropped and the page does not jump when the fallback appears.
 */
export function ServiceThumb({ slug, name }: { slug: string; name: string }) {
  // Remember *which* slug failed rather than that "one did": the same component then serves the next service without a reset.
  const [failedSlug, setFailedSlug] = useState<string | null>(null)

  if (failedSlug === slug) {
    return (
      <div
        role="img"
        aria-label={id.catalogue.thumbAlt(name)}
        className="grid aspect-[2/1] w-full place-items-center rounded-xl bg-accent-soft text-6xl font-bold text-accent/40"
      >
        {name.charAt(0).toUpperCase()}
      </div>
    )
  }

  return (
    <img
      src={`/art/services/${encodeURIComponent(slug)}.webp`}
      alt={id.catalogue.thumbAlt(name)}
      width={300}
      height={150}
      onError={() => setFailedSlug(slug)}
      className="aspect-[2/1] w-full rounded-xl object-cover"
    />
  )
}
