import type { RegistrationValues } from '../api/auth.ts'
import { isValidWhatsapp, normaliseWhatsapp } from './phone.ts'

export type RegistrationField = keyof RegistrationValues

/** Field → the code of the first rule it breaks. The codes are the API's, so one table translates both. */
export type FieldErrors = Partial<Record<RegistrationField, string>>

/**
 * The registration rules (TECHNICAL_DESIGN.md §5.8, §6.1), checked in the browser. The API checks
 * them again and has the last word; this only saves a round trip and a confusing wait.
 */
export function validateRegistration(values: RegistrationValues): FieldErrors {
  const errors: FieldErrors = {}

  const email = values.email.trim()
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'IS_EMAIL'
  }

  const name = values.fullName.replace(/\s+/g, ' ').trim()
  if (name.length < 2) errors.fullName = 'MIN_LENGTH'
  else if (name.length > 100) errors.fullName = 'MAX_LENGTH'

  if (!isValidWhatsapp(normaliseWhatsapp(values.whatsapp))) {
    errors.whatsapp = 'INVALID_WHATSAPP'
  }

  const { password } = values
  if (password.length < 10) errors.password = 'MIN_LENGTH'
  else if (password.length > 128) errors.password = 'MAX_LENGTH'
  else if (!/\p{L}/u.test(password)) errors.password = 'NEEDS_LETTER'
  else if (!/\d/.test(password)) errors.password = 'NEEDS_DIGIT'

  return errors
}
