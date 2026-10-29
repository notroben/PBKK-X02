import { offsetOf, paginated } from './paginated';

describe('offsetOf', () => {
  it.each([
    [1, 20, 0],
    [2, 20, 20],
    [3, 5, 10],
    [10_000, 100, 999_900],
  ])('page %i of %i per page starts after %i rows', (page, limit, offset) => {
    expect(offsetOf({ page, limit })).toBe(offset);
  });
});

describe('paginated', () => {
  it('wraps the rows with where they sit in the whole list', () => {
    expect(paginated(['a', 'b'], 7, { page: 2, limit: 2 })).toEqual({
      data: ['a', 'b'],
      meta: { page: 2, limit: 2, total: 7, totalPages: 4 },
    });
  });

  it.each([
    [0, 20, 0],
    [1, 20, 1],
    [20, 20, 1],
    [21, 20, 2],
    [100, 7, 15],
  ])('%i items at %i per page is %i pages', (total, limit, pages) => {
    expect(paginated([], total, { page: 1, limit }).meta.totalPages).toBe(
      pages,
    );
  });
});
