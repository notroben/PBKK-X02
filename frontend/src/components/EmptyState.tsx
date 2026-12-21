import type { ReactNode } from 'react'

/** What a list shows when it has nothing to list: Tompel curled up, and the sentence (or two) the page gives it. */
export function EmptyState({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={`flex flex-col items-center rounded-xl border-2 border-dashed border-stone-300 p-8 text-center ${className}`}
    >
      {/* Decorative: the page's own sentence below says what is going on. */}
      <img src="/art/tompel/empty.webp" alt="" width={214} height={160} className="mb-4 h-40 w-auto" />
      {children}
    </div>
  )
}
