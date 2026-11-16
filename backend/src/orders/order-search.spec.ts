import { MAX_SEARCH_WORDS, phoneFragments, searchWords } from './order-search';

describe('searchWords', () => {
  it('splits on single spaces', () => {
    expect(searchWords('budi santoso')).toEqual(['budi', 'santoso']);
  });

  it('is empty for nothing', () => {
    expect(searchWords(undefined)).toEqual([]);
    expect(searchWords('')).toEqual([]);
  });

  it('keeps only the first few words', () => {
    expect(searchWords('a b c d e f g')).toHaveLength(MAX_SEARCH_WORDS);
  });
});

describe('phoneFragments', () => {
  it.each([
    [
      'a number as the customer wrote it',
      '0812-3456',
      ['08123456', '628123456'],
    ],
    ['a number in international form', '62812345', ['62812345']],
    ['a piece from the middle', '812345', ['812345', '62812345']],
    ['a number with a plus', '+62812345', ['62812345']],
  ])('%s', (_name, word, expected) => {
    expect(phoneFragments(word)).toEqual(expected);
  });

  it.each([
    ['a name', 'budi'],
    ['an order code', 'FM-2026-0142'],
    ['two digits, which match nearly every number', '08'],
    ['a word with a digit in it', 'budi2'],
  ])('finds nothing in %s', (_name, word) => {
    expect(phoneFragments(word)).toEqual([]);
  });
});
