import { onlyDefined } from './defined';

describe('onlyDefined', () => {
  it('drops the keys that were left out', () => {
    expect(onlyDefined({ name: 'Basic', price: undefined })).toEqual({
      name: 'Basic',
    });
  });

  it('keeps null, which asks for a nullable column to be cleared', () => {
    expect(onlyDefined({ maxQty: null, unit: undefined })).toEqual({
      maxQty: null,
    });
  });

  it('keeps values that are falsy but were sent', () => {
    expect(onlyDefined({ price: 0, isActive: false, tagline: '' })).toEqual({
      price: 0,
      isActive: false,
      tagline: '',
    });
  });

  it('works on a class instance whose declared fields are all undefined', () => {
    class Body {
      name?: string;
      price?: number;
    }
    const body = Object.assign(new Body(), { price: 5 });

    expect(onlyDefined(body)).toEqual({ price: 5 });
  });

  it('does not change what it is given', () => {
    const values = { a: 1, b: undefined };

    onlyDefined(values);

    expect(values).toEqual({ a: 1, b: undefined });
  });
});
