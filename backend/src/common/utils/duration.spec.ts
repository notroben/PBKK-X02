import { durationToSeconds } from './duration';

describe('durationToSeconds', () => {
  it.each([
    ['30s', 30],
    ['15m', 900],
    ['2h', 7_200],
    ['7d', 604_800],
    ['1d', 86_400],
  ])('reads %s as %i seconds', (text, seconds) => {
    expect(durationToSeconds(text)).toBe(seconds);
  });

  it.each(['', '15', 'm', '0m', '-5m', '1.5h', '7 d', '7w', '15M', ' 15m'])(
    'rejects %p',
    (text) => {
      expect(() => durationToSeconds(text)).toThrow('is not a duration');
    },
  );
});
