export type Role = 'customer' | 'operator' | 'admin'

/** The signed-in account, as `POST /auth/login` and `POST /auth/refresh` return it. */
export interface SessionUser {
  id: string
  email: string
  fullName: string
  whatsapp: string | null
  role: Role
}

export interface AuthResponse {
  accessToken: string
  /** Seconds until the access token expires. */
  expiresIn: number
  user: SessionUser
}

/** What every list endpoint answers with: one page of items, and where it sits in the whole list. */
export interface Paginated<T> {
  data: T[]
  meta: { page: number; limit: number; total: number; totalPages: number }
}

/** One broken rule on one field, from a `VALIDATION_FAILED` answer. */
export interface FieldIssue {
  field: string
  code: string
  message: string
}
