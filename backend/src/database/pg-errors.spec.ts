import { QueryFailedError } from 'typeorm';
import {
  isForeignKeyViolation,
  isUniqueViolation,
  isUnreadableText,
} from './pg-errors';

function queryFailed(driverError: object): QueryFailedError {
  return new QueryFailedError('INSERT ...', [], driverError as Error);
}

describe('isUniqueViolation', () => {
  it('recognises a unique violation', () => {
    expect(isUniqueViolation(queryFailed({ code: '23505' }))).toBe(true);
  });

  it('can insist on a particular index', () => {
    const error = queryFailed({
      code: '23505',
      constraint: 'users_email_lower_uq',
    });

    expect(isUniqueViolation(error, 'users_email_lower_uq')).toBe(true);
    expect(isUniqueViolation(error, 'some_other_index')).toBe(false);
  });

  it('ignores other database errors', () => {
    expect(isUniqueViolation(queryFailed({ code: '23503' }))).toBe(false); // foreign key
    expect(isUniqueViolation(queryFailed({}))).toBe(false);
  });

  it('ignores errors that did not come from a query', () => {
    expect(isUniqueViolation(new Error('boom'))).toBe(false);
    expect(isUniqueViolation(undefined)).toBe(false);
    expect(isUniqueViolation({ code: '23505' })).toBe(false);
  });
});

describe('isUnreadableText', () => {
  it.each(['22021', '22P05'])('recognises error %s', (code) => {
    expect(isUnreadableText(queryFailed({ code }))).toBe(true);
  });

  it('ignores other errors', () => {
    expect(isUnreadableText(queryFailed({ code: '23505' }))).toBe(false);
    expect(isUnreadableText(queryFailed({}))).toBe(false);
    expect(isUnreadableText({ code: '22021' })).toBe(false);
  });
});

describe('isForeignKeyViolation', () => {
  it('recognises a foreign-key violation', () => {
    expect(isForeignKeyViolation(queryFailed({ code: '23503' }))).toBe(true);
  });

  it('ignores other database errors', () => {
    expect(isForeignKeyViolation(queryFailed({ code: '23505' }))).toBe(false); // unique
    expect(isForeignKeyViolation(queryFailed({}))).toBe(false);
  });

  it('ignores errors that did not come from a query', () => {
    expect(isForeignKeyViolation(new Error('boom'))).toBe(false);
    expect(isForeignKeyViolation(undefined)).toBe(false);
    expect(isForeignKeyViolation({ code: '23503' })).toBe(false);
  });
});
