/**
 * The same WhatsApp rule as the API (backend/src/common/utils/phone.ts, TECHNICAL_DESIGN.md §5.8).
 * The API is the authority and checks again; this copy only lets the form say so before the
 * button is pressed. If one changes, change the other.
 */
export const WHATSAPP_PATTERN = /^628[1-9][0-9]{6,11}$/

/** "0812-3456-7890", "+62 812 3456 7890" and "812 3456 7890" all become 6281234567890. */
export function normaliseWhatsapp(input: string): string {
  const digits = input.replace(/\D/g, '')
  if (digits.startsWith('0')) return `62${digits.slice(1)}`
  if (digits.startsWith('8')) return `62${digits}`
  return digits
}

export function isValidWhatsapp(normalised: string): boolean {
  return WHATSAPP_PATTERN.test(normalised)
}
