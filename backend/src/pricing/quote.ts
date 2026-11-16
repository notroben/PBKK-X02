import { addDays } from '../common/utils/wib-time';
import {
  addonDuplicated,
  addonNeedsTopTier,
  addonNotAllowed,
  addonQtyExceeded,
  addonQtyInvalid,
  dpNotAllowed,
  packageNotAvailable,
} from './pricing.errors';

/**
 * Pricing, as pure functions: rows go in, a price comes out. Nothing here reads the database, the
 * clock or the settings; the caller passes in everything (design §5.2). That is what makes it
 * cheap to test every rule, and it is why `POST /orders/quote` and `POST /orders` cannot disagree:
 * both call `quote()` with the same arguments.
 */

/** Pay the whole price, or a deposit now and the rest before the event. */
export const PAYMENT_CHOICES = ['full', 'dp'] as const;
export type PaymentChoice = (typeof PAYMENT_CHOICES)[number];

/** What the customer picked. Never a price: prices come from the catalogue rows below. */
export interface Selection {
  addons: { code: string; qty: number }[];
  paymentChoice: PaymentChoice;
  /** `2026-12-12`. Without it the price is still known, but whether a deposit is allowed is not. */
  eventDate?: string;
}

/** The package, as the catalogue holds it right now. */
export interface PricedPackage {
  code: string;
  label: string;
  durationHours: number;
  price: number;
  isTopTier: boolean;
  isActive: boolean;
}

/** One add-on together with the terms on which this service offers it (`ServiceAddon`). */
export interface AddonOffer {
  code: string;
  label: string;
  price: number;
  unit: string;
  maxQty: number | null;
  capByDuration: boolean;
  isActive: boolean;
  isEnabled: boolean;
  requiresTopTier: boolean;
}

/** The business rules that are settings, so a test can try other values (design §3.5). */
export interface PricingPolicy {
  /** The deposit: verified payments reaching this (or the whole price, if less) lock the date. */
  dpMinimum: number;
  /** The balance is due this many days before the event. */
  balanceDueDays: number;
}

/** One line of the quote: the package, or one add-on. An order copies these lines. */
export interface QuoteLine {
  kind: 'package' | 'addon';
  code: string;
  label: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface Quote {
  lines: QuoteLine[];
  /** The sum of the lines, whole rupiah. */
  total: number;
  paymentChoice: PaymentChoice;
  /** The deposit that locks the date: `min(dpMinimum, total)`. The same for either choice. */
  dpRequired: number;
  /** What to pay now to get the date: the whole `total` for `full`, the deposit for `dp`. */
  amountDueNow: number;
  /**
   * Whether the customer may choose `dp`. `null` while there is no event date to judge by.
   * Reported for either choice, so the page can switch the option off before it is picked.
   */
  dpAllowed: boolean | null;
  /** When the rest is due, for `dp` only: `balanceDueDays` before the event. */
  balanceDueBy: string | null;
}

/**
 * Prices a selection.
 *
 * @param today today in Jakarta, `2026-11-16`: the deposit rule counts days from it.
 * @throws AppException with a code for the first rule the selection breaks.
 */
export function quote(
  selection: Selection,
  pkg: PricedPackage,
  offers: AddonOffer[],
  policy: PricingPolicy,
  today: string,
): Quote {
  if (!pkg.isActive) throw packageNotAvailable();

  const lines: QuoteLine[] = [
    {
      kind: 'package',
      code: pkg.code,
      label: pkg.label,
      qty: 1,
      unitPrice: pkg.price,
      lineTotal: pkg.price,
    },
    ...addonLines(selection.addons, pkg, offers),
  ];
  const total = lines.reduce((sum, line) => sum + line.lineTotal, 0);

  const dpRequired = Math.min(policy.dpMinimum, total);
  const dpAllowed =
    selection.eventDate === undefined
      ? null
      : addDays(today, policy.balanceDueDays) <= selection.eventDate;

  if (selection.paymentChoice === 'dp' && dpAllowed !== true) {
    throw dpNotAllowed();
  }
  const paysDeposit = selection.paymentChoice === 'dp';

  return {
    lines,
    total,
    paymentChoice: selection.paymentChoice,
    dpRequired,
    amountDueNow: paysDeposit ? dpRequired : total,
    dpAllowed,
    balanceDueBy:
      paysDeposit && selection.eventDate !== undefined
        ? addDays(selection.eventDate, -policy.balanceDueDays)
        : null,
  };
}

/** The add-ons' lines, after checking every rule of §5.2 step 2 for each. */
function addonLines(
  chosen: Selection['addons'],
  pkg: PricedPackage,
  offers: AddonOffer[],
): QuoteLine[] {
  const offerOf = new Map(offers.map((offer) => [offer.code, offer]));
  const seen = new Set<string>();

  return chosen.map(({ code, qty }) => {
    if (seen.has(code)) throw addonDuplicated(code);
    seen.add(code);

    const offer = offerOf.get(code);
    if (!offer || !offer.isActive || !offer.isEnabled) {
      throw addonNotAllowed(code);
    }
    if (offer.requiresTopTier && !pkg.isTopTier) throw addonNeedsTopTier(code);

    if (!Number.isInteger(qty) || qty < 1) throw addonQtyInvalid(code);

    // The most this customer may take is the tightest of the add-on's own limits.
    const limits = [
      offer.maxQty,
      offer.capByDuration ? pkg.durationHours : null,
    ].filter((limit) => limit !== null);
    const limit = limits.length > 0 ? Math.min(...limits) : null;
    if (limit !== null && qty > limit) throw addonQtyExceeded(code, limit);

    return {
      kind: 'addon',
      code,
      label: offer.label,
      qty,
      unitPrice: offer.price,
      lineTotal: offer.price * qty,
    };
  });
}
