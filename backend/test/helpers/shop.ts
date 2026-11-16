import type { DataSource } from 'typeorm';
import type { Addon } from '../../src/catalogue/entities/addon.entity';
import type { EventService } from '../../src/catalogue/entities/event-service.entity';
import type { ServicePackage } from '../../src/catalogue/entities/service-package.entity';
import type { Location } from '../../src/locations/location.entity';
import {
  createAddon,
  createLocation,
  createPackage,
  createService,
  offerAddon,
} from './factories';

/** 12:00 in Jakarta on Tuesday 3 November 2026. With the default lead time the first date to book is the 4th. */
export const NOON_3_NOV = '2026-11-03T05:00:00Z';

/** A date far enough ahead that a deposit is allowed (the balance is due 3 days before). */
export const EVENT_DATE = '2026-12-12';

/**
 * Everything an order is made from, in the shape of the demo catalogue: one service with a basic
 * package (2 hours, Rp 1.400.000) and a top one (4 hours, Rp 2.800.000), three add-ons with
 * different rules, and a city that runs one event a day.
 */
export interface Shop {
  service: EventService;
  basic: ServicePackage;
  premium: ServicePackage;
  /** Rp 350.000 an hour, at most the package's hours. */
  extraHour: Addon;
  /** Rp 250.000 a set, at most three. */
  backdrop: Addon;
  /** Rp 600.000, one only, and only with the top package. */
  video: Addon;
  city: Location;
}

export async function createShop(
  dataSource: DataSource,
  { cityCapacity = 1 }: { cityCapacity?: number } = {},
): Promise<Shop> {
  const service = await createService(dataSource, {
    slug: 'photobooth-klasik',
    name: 'Photobooth Klasik',
  });
  const basic = await createPackage(dataSource, service, {
    code: 'basic',
    label: 'Basic 2 Jam',
    durationHours: 2,
    price: 1_400_000,
  });
  const premium = await createPackage(dataSource, service, {
    code: 'premium',
    label: 'Premium 4 Jam',
    durationHours: 4,
    price: 2_800_000,
    isTopTier: true,
  });
  const extraHour = await createAddon(dataSource, {
    code: 'extra-hour',
    label: 'Tambah durasi',
    price: 350_000,
    unit: 'jam',
    capByDuration: true,
  });
  const backdrop = await createAddon(dataSource, {
    code: 'backdrop',
    label: 'Backdrop custom',
    price: 250_000,
    unit: 'set',
    maxQty: 3,
  });
  const video = await createAddon(dataSource, {
    code: 'video',
    label: 'Video highlight',
    price: 600_000,
    unit: 'set',
    maxQty: 1,
  });
  await offerAddon(dataSource, service, extraHour);
  await offerAddon(dataSource, service, backdrop);
  await offerAddon(dataSource, service, video, { requiresTopTier: true });

  const city = await createLocation(dataSource, {
    slug: 'surabaya',
    name: 'Surabaya',
    dailyCapacity: cityCapacity,
  });
  return { service, basic, premium, extraHour, backdrop, video, city };
}

/** A body for `POST /orders` that is valid for `shop`. A test changes only what it is about. */
export function orderBody(
  shop: Shop,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    serviceSlug: shop.service.slug,
    packageCode: shop.basic.code,
    addons: [],
    locationId: shop.city.id,
    eventDate: EVENT_DATE,
    paymentChoice: 'full',
    eventStartTime: '19:00',
    eventAddress: 'Gedung Serbaguna, Jl. Contoh No. 5, Surabaya',
    customerName: 'Budi Santoso',
    customerWhatsapp: '081234567890',
    ...overrides,
  };
}

/** A body for `POST /orders/quote`: the selection and the date, without the contact details. */
export function quoteBody(
  shop: Shop,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    serviceSlug: shop.service.slug,
    packageCode: shop.basic.code,
    addons: [],
    locationId: shop.city.id,
    eventDate: EVENT_DATE,
    paymentChoice: 'full',
    ...overrides,
  };
}
