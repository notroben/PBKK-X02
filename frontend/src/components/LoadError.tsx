import { messageForError } from '../i18n/errors.ts'
import { id } from '../i18n/id.ts'
import { Alert } from './Alert.tsx'
import { Button } from './Button.tsx'

interface LoadErrorProps {
  /** What could not be loaded, as a sentence: "Katalog belum bisa dimuat." */
  what: string
  /** The error that came back, so a lost connection is told apart from a server fault. */
  error?: unknown
  onRetry: () => void
}

/** What a list or a page shows when its data could not be fetched, with a way to try again. */
export function LoadError({ what, error, onRetry }: LoadErrorProps) {
  return (
    <div className="space-y-3">
      <Alert>
        {what} {error ? messageForError(error) : null}
      </Alert>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        {id.catalogue.retry}
      </Button>
    </div>
  )
}
