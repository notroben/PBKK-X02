import { isValidWhatsapp, normaliseWhatsapp } from './phone';

describe('normaliseWhatsapp', () => {
  it.each([
    ['0812-3456-7890', '6281234567890'],
    ['0812 3456 7890', '6281234567890'],
    ['+62 812 3456 7890', '6281234567890'],
    ['62812-3456-7890', '6281234567890'],
    ['812 3456 7890', '6281234567890'],
    ['(0812) 3456.7890', '6281234567890'],
    ['  081234567890  ', '6281234567890'],
  ])('turns %p into %s', (input, expected) => {
    expect(normaliseWhatsapp(input)).toBe(expected);
  });

  it('leaves a number that is not Indonesian for the validator to reject', () => {
    expect(normaliseWhatsapp('+1 (415) 555-0132')).toBe('14155550132');
    expect(normaliseWhatsapp('hello')).toBe('');
  });
});

describe('isValidWhatsapp', () => {
  it.each([
    '6281234567890', // typical, 13 digits
    '628123456789', // 12 digits
    '6281234567', // 10 digits, the shortest allowed
    '628123456789012', // 15 digits, the longest allowed
    '6285212345678',
  ])('accepts %s', (number) => {
    expect(isValidWhatsapp(number)).toBe(true);
  });

  it.each([
    ['123123123123', 'the junk number PhotoJo used to accept'],
    ['62812345', 'too short'],
    ['6281234567890123', 'too long'],
    ['628012345678', 'the digit after 628 cannot be 0'],
    ['6221234567', 'a Jakarta landline'],
    ['6212345678901', 'not a mobile prefix'],
    ['', 'empty'],
    [
      '+6281234567890',
      'the plus sign is removed by normalisation, not accepted here',
    ],
    [
      '62 812 3456 7890',
      'spaces are removed by normalisation, not accepted here',
    ],
  ])('rejects %p (%s)', (number) => {
    expect(isValidWhatsapp(number)).toBe(false);
  });

  it('accepts what normalisation makes of the usual ways to write a number', () => {
    for (const typed of ['0812-3456-7890', '+62 812 3456 7890', '8123456789']) {
      expect(isValidWhatsapp(normaliseWhatsapp(typed))).toBe(true);
    }
  });
});
