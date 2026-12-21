import { id } from '../i18n/id.ts'

/** The FotoMpel wordmark, the author's own artwork (`public/art/`). It is the whole logo: there is no separate mark. */
export function Logo() {
  return <img src="/art/logo-wordmark.png" alt={id.brand} width={160} height={32} className="h-8 w-auto" />
}
