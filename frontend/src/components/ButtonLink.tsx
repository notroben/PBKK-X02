import { Link, type LinkProps } from 'react-router-dom'
import { buttonClasses, type ButtonSize, type ButtonVariant } from './buttonStyles.ts'

interface ButtonLinkProps extends Omit<LinkProps, 'className'> {
  variant?: ButtonVariant
  size?: ButtonSize
  wide?: boolean
}

/** A link to another page that looks like a button. */
export function ButtonLink({ variant, size, wide, ...link }: ButtonLinkProps) {
  return <Link {...link} className={buttonClasses({ variant, size, wide })} />
}
