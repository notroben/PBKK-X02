import { escapeLike } from './like';

describe('escapeLike', () => {
  it('leaves ordinary text alone', () => {
    expect(escapeLike('photobooth 360')).toBe('photobooth 360');
  });

  it.each([
    ['100%', '100\\%'],
    ['a_b', 'a\\_b'],
    ['back\\slash', 'back\\\\slash'],
    ['%_\\', '\\%\\_\\\\'],
  ])('escapes the wildcards in %p', (text, escaped) => {
    expect(escapeLike(text)).toBe(escaped);
  });
});
