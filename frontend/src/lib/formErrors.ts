import { ApiError } from '../api/http.ts'
import { messageForError, messageForField } from '../i18n/errors.ts'
import { id } from '../i18n/id.ts'

export interface FormProblems {
  /** One sentence for each field the API found wrong, by field name. */
  fields: Record<string, string>
  /** What went wrong with the save as a whole; null when there is nothing to say beyond the fields. */
  general: string | null
}

/** The same problems without the complaint about one field: typing in a field answers it. */
export function withoutField(problems: FormProblems, field: string): FormProblems {
  if (!(field in problems.fields)) return problems
  const fields = { ...problems.fields }
  delete fields[field]
  return { ...problems, fields }
}

/**
 * Reads a failed save. A validation failure becomes one sentence per field. A conflict such as a
 * taken slug is pinned to the field it is about (`fieldOfCode` says which). Anything else, a lost
 * connection for instance, is a general problem. Used by the admin forms, which send what was
 * typed and let the API judge it.
 */
export function problemsFrom(error: unknown, fieldOfCode: Record<string, string> = {}): FormProblems {
  if (error instanceof ApiError) {
    if (error.code === 'VALIDATION_FAILED') {
      const fields: Record<string, string> = {}
      for (const { field, code } of error.details) {
        fields[field] ??= messageForField(field, code) ?? id.errors.unknown
      }
      return { fields, general: id.errors.codes.VALIDATION_FAILED }
    }
    const field = fieldOfCode[error.code]
    if (field) return { fields: { [field]: messageForError(error) }, general: null }
  }
  return { fields: {}, general: messageForError(error) }
}
