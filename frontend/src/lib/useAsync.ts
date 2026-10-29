import { useEffect, useRef, useState } from 'react'

export type AsyncState<T> =
  | { status: 'loading'; data: T | undefined }
  | { status: 'ready'; data: T }
  | { status: 'error'; error: unknown; data: T | undefined }

/** What the last request that finished produced, and which request that was. */
type Outcome<T> =
  | { requestKey: string; failed: false; data: T }
  | { requestKey: string; failed: true; error: unknown; data: T | undefined }

/**
 * Runs `load` when the component appears and again whenever `key` changes (or `reload` is called),
 * and reports where it stands. `key` names the request: the same text means the same request, so
 * pass whatever the request depends on, such as the page number or the search in the address bar.
 *
 * While a newer answer is loading, the previous one stays in `data`, so a list does not blank out
 * between two searches. A request that is overtaken is cancelled through the `signal` it is given
 * and its answer is ignored: the screen always shows the latest request.
 */
export function useAsync<T>(load: (signal: AbortSignal) => Promise<T>, key: string) {
  const [outcome, setOutcome] = useState<Outcome<T>>()
  const [attempt, setAttempt] = useState(0)
  const requestKey = `${key}#${attempt}`

  // `load` is a new function on every render and closes over what that render saw. The request
  // below must call the newest one, without a new `load` being a reason to start a request.
  const latestLoad = useRef(load)
  useEffect(() => {
    latestLoad.current = load
  })

  useEffect(() => {
    const controller = new AbortController()
    latestLoad.current(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setOutcome({ requestKey, failed: false, data })
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setOutcome((previous) => ({ requestKey, failed: true, error, data: previous?.data }))
        }
      },
    )
    return () => controller.abort()
  }, [requestKey])

  // Nothing is stored for "loading": it is simply that no outcome belongs to the current request yet.
  const current = outcome?.requestKey === requestKey ? outcome : undefined
  const state: AsyncState<T> = !current
    ? { status: 'loading', data: outcome?.data }
    : current.failed
      ? { status: 'error', error: current.error, data: current.data }
      : { status: 'ready', data: current.data }

  return { ...state, reload: () => setAttempt((count) => count + 1) }
}
