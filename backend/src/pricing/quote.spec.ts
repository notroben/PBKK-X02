import { AppException } from '../common/exceptions/app.exception';
import {
  type AddonOffer,
  type PricedPackage,
  type PricingPolicy,
  quote,
  type Selection,
} from './quote';

const POLICY: PricingPolicy = { dpMinimum: 500_000, balanceDueDays: 3 };
const TODAY = '2026-11-10';

const basic: PricedPackage = {
  code: 'basic',
  label: 'Basic 2 Jam',
  durationHours: 2,
  price: 1_400_000,
  isTopTier: false,
  isActive: true,
};
const premium: PricedPackage = {
  ...basic,
  code: 'premium',
  label: 'Premium 4 Jam',
  durationHours: 4,
  price: 2_800_000,
  isTopTier: true,
};

const extraHour: AddonOffer = {
  code: 'extra-hour',
  label: 'Tambah durasi',
  price: 350_000,
  unit: 'jam',
  maxQty: null,
  capByDuration: true,
  isActive: true,
  isEnabled: true,
  requiresTopTier: false,
};
const backdrop: AddonOffer = {
  code: 'backdrop',
  label: 'Backdrop custom',
  price: 250_000,
  unit: 'set',
  maxQty: 3,
  capByDuration: false,
  isActive: true,
  isEnabled: true,
  requiresTopTier: false,
};
const video: AddonOffer = {
  code: 'video',
  label: 'Video highlight',
  price: 600_000,
  unit: 'set',
  maxQty: 1,
  capByDuration: false,
  isActive: true,
  isEnabled: true,
  requiresTopTier: true,
};
const OFFERS = [extraHour, backdrop, video];

function select(overrides: Partial<Selection> = {}): Selection {
  return { addons: [], paymentChoice: 'full', ...overrides };
}

/** The `code` (and details) of the exception a call throws, so a test can name the rule that fired. */
function refusal(run: () => unknown): { code: string; details?: unknown } {
  try {
    run();
  } catch (error) {
    if (error instanceof AppException) {
      return { code: error.code, details: error.details };
    }
    throw error;
  }
  throw new Error('expected the call to be refused, but it succeeded');
}

describe('quote: the price', () => {
  it('a package alone costs its price', () => {
    const result = quote(select(), basic, OFFERS, POLICY, TODAY);

    expect(result.total).toBe(1_400_000);
    expect(result.lines).toEqual([
      {
        kind: 'package',
        code: 'basic',
        label: 'Basic 2 Jam',
        qty: 1,
        unitPrice: 1_400_000,
        lineTotal: 1_400_000,
      },
    ]);
  });

  it('adds each add-on as its price times its quantity', () => {
    const result = quote(
      select({
        addons: [
          { code: 'extra-hour', qty: 1 },
          { code: 'backdrop', qty: 2 },
        ],
      }),
      basic,
      OFFERS,
      POLICY,
      TODAY,
    );

    expect(
      result.lines.map((line) => [line.code, line.qty, line.lineTotal]),
    ).toEqual([
      ['basic', 1, 1_400_000],
      ['extra-hour', 1, 350_000],
      ['backdrop', 2, 500_000],
    ]);
    expect(result.total).toBe(1_400_000 + 350_000 + 500_000);
  });

  it('keeps the add-ons in the order the customer listed them', () => {
    const result = quote(
      select({
        addons: [
          { code: 'backdrop', qty: 1 },
          { code: 'extra-hour', qty: 1 },
        ],
      }),
      basic,
      OFFERS,
      POLICY,
      TODAY,
    );

    expect(result.lines.map((line) => line.code)).toEqual([
      'basic',
      'backdrop',
      'extra-hour',
    ]);
  });

  it('the total is always the sum of the lines', () => {
    const result = quote(
      select({ addons: [{ code: 'backdrop', qty: 3 }] }),
      premium,
      OFFERS,
      POLICY,
      TODAY,
    );

    expect(result.total).toBe(
      result.lines.reduce((sum, line) => sum + line.lineTotal, 0),
    );
  });

  it('a free package is allowed, and costs nothing', () => {
    const free = { ...basic, price: 0 };

    expect(quote(select(), free, OFFERS, POLICY, TODAY).total).toBe(0);
  });

  it('a package that is switched off cannot be priced', () => {
    expect(
      refusal(() =>
        quote(select(), { ...basic, isActive: false }, OFFERS, POLICY, TODAY),
      ).code,
    ).toBe('PACKAGE_NOT_AVAILABLE');
  });
});

describe('quote: the add-on rules', () => {
  const ask = (
    addons: Selection['addons'],
    pkg: PricedPackage = basic,
    offers: AddonOffer[] = OFFERS,
  ) => refusal(() => quote(select({ addons }), pkg, offers, POLICY, TODAY));

  it.each([
    ['one that does not exist', 'nonsense'],
    ['one this service does not offer', 'hologram'],
  ])('refuses %s', (_name, code) => {
    expect(ask([{ code, qty: 1 }])).toEqual({
      code: 'ADDON_NOT_ALLOWED',
      details: { addon: code },
    });
  });

  it('refuses an add-on that is switched off', () => {
    const off = { ...backdrop, isActive: false };

    expect(ask([{ code: 'backdrop', qty: 1 }], basic, [off]).code).toBe(
      'ADDON_NOT_ALLOWED',
    );
  });

  it('refuses an add-on this service has disabled', () => {
    const disabled = { ...backdrop, isEnabled: false };

    expect(ask([{ code: 'backdrop', qty: 1 }], basic, [disabled]).code).toBe(
      'ADDON_NOT_ALLOWED',
    );
  });

  it('a top-tier add-on needs a top-tier package', () => {
    expect(ask([{ code: 'video', qty: 1 }], basic)).toEqual({
      code: 'ADDON_NEEDS_TOP_TIER',
      details: { addon: 'video' },
    });
    expect(() =>
      quote(
        select({ addons: [{ code: 'video', qty: 1 }] }),
        premium,
        OFFERS,
        POLICY,
        TODAY,
      ),
    ).not.toThrow();
  });

  it('the quantity may reach the add-on’s own limit, and not pass it', () => {
    expect(() =>
      quote(
        select({ addons: [{ code: 'backdrop', qty: 3 }] }),
        basic,
        OFFERS,
        POLICY,
        TODAY,
      ),
    ).not.toThrow();
    expect(ask([{ code: 'backdrop', qty: 4 }])).toEqual({
      code: 'ADDON_QTY_EXCEEDED',
      details: { addon: 'backdrop', limit: 3 },
    });
  });

  it('an add-on capped by duration cannot exceed the package’s hours', () => {
    // basic is 2 hours, premium 4; extra-hour has no limit of its own.
    expect(() =>
      quote(
        select({ addons: [{ code: 'extra-hour', qty: 2 }] }),
        basic,
        OFFERS,
        POLICY,
        TODAY,
      ),
    ).not.toThrow();
    expect(ask([{ code: 'extra-hour', qty: 3 }], basic)).toEqual({
      code: 'ADDON_QTY_EXCEEDED',
      details: { addon: 'extra-hour', limit: 2 },
    });
    expect(() =>
      quote(
        select({ addons: [{ code: 'extra-hour', qty: 4 }] }),
        premium,
        OFFERS,
        POLICY,
        TODAY,
      ),
    ).not.toThrow();
  });

  it('when both limits apply the tighter one wins', () => {
    const both: AddonOffer = { ...extraHour, maxQty: 1 };

    expect(ask([{ code: 'extra-hour', qty: 2 }], premium, [both])).toEqual({
      code: 'ADDON_QTY_EXCEEDED',
      details: { addon: 'extra-hour', limit: 1 },
    });
    const loose: AddonOffer = { ...extraHour, maxQty: 10 };
    expect(ask([{ code: 'extra-hour', qty: 5 }], premium, [loose])).toEqual({
      code: 'ADDON_QTY_EXCEEDED',
      details: { addon: 'extra-hour', limit: 4 },
    });
  });

  it('an add-on with no limit at all takes any quantity', () => {
    const open: AddonOffer = { ...backdrop, maxQty: null };

    expect(
      quote(
        select({ addons: [{ code: 'backdrop', qty: 500 }] }),
        basic,
        [open],
        POLICY,
        TODAY,
      ).total,
    ).toBe(1_400_000 + 500 * 250_000);
  });

  it.each([0, -1, 1.5, Number.NaN])('refuses the quantity %s', (qty) => {
    expect(ask([{ code: 'backdrop', qty }])).toEqual({
      code: 'ADDON_QTY_INVALID',
      details: { addon: 'backdrop' },
    });
  });

  it('refuses the same add-on listed twice, even when each line is within its limit', () => {
    // 2 + 2 would be 4, above the limit of 3: splitting the quantity must not get round it.
    expect(
      ask([
        { code: 'backdrop', qty: 2 },
        { code: 'backdrop', qty: 2 },
      ]),
    ).toEqual({ code: 'ADDON_DUPLICATED', details: { addon: 'backdrop' } });
  });
});

describe('quote: how it is paid', () => {
  const on = (eventDate: string | undefined, paymentChoice: 'full' | 'dp') =>
    quote(select({ eventDate, paymentChoice }), basic, OFFERS, POLICY, TODAY);

  it('the deposit is the minimum when the price is higher', () => {
    expect(on('2026-12-01', 'full').dpRequired).toBe(500_000);
  });

  it('the deposit is the whole price when the price is lower than the minimum', () => {
    const cheap = { ...basic, price: 300_000 };

    const result = quote(
      select({ eventDate: '2026-12-01', paymentChoice: 'dp' }),
      cheap,
      OFFERS,
      POLICY,
      TODAY,
    );

    expect(result.dpRequired).toBe(300_000);
    expect(result.amountDueNow).toBe(300_000);
  });

  it('paying in full means the whole price now, and no balance date', () => {
    const result = on('2026-12-01', 'full');

    expect(result.amountDueNow).toBe(1_400_000);
    expect(result.balanceDueBy).toBeNull();
  });

  it('paying a deposit means the deposit now, and the rest three days before the event', () => {
    const result = on('2026-12-01', 'dp');

    expect(result.amountDueNow).toBe(500_000);
    expect(result.balanceDueBy).toBe('2026-11-28');
  });

  it('the balance date follows the setting', () => {
    const result = quote(
      select({ eventDate: '2026-12-01', paymentChoice: 'dp' }),
      basic,
      OFFERS,
      { ...POLICY, balanceDueDays: 7 },
      TODAY,
    );

    expect(result.balanceDueBy).toBe('2026-11-24');
  });

  // Today is 10 November. The balance is due three days before the event, so a deposit
  // needs an event on the 13th or later.
  it.each([
    ['the day after today', '2026-11-11', false],
    ['two days away', '2026-11-12', false],
    ['exactly three days away (H-3)', '2026-11-13', true],
    ['four days away', '2026-11-14', true],
    ['next year', '2027-03-01', true],
  ])(
    'a deposit for an event %s: allowed is %s',
    (_name, eventDate, allowed) => {
      expect(on(eventDate, 'full').dpAllowed).toBe(allowed);
      if (allowed) {
        expect(() => on(eventDate, 'dp')).not.toThrow();
      } else {
        expect(refusal(() => on(eventDate, 'dp')).code).toBe('DP_NOT_ALLOWED');
      }
    },
  );

  it('counts the three days across a month and a year end', () => {
    const quoteOn = (today: string, eventDate: string) =>
      quote(
        select({ eventDate, paymentChoice: 'full' }),
        basic,
        OFFERS,
        POLICY,
        today,
      ).dpAllowed;

    expect(quoteOn('2026-12-29', '2027-01-01')).toBe(true);
    expect(quoteOn('2026-12-30', '2027-01-01')).toBe(false);
    expect(quoteOn('2028-02-27', '2028-03-01')).toBe(true); // 2028 has a 29 February
    expect(quoteOn('2028-02-28', '2028-03-01')).toBe(false);
  });

  it('without a date the price is known but a deposit is not decided', () => {
    const result = on(undefined, 'full');

    expect(result.total).toBe(1_400_000);
    expect(result.dpAllowed).toBeNull();
    expect(result.balanceDueBy).toBeNull();
  });

  it('a deposit cannot be chosen without a date', () => {
    expect(refusal(() => on(undefined, 'dp')).code).toBe('DP_NOT_ALLOWED');
  });

  it('the worked example in the design: Basic 2 Jam with one extra hour', () => {
    const result = quote(
      select({
        addons: [{ code: 'extra-hour', qty: 1 }],
        eventDate: '2026-12-12',
        paymentChoice: 'dp',
      }),
      basic,
      OFFERS,
      POLICY,
      TODAY,
    );

    expect(result).toMatchObject({
      total: 1_750_000,
      dpRequired: 500_000,
      amountDueNow: 500_000,
      dpAllowed: true,
      balanceDueBy: '2026-12-09',
    });
  });
});
