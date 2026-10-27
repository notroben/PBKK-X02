import { useEffect, useState } from 'react'
import { getHealth } from '../api/client.ts'
import { id } from '../i18n/id.ts'

type Status = 'checking' | 'up' | 'down'

const TEXT: Record<Status, string> = {
  checking: id.apiStatus.checking,
  up: id.apiStatus.up,
  down: id.apiStatus.down,
}

const DOT: Record<Status, string> = {
  checking: 'bg-stone-400',
  up: 'bg-emerald-500',
  down: 'bg-red-500',
}

/** Shows whether the browser can reach the API: a quick check that CORS and the base URL are right. */
export function ApiStatus() {
  const [status, setStatus] = useState<Status>('checking')

  useEffect(() => {
    const controller = new AbortController()
    getHealth(controller.signal)
      .then(() => setStatus('up'))
      .catch(() => {
        // An aborted request just means the component went away; it is not an outage.
        if (!controller.signal.aborted) setStatus('down')
      })
    return () => controller.abort()
  }, [])

  return (
    <span className="inline-flex items-center gap-2 text-xs text-stone-500">
      <span
        aria-hidden="true"
        className={`size-2 rounded-full ${DOT[status]}`}
      />
      {id.apiStatus.label}: {TEXT[status]}
    </span>
  )
}
