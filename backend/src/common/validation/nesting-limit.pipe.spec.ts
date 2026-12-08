import {
  isNestedTooDeep,
  MAX_NESTING,
  NestingLimitPipe,
} from './nesting-limit.pipe';

/** `[[[…]]]`, that many arrays inside each other. */
const nested = (levels: number): unknown => {
  let value: unknown = 'x';
  for (let i = 0; i < levels; i += 1) value = [value];
  return value;
};

describe('isNestedTooDeep', () => {
  it.each([
    ['text', 'Budi Santoso'],
    ['a number', 12],
    ['nothing', null],
    ['an empty object', {}],
    ['an order', { addons: [{ code: 'extra-hour', qty: 1 }] }],
    ['the deepest nesting allowed', nested(MAX_NESTING)],
  ])('accepts %s', (_name, value) => {
    expect(isNestedTooDeep(value)).toBe(false);
  });

  it.each([
    ['one level too many', nested(MAX_NESTING + 1)],
    ['too deep inside a wider body', { name: 'a', extra: nested(MAX_NESTING) }],
    ['a hundred thousand levels, without overflowing', nested(100_000)],
  ])('refuses %s', (_name, value) => {
    expect(isNestedTooDeep(value)).toBe(true);
  });
});

describe('NestingLimitPipe', () => {
  const pipe = new NestingLimitPipe();
  const tooDeep = nested(MAX_NESTING + 1);

  it.each(['body', 'query', 'param'] as const)(
    'refuses a %s that is too deep, with MALFORMED_INPUT',
    (type) => {
      let thrown: unknown;
      try {
        pipe.transform(tooDeep, { type });
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toMatchObject({ code: 'MALFORMED_INPUT' });
    },
  );

  it('hands a good value on unchanged', () => {
    const value = { name: 'Budi' };

    expect(pipe.transform(value, { type: 'body' })).toBe(value);
  });

  it('does not judge what the application itself supplies', () => {
    expect(pipe.transform(tooDeep, { type: 'custom' })).toBe(tooDeep);
  });
});
