import { id } from '../i18n/id.ts'
import { Button } from './Button.tsx'

interface PaginationProps {
  page: number
  totalPages: number
  onChange: (page: number) => void
}

/** Previous / next with "page X of Y" between. Draws nothing when everything fits on one page. */
export function Pagination({ page, totalPages, onChange }: PaginationProps) {
  if (totalPages <= 1) return null

  return (
    <nav aria-label={id.pagination.label} className="mt-8 flex items-center justify-between gap-4">
      <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        {id.pagination.previous}
      </Button>
      <span className="text-sm text-stone-600">{id.pagination.position(page, totalPages)}</span>
      <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        {id.pagination.next}
      </Button>
    </nav>
  )
}
