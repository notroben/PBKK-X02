import type { ButtonHTMLAttributes } from 'react'

/** The main call to action. While `busy` it ignores clicks, so a form cannot be submitted twice. */
export function Button({
  busy = false,
  children,
  ...button
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> & { busy?: boolean }) {
  return (
    <button
      {...button}
      disabled={busy || button.disabled}
      className="w-full rounded-lg bg-amber-500 px-5 py-2.5 font-semibold text-white hover:bg-amber-600 disabled:cursor-not-allowed disabled:bg-amber-300"
    >
      {children}
    </button>
  )
}
