import { type DateState, dateState, effectiveCapacity } from './date-state';

describe('dateState', () => {
  // [held, capacity, blocked, expected]
  const CASES: [number, number, boolean, DateState][] = [
    // A city that runs one event a day: there is no "half".
    [0, 1, false, 'available'],
    [1, 1, false, 'full'],
    [2, 1, false, 'full'], // more than allowed happens when the capacity is lowered later
    // A city that runs two.
    [0, 2, false, 'available'],
    [1, 2, false, 'half'],
    [2, 2, false, 'full'],
    [3, 2, false, 'full'],
    // A bigger one.
    [0, 5, false, 'available'],
    [1, 5, false, 'half'],
    [4, 5, false, 'half'],
    [5, 5, false, 'full'],
    // A closed day is full, whatever else is true of it.
    [0, 1, true, 'full'],
    [0, 2, true, 'full'],
    [1, 2, true, 'full'],
    [2, 2, true, 'full'],
  ];

  it.each(CASES)(
    '%i held of %i, blocked %s, is %s',
    (held, capacity, blocked, expected) => {
      expect(dateState({ held, capacity, blocked })).toBe(expected);
    },
  );

  it('tells a closed day from a full day nowhere in its answer', () => {
    const closed = dateState({ held: 0, capacity: 2, blocked: true });
    const full = dateState({ held: 2, capacity: 2, blocked: false });

    expect(closed).toBe(full);
  });
});

describe('effectiveCapacity', () => {
  it.each([
    ['no override (null)', 2, null, 2],
    ['no slot row at all (undefined)', 2, undefined, 2],
    ['an override above the usual number', 1, 3, 3],
    ['an override below the usual number', 3, 1, 1],
    ['an override equal to the usual number', 2, 2, 2],
  ])('%s', (_name, city, override, expected) => {
    expect(effectiveCapacity(city, override)).toBe(expected);
  });
});
