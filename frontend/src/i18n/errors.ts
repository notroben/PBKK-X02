import { ApiError } from '../api/http.ts'
import { id } from './id.ts'

const codeMessages: Record<string, string> = id.errors.codes
const fieldMessages: Record<string, Record<string, string>> = id.errors.fields
const anyFieldMessages: Record<string, string> = id.errors.anyField

/** A sentence for whatever went wrong with a request as a whole. */
export function messageForError(error: unknown): string {
  if (error instanceof ApiError) return codeMessages[error.code] ?? id.errors.unknown
  return id.errors.unknown
}

/**
 * A sentence for one field's broken rule: the one written for that field if there is one, else the
 * general sentence for that rule, else undefined.
 */
export function messageForField(field: string, code: string): string | undefined {
  return fieldMessages[field]?.[code] ?? anyFieldMessages[code]
}
