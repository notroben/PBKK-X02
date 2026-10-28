import type { SessionUser } from './types.ts'

/**
 * Who is signed in. Plain module state instead of a React context, so the HTTP client (which is
 * not a component) and the screens read the same thing; `useAuth` subscribes to it.
 *
 * The access token lives in this variable and nowhere else: not localStorage, not a cookie. A
 * script injected into the page cannot find it in storage, and a page reload loses it on
 * purpose, because the httpOnly refresh cookie brings the session back (see `restoreSession`).
 */
let accessToken: string | null = null

export type SessionStatus = 'loading' | 'authenticated' | 'anonymous'

export interface SessionSnapshot {
  status: SessionStatus
  user: SessionUser | null
}

/** Replaced, never edited, so React can tell that it changed. */
let snapshot: SessionSnapshot = { status: 'loading', user: null }
const listeners = new Set<() => void>()

function publish(next: SessionSnapshot): void {
  snapshot = next
  listeners.forEach((listener) => listener())
}

export const getAccessToken = (): string | null => accessToken
export const getSnapshot = (): SessionSnapshot => snapshot

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * A hint, not a credential: "this browser had a session". It lets a first-time visitor skip the
 * silent refresh (and the 401 it would log in the console). The cookie is what actually decides.
 * Storage can be blocked or full, so every access is guarded and the app works without it.
 */
const HINT_KEY = 'fm.session'

export function hasSessionHint(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) === '1'
  } catch {
    return false
  }
}

function rememberSession(signedIn: boolean): void {
  try {
    if (signedIn) localStorage.setItem(HINT_KEY, '1')
    else localStorage.removeItem(HINT_KEY)
  } catch {
    // Private mode or blocked storage: the session still works, it just will not survive a reload.
  }
}

export function setSession(token: string, user: SessionUser): void {
  accessToken = token
  rememberSession(true)
  publish({ status: 'authenticated', user })
}

/** The session is over (logout, or the refresh cookie was refused): forget everything. */
export function clearSession(): void {
  accessToken = null
  rememberSession(false)
  publish({ status: 'anonymous', user: null })
}

/** Not signed in right now, but the cookie may still be good (the API was unreachable): keep the hint. */
export function setAnonymous(): void {
  accessToken = null
  publish({ status: 'anonymous', user: null })
}
