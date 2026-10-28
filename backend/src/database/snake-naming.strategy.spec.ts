import { SnakeNamingStrategy, toSnakeCase } from './snake-naming.strategy';

describe('toSnakeCase', () => {
  it.each([
    ['passwordHash', 'password_hash'],
    ['createdAt', 'created_at'],
    ['userId', 'user_id'],
    ['email', 'email'],
    ['familyId2', 'family_id2'],
  ])('%s becomes %s', (property, column) => {
    expect(toSnakeCase(property)).toBe(column);
  });
});

describe('SnakeNamingStrategy', () => {
  const strategy = new SnakeNamingStrategy();

  it('names a column after its property in snake_case', () => {
    expect(strategy.columnName('lastLoginAt', undefined, [])).toBe(
      'last_login_at',
    );
  });

  it('keeps an explicit column name', () => {
    expect(strategy.columnName('lastLoginAt', 'last_seen', [])).toBe(
      'last_seen',
    );
  });

  it('prefixes the columns of an embedded object', () => {
    expect(strategy.columnName('street', undefined, ['billingAddress'])).toBe(
      'billing_address_street',
    );
  });

  it('names a join column after the relation and the key it points at', () => {
    expect(strategy.joinColumnName('replacedBy', 'id')).toBe('replaced_by_id');
  });
});
