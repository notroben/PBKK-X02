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

/** One broken rule on one field, from a `VALIDATION_FAILED` answer. */
export interface FieldIssue {
  field: string
  code: string
  message: string
}
