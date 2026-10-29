/**
 * Makes a person's text safe to put inside an `ILIKE '%…%'` pattern. In a pattern `%` means
 * "anything" and `_` means "any one character", so a search for `100%` or `a_b` would otherwise
 * match far more than was typed. Each of them, and the escape character itself, gets a backslash in
 * front, which is PostgreSQL's default escape for LIKE.
 *
 * This is not about SQL injection: the value always travels as a bound parameter. It is about the
 * search meaning what the person typed.
 */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, '\\$&');
}
