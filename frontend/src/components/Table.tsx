import type { ReactNode } from 'react'

interface Column {
  label: string
  /** Right-align the column, as the one with the row's buttons is. */
  right?: boolean
}

interface TableProps {
  /** Read out by screen readers, not shown. */
  caption: string
  columns: Column[]
  children: ReactNode
}

/** A plain table in a box that scrolls sideways on a narrow screen. Put `<tr>` rows of `<Cell>` inside. */
export function Table({ caption, columns, children }: TableProps) {
  return (
    <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-stone-50 text-stone-600">
          <tr>
            {columns.map((column) => (
              <th key={column.label} scope="col" className={`px-4 py-3 font-medium ${column.right ? 'text-right' : ''}`}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-200">{children}</tbody>
      </table>
    </div>
  )
}

export function Cell({ right = false, children }: { right?: boolean; children: ReactNode }) {
  return <td className={`px-4 py-3 ${right ? 'whitespace-nowrap text-right' : ''}`}>{children}</td>
}
