import { plainToInstance } from 'class-transformer';
import { IsString, validateSync } from 'class-validator';
import { flattenValidationErrors } from './validation-errors';
import {
  CleanMultilineText,
  CleanText,
  HasDigit,
  HasLetter,
  IsMonth,
  IsSlug,
  IsWhatsapp,
  NormaliseEmail,
  NormaliseWhatsapp,
} from './decorators';

class Sample {
  @NormaliseEmail()
  @IsString()
  email: string;

  @CleanText()
  @IsString()
  name: string;

  @NormaliseWhatsapp()
  @IsWhatsapp()
  whatsapp: string;

  @HasLetter()
  @HasDigit()
  password: string;

  @CleanMultilineText()
  @IsString()
  notes: string;

  @IsSlug()
  slug: string;

  @IsMonth()
  month: string;
}

function build(input: Record<string, unknown>): Sample {
  return plainToInstance(Sample, input);
}

describe('transforms', () => {
  it('lower-cases and trims an email', () => {
    expect(build({ email: '  Budi@Example.COM ' }).email).toBe(
      'budi@example.com',
    );
  });

  it('replaces control characters with spaces and collapses whitespace in a name', () => {
    expect(build({ name: '  Budi\n\tSantoso\u0000  Jr ' }).name).toBe(
      'Budi Santoso Jr',
    );
  });

  it('normalises a WhatsApp number', () => {
    expect(build({ whatsapp: '0812-3456-7890' }).whatsapp).toBe(
      '6281234567890',
    );
  });

  describe('multi-line text', () => {
    const clean = (notes: string) => build({ notes }).notes;

    it('keeps the line breaks and the blank line between paragraphs', () => {
      expect(clean('Satu\nDua\n\nTiga')).toBe('Satu\nDua\n\nTiga');
    });

    it('turns Windows and old Mac line endings into plain ones', () => {
      expect(clean('Satu\r\nDua\rTiga')).toBe('Satu\nDua\nTiga');
    });

    it('limits a run of blank lines to one, and drops spaces at the end of a line', () => {
      expect(clean('Satu   \n\n\n\n\nDua')).toBe('Satu\n\nDua');
    });

    it('replaces control characters, tabs included, with spaces', () => {
      expect(clean('a\u0000b\tc\u0007d')).toBe('a b c d');
    });

    it('trims the ends', () => {
      expect(clean('\n\n  Halo  \n\n')).toBe('Halo');
    });

    it('leaves a value that is not a string for @IsString to reject', () => {
      expect(build({ notes: 5 }).notes).toBe(5);
    });
  });

  it('leaves values that are not strings for the type validators to reject', () => {
    const sample = build({ email: 42, name: null, whatsapp: undefined });

    expect(sample.email).toBe(42);
    expect(sample.name).toBeNull();
    expect(sample.whatsapp).toBeUndefined();
  });
});

describe('validators report their own stable code', () => {
  function codesFor(input: Record<string, unknown>): string[] {
    return flattenValidationErrors(validateSync(build(input))).map(
      (error) => `${error.field}:${error.code}`,
    );
  }

  const valid = {
    email: 'budi@example.com',
    name: 'Budi',
    whatsapp: '0812-3456-7890',
    password: 'tompel-2026',
    notes: 'ok',
    slug: 'photobooth-klasik',
    month: '2026-11',
  };

  it('accepts a valid sample', () => {
    expect(codesFor(valid)).toEqual([]);
  });

  it('INVALID_WHATSAPP', () => {
    expect(codesFor({ ...valid, whatsapp: '123123123123' })).toEqual([
      'whatsapp:INVALID_WHATSAPP',
    ]);
  });

  it('NEEDS_DIGIT', () => {
    expect(codesFor({ ...valid, password: 'only-letters-here' })).toEqual([
      'password:NEEDS_DIGIT',
    ]);
  });

  it('NEEDS_LETTER', () => {
    expect(codesFor({ ...valid, password: '1234567890' })).toEqual([
      'password:NEEDS_LETTER',
    ]);
  });

  it('counts letters from any alphabet', () => {
    expect(codesFor({ ...valid, password: 'пароль-2026' })).toEqual([]);
  });

  it('rejects values that are not strings', () => {
    expect(codesFor({ ...valid, password: 12345678901 })).toEqual(
      expect.arrayContaining(['password:NEEDS_LETTER', 'password:NEEDS_DIGIT']),
    );
  });

  it.each(['photobooth', 'video-booth-360', '360', 'a1-b2-c3'])(
    'INVALID_SLUG accepts %p',
    (slug) => {
      expect(codesFor({ ...valid, slug })).toEqual([]);
    },
  );

  it.each([
    '',
    'Photobooth', // upper case
    'photo booth', // space
    'photo_booth', // underscore
    '-photobooth', // leading hyphen
    'photobooth-', // trailing hyphen
    'photo--booth', // doubled hyphen
    '../etc', // path
    'photobooth\n', // a trailing line break
    'fotó', // not ASCII
  ])('INVALID_SLUG rejects %p', (slug) => {
    expect(codesFor({ ...valid, slug })).toEqual(['slug:INVALID_SLUG']);
  });

  it('INVALID_SLUG rejects a value that is not a string', () => {
    expect(codesFor({ ...valid, slug: 360 })).toEqual(['slug:INVALID_SLUG']);
  });

  it.each(['2026-01', '2026-11', '2026-12', '2000-01', '2099-12'])(
    'INVALID_MONTH accepts %p',
    (month) => {
      expect(codesFor({ ...valid, month })).toEqual([]);
    },
  );

  it.each([
    '',
    '2026-00', // no month 0
    '2026-13', // no month 13
    '2026-1', // the month needs two digits
    '2026-011',
    '202611', // the hyphen is part of it
    '2026/11',
    '2026-11-04', // a whole date is not a month
    '1999-12', // before this century
    '2100-01', // after it
    ' 2026-11',
    '2026-11\n', // a trailing line break
    'november',
    '2026-1e',
  ])('INVALID_MONTH rejects %p', (month) => {
    expect(codesFor({ ...valid, month })).toEqual(['month:INVALID_MONTH']);
  });

  it('INVALID_MONTH rejects a value that is not a string', () => {
    expect(codesFor({ ...valid, month: 202611 })).toEqual([
      'month:INVALID_MONTH',
    ]);
  });
});
