import { normaliseWhatsapp } from '../common/utils/phone';

/** A search with more words than this ignores the rest. It bounds the work one request can ask for. */
export const MAX_SEARCH_WORDS = 5;

/** The words of a search. `CleanText` has already reduced the gaps between them to single spaces. */
export function searchWords(q: string | undefined): string[] {
  return (q ?? '').split(' ').filter(Boolean).slice(0, MAX_SEARCH_WORDS);
}

/**
 * The digit strings a word could mean as part of a WhatsApp number, or none when it is not a
 * number at all. Staff may type a number as the customer wrote it (`0812…`) or as a middle piece
 * (`812345`), while the database holds `62812…`, so both the digits as typed and their normalised
 * form are tried. Fewer than three digits typed would match nearly every number, so they are
 * ignored. (Normalising adds a `62`, so the length is judged on what was typed.)
 */
export function phoneFragments(word: string): string[] {
  if (!/^[+\d-]+$/.test(word)) return [];
  const typed = word.replace(/\D/g, '');
  if (typed.length < 3) return [];
  return [...new Set([typed, normaliseWhatsapp(word)])];
}
