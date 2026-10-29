export type ButtonVariant = 'primary' | 'secondary' | 'danger'
export type ButtonSize = 'md' | 'sm'

interface ButtonLook {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Stretch to the width of the container, as the submit button of a narrow form does. */
  wide?: boolean
}

const VARIANT: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-accent-muted',
  secondary:
    'border border-stone-300 bg-white text-stone-800 hover:bg-stone-100 disabled:cursor-not-allowed disabled:text-stone-400',
  danger:
    'border border-red-300 bg-white text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:text-red-300',
}

const SIZE: Record<ButtonSize, string> = {
  md: 'px-5 py-2.5',
  sm: 'px-3 py-1.5 text-sm',
}

/** How every button, and every link that looks like one, is drawn. One place, so they cannot drift apart. */
export function buttonClasses({ variant = 'primary', size = 'md', wide = false }: ButtonLook = {}): string {
  return [
    'inline-flex items-center justify-center rounded-lg font-semibold',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
    VARIANT[variant],
    SIZE[size],
    wide ? 'w-full' : '',
  ].join(' ')
}
