import { useEffect, useRef, useState } from 'react'

/**
 * Text typed into a search box that lives in the address bar. `value` is what the address bar
 * holds; the box shows `draft`, which follows every keystroke at once. Only when typing pauses
 * for `delay` milliseconds is `commit` called with the draft, so the page does not search (and
 * the address does not change) on every letter. When `value` changes from outside (the Back
 * button, a reset), the draft follows it.
 */
export function useDebouncedDraft(value: string, commit: (next: string) => void, delay = 350) {
  const [draft, setDraft] = useState(value)

  // Follow `value` when it changes from outside. React's documented way to do this is to adjust
  // state while rendering, which re-renders at once, instead of in an effect after the fact.
  const [seenValue, setSeenValue] = useState(value)
  if (value !== seenValue) {
    setSeenValue(value)
    setDraft(value)
  }

  // The timer must call the newest `commit`: an older one would hold an out-of-date address.
  const latestCommit = useRef(commit)
  useEffect(() => {
    latestCommit.current = commit
  })

  useEffect(() => {
    if (draft === value) return
    const timer = setTimeout(() => latestCommit.current(draft), delay)
    return () => clearTimeout(timer)
  }, [draft, value, delay])

  return [draft, setDraft] as const
}
