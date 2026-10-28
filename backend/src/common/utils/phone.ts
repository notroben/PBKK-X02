/**
 * An Indonesian mobile number in international form without the "+": 62, then 8, then a
 * non-zero digit, then 6 to 11 more digits. Length alone accepted junk such as 123123123123 in
 * PhotoJo; the operator prefix is what rejects rubbish. Landlines are excluded on purpose.
 */
export const WHATSAPP_PATTERN = /^628[1-9][0-9]{6,11}$/;

/**
 * Reduces whatever a person typed ("0812-3456-7890", "+62 812 3456 7890", "812 3456 7890") to
 * digits in international form. The result is not necessarily valid; check it with
 * `isValidWhatsapp`.
 */
export function normaliseWhatsapp(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function isValidWhatsapp(normalised: string): boolean {
  return WHATSAPP_PATTERN.test(normalised);
}
