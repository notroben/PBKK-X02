import { plainToInstance } from 'class-transformer';
import { IsString, validateSync } from 'class-validator';
import { flattenValidationErrors } from './validation-errors';
import {
  CleanText,
  HasDigit,
  HasLetter,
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
});
