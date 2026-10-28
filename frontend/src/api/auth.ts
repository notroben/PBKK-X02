import { request, refreshSession } from './http.ts'
import { clearSession, getSnapshot, hasSessionHint, setAnonymous, setSession } from './session.ts'
import type { AuthResponse } from './types.ts'

export interface RegistrationValues {
  email: string
  password: string
  fullName: string
  whatsapp: string
}

export async function login(email: string, password: string): Promise<void> {
  const session = await request<AuthResponse>('/auth/login', {
    method: 'POST',
    body: { email, password },
    auth: false,
  })
  setSession(session.accessToken, session.user)
}

/** Creates the account, then signs in with the same details, so a new customer lands signed in. */
export async function register(values: RegistrationValues): Promise<void> {
  await request('/auth/register', { method: 'POST', body: values, auth: false })
  await login(values.email, values.password)
}

export async function logout(): Promise<void> {
  try {
    await request('/auth/logout', { method: 'POST' })
  } catch {
    // Whether or not the server could be told, this browser is signed out.
  }
  clearSession()
}

let restoring: Promise<void> | null = null

/**
 * Runs once when the app starts. The access token does not survive a reload, so a returning
 * visitor is signed back in silently: the refresh cookie is exchanged for a new access token.
 */
export function restoreSession(): Promise<void> {
  restoring ??= (async () => {
    if (!hasSessionHint()) {
      setAnonymous()
      return
    }
    await refreshSession()
    // Still undecided means the API could not be reached; show the signed-out view for now.
    if (getSnapshot().status === 'loading') setAnonymous()
  })()
  return restoring
}
