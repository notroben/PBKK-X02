/**
 * Suggests a slug (the address of a page) from a name: "Video Booth 360°" becomes
 * "video-booth-360". Accents are stripped, anything that is not a letter or digit becomes a hyphen,
 * and the result is cut to the 60 characters the API allows. It is only a suggestion; the admin
 * can type another and the API has the last word.
 */
export function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '')
}
