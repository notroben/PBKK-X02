import type { ButtonHTMLAttributes } from 'react'
import { buttonClasses, type ButtonSize, type ButtonVariant } from './buttonStyles.ts'

interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  /** While true the button ignores clicks, so a form cannot be submitted twice. */
  busy?: boolean
  variant?: ButtonVariant
  size?: ButtonSize
  wide?: boolean
}

export function Button({ busy = false, variant, size, wide, children, ...button }: ButtonProps) {
  return (
    <button
      {...button}
      // A button inside a form submits it unless told otherwise; asking for that should be explicit.
      type={button.type ?? 'button'}
      disabled={busy || button.disabled}
      className={buttonClasses({ variant, size, wide })}
    >
      {children}
    </button>
  )
}
