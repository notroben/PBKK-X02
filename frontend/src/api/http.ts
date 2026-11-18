import { API_URL } from './client.ts'
import { clearSession, getAccessToken, setSession } from './session.ts'
import type { AuthResponse, FieldIssue } from './types.ts'

/** A failed API call, in the shape the API reports it (TECHNICAL_DESIGN.md §3.3). */
export class ApiError extends Error {
  status: number
  /** Stable and machine-readable, such as `EMAIL_TAKEN`. The UI shows its own sentence for it. */
  code: string
  details: FieldIssue[]

  constructor(status: number, code: string, message: string, details: FieldIssue[] = []) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** JSON for anything but a `FormData`, which is sent as a multipart form (a file upload). */
  body?: unknown
  /** False for calls made before signing in, where a 401 means "wrong password", not "token expired". */
  auth?: boolean
  /** Lets the caller cancel the call, for example when the answer is no longer wanted. */
  signal?: AbortSignal
}

async function send(
  path: string,
  { method = 'GET', body, auth = true, signal }: RequestOptions,
): Promise<Response> {
  const headers: Record<string, string> = {}
  // A form carries its own Content-Type, with the boundary between its parts: setting one by hand would break it.
  const isForm = body instanceof FormData
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json'
  const token = getAccessToken()
  if (auth && token) headers.Authorization = `Bearer ${token}`

  try {
    return await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      // Lets the browser send and store the refresh cookie on these cross-origin calls.
      credentials: 'include',
      signal,
    })
  } catch (error) {
    // A call cancelled on purpose is not a network failure: let the caller recognise it and move on.
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError(0, 'NETWORK_ERROR', 'The server could not be reached')
  }
}

async function toApiError(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as {
      code?: string
      message?: string
      details?: unknown
    }
    return new ApiError(
      response.status,
      body.code ?? 'HTTP_ERROR',
      body.message ?? `HTTP ${response.status}`,
      // `details` is a list of field issues for VALIDATION_FAILED, and anything else for other errors.
      Array.isArray(body.details) ? (body.details as FieldIssue[]) : [],
    )
  } catch {
    return new ApiError(response.status, 'HTTP_ERROR', `HTTP ${response.status}`)
  }
}

/**
 * Calls the API as the signed-in user. When the access token has expired (a 401) it quietly
 * swaps the refresh cookie for a new one and repeats the call once, so the person never sees it.
 */
async function call(path: string, options: RequestOptions): Promise<Response> {
  let response = await send(path, options)
  if (response.status === 401 && options.auth !== false && (await refreshSession())) {
    response = await send(path, options)
  }
  if (!response.ok) throw await toApiError(response)
  return response
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await call(path, options)
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T)
}

/**
 * Fetches a file the API only gives to someone who is signed in (a payment proof). A plain
 * `<img src>` or link cannot send the access token, which lives in memory and not in a cookie, so the
 * file is fetched here with the token and shown from the bytes it returns.
 */
export async function requestFile(path: string, signal?: AbortSignal): Promise<Blob> {
  return (await call(path, { signal })).blob()
}

async function attemptRefresh(): Promise<boolean> {
  try {
    const response = await fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    })
    if (!response.ok) {
      clearSession() // the cookie is expired, revoked or gone: this session is over
      return false
    }
    const body = (await response.json()) as AuthResponse
    setSession(body.accessToken, body.user)
    return true
  } catch {
    return false // the API is unreachable: not the same as being signed out, so change nothing
  }
}

/**
 * A refresh token works once. If two parts of the app (or two browser tabs) used the same one at
 * the same moment, the second would look like theft and the server would end the whole session.
 * So refreshes are made one at a time: within this tab, the callers share one request; across
 * tabs, a Web Lock makes the next tab wait, and it then sends the already-rotated cookie.
 */
let inFlight: Promise<boolean> | null = null

export function refreshSession(): Promise<boolean> {
  inFlight ??= withTabLock(attemptRefresh).finally(() => {
    inFlight = null
  })
  return inFlight
}

function withTabLock<T>(task: () => Promise<T>): Promise<T> {
  // `navigator.locks` is missing outside secure contexts and in some old browsers.
  return 'locks' in navigator ? navigator.locks.request('fotompel-refresh', task) : task()
}
