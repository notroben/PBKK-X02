import { useSyncExternalStore } from 'react'
import { login, logout, register } from '../api/auth.ts'
import { getSnapshot, subscribe } from '../api/session.ts'

/** The signed-in user, re-rendering the component when it changes, plus the three things you can do about it. */
export function useAuth() {
  const { status, user } = useSyncExternalStore(subscribe, getSnapshot)
  return { status, user, login, register, logout }
}
