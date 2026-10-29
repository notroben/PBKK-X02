import { Link, type LinkProps } from 'react-router-dom'

/** A link inside a sentence. Underlined, so it is not recognised by colour alone (the accent is nearly black). */
export function TextLink(props: Omit<LinkProps, 'className'>) {
  return (
    <Link
      {...props}
      className="font-medium text-accent underline underline-offset-4 hover:text-accent-hover"
    />
  )
}
