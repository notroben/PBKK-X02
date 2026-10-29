import type { DataSource } from 'typeorm';
import { Addon } from '../../catalogue/entities/addon.entity';
import { EventService } from '../../catalogue/entities/event-service.entity';
import { ServiceAddon } from '../../catalogue/entities/service-addon.entity';
import { ServicePackage } from '../../catalogue/entities/service-package.entity';

interface SeedAddon {
  code: string;
  label: string;
  price: number;
  unit: string;
  maxQty: number | null;
  capByDuration: boolean;
}

interface SeedPackage {
  code: string;
  label: string;
  durationHours: number;
  price: number;
  isTopTier?: boolean;
}

interface SeedService {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  packages: SeedPackage[];
  /** The add-ons this service offers, and which of them need the top tier. */
  addons: { code: string; requiresTopTier?: boolean }[];
}

/**
 * A fictional catalogue (decision R14): the names, descriptions and prices are invented for this
 * project and are not those of any real business. Sort orders go up in tens so that a package
 * can later be slotted between two others.
 */
export const SEED_ADDONS: readonly SeedAddon[] = [
  {
    code: 'extra-hour',
    label: 'Tambah durasi',
    price: 350_000,
    unit: 'jam',
    maxQty: 4,
    capByDuration: true,
  },
  {
    code: 'custom-frame',
    label: 'Desain frame custom',
    price: 250_000,
    unit: 'desain',
    maxQty: 1,
    capByDuration: false,
  },
  {
    code: 'backdrop-premium',
    label: 'Backdrop premium',
    price: 400_000,
    unit: 'set',
    maxQty: 1,
    capByDuration: false,
  },
  {
    code: 'props-set',
    label: 'Set properti lucu',
    price: 150_000,
    unit: 'set',
    maxQty: 2,
    capByDuration: false,
  },
];

export const SEED_SERVICES: readonly SeedService[] = [
  {
    slug: 'photobooth-klasik',
    name: 'Photobooth Klasik',
    tagline: 'Cetak foto instan, lengkap dengan frame pilihanmu',
    description:
      'Photobooth dengan cetak foto instan untuk pernikahan, ulang tahun, atau acara kantor. Tamu berfoto, foto langsung tercetak, dan semua file digital bisa diunduh setelah acara.\n\nSudah termasuk operator, properti foto, dan desain frame standar.',
    packages: [
      {
        code: 'basic',
        label: 'Basic 2 Jam',
        durationHours: 2,
        price: 1_400_000,
      },
      { code: 'plus', label: 'Plus 3 Jam', durationHours: 3, price: 1_950_000 },
      {
        code: 'premium',
        label: 'Premium 4 Jam',
        durationHours: 4,
        price: 2_650_000,
        isTopTier: true,
      },
    ],
    addons: [
      { code: 'extra-hour' },
      { code: 'custom-frame' },
      { code: 'backdrop-premium', requiresTopTier: true },
      { code: 'props-set' },
    ],
  },
  {
    slug: 'video-booth-360',
    name: 'Video Booth 360°',
    tagline: 'Rekam momen dari semua sisi',
    description:
      'Platform berputar dengan kamera 360° yang menghasilkan video slow motion untuk dibagikan langsung ke media sosial.\n\nCocok untuk pesta dan acara besar. Tim kami membawa platform, pencahayaan, dan operator.',
    packages: [
      {
        code: 'starter',
        label: 'Starter 1 Jam',
        durationHours: 1,
        price: 1_250_000,
      },
      {
        code: 'standard',
        label: 'Standard 2 Jam',
        durationHours: 2,
        price: 2_100_000,
      },
      {
        code: 'party',
        label: 'Party 3 Jam',
        durationHours: 3,
        price: 2_900_000,
        isTopTier: true,
      },
    ],
    addons: [{ code: 'extra-hour' }, { code: 'props-set' }],
  },
  {
    slug: 'gif-booth',
    name: 'GIF Booth',
    tagline: 'Animasi GIF yang langsung bisa dibagikan',
    description:
      'Kamera yang merangkai beberapa jepretan menjadi GIF singkat. Tamu memindai kode QR untuk menyimpannya di ponsel.',
    packages: [
      { code: 'mini', label: 'Mini 2 Jam', durationHours: 2, price: 950_000 },
      { code: 'fun', label: 'Fun 3 Jam', durationHours: 3, price: 1_350_000 },
      {
        code: 'max',
        label: 'Max 4 Jam',
        durationHours: 4,
        price: 1_800_000,
        isTopTier: true,
      },
    ],
    addons: [
      { code: 'extra-hour' },
      { code: 'custom-frame' },
      { code: 'props-set' },
    ],
  },
];

export interface CatalogueSeedResult {
  services: number;
  packages: number;
  addons: number;
  rules: number;
}

/**
 * Creates the demo catalogue where it is missing. Safe to run again, and it never changes what an
 * admin has edited: an add-on or a service that already exists is left exactly as it is, and a
 * service that exists keeps its own packages and add-on rules, whatever they are now.
 */
export async function seedCatalogue(
  dataSource: DataSource,
): Promise<CatalogueSeedResult> {
  const created: CatalogueSeedResult = {
    services: 0,
    packages: 0,
    addons: 0,
    rules: 0,
  };

  // One transaction: a seed that fails halfway leaves nothing half-made.
  await dataSource.transaction(async (manager) => {
    const addonIds = new Map<string, string>();
    for (const seed of SEED_ADDONS) {
      let addon = await manager.findOneBy(Addon, { code: seed.code });
      if (!addon) {
        addon = await manager.save(manager.create(Addon, seed));
        created.addons++;
      }
      addonIds.set(seed.code, addon.id);
    }

    for (const [index, seed] of SEED_SERVICES.entries()) {
      if (await manager.existsBy(EventService, { slug: seed.slug })) continue;

      const service = await manager.save(
        manager.create(EventService, {
          slug: seed.slug,
          name: seed.name,
          tagline: seed.tagline,
          description: seed.description,
          sortOrder: (index + 1) * 10,
        }),
      );
      created.services++;

      for (const [position, pkg] of seed.packages.entries()) {
        await manager.save(
          manager.create(ServicePackage, {
            ...pkg,
            serviceId: service.id,
            sortOrder: (position + 1) * 10,
          }),
        );
        created.packages++;
      }

      for (const rule of seed.addons) {
        const addonId = addonIds.get(rule.code);
        // A typo in the data above should stop the seed, not create half a catalogue.
        if (!addonId)
          throw new Error(`Seed refers to unknown add-on ${rule.code}`);
        await manager.save(
          manager.create(ServiceAddon, {
            serviceId: service.id,
            addonId,
            isEnabled: true,
            requiresTopTier: rule.requiresTopTier ?? false,
          }),
        );
        created.rules++;
      }
    }
  });
  return created;
}
