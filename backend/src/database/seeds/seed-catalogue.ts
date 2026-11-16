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
 * The catalogue follows the public service page of the business this project is made for (design
 * R14, O22): the same services, tiers, durations, prices and add-on rules. The descriptions are
 * written fresh. Only public information is used here: no client data, bank details or `.env`.
 *
 * Left out on purpose: the page's fourth service, "Photobox", which is sold per full day (1 or 3
 * days of 12 hours), while an order here is one event date. Sort orders go up in tens so that a
 * package can later be slotted between two others.
 *
 * Add-on rules as the page states them: the extra hours are only for the top tier ("Ultimate"),
 * and extra hours, keychains and magnets are counted in hours, at most the package's own hours.
 * The projector is one physical unit.
 */
export const SEED_ADDONS: readonly SeedAddon[] = [
  {
    code: 'projector',
    label: 'Projector',
    price: 700_000,
    unit: 'unit',
    maxQty: 1,
    capByDuration: false,
  },
  {
    code: 'extra-hour',
    label: 'Tambah durasi',
    price: 500_000,
    unit: 'jam',
    maxQty: null,
    capByDuration: true,
  },
  {
    code: 'keychain',
    label: 'Keychain',
    price: 500_000,
    unit: 'jam',
    maxQty: null,
    capByDuration: true,
  },
  {
    code: 'magnet',
    label: 'Magnet',
    price: 500_000,
    unit: 'jam',
    maxQty: null,
    capByDuration: true,
  },
];

export const SEED_SERVICES: readonly SeedService[] = [
  {
    slug: 'photobooth-event',
    name: 'Photobooth Event',
    tagline: 'Foto dicetak langsung, sebanyak yang tamu mau',
    description:
      'Photobooth lengkap dengan backdrop sesuai tema dan keeper yang mendampingi tamu. Cetak paper frame tanpa batas selama durasi paket, dan semua foto juga tersedia sebagai GIF dan softfile.\n\nCocok untuk pernikahan, acara kantor, ulang tahun, dan pameran. Frame custom, lighting profesional, dan aksesoris sudah termasuk di semua paket.',
    packages: [
      {
        code: 'classic',
        label: 'Photobooth Classic',
        durationHours: 2,
        price: 2_800_000,
      },
      {
        code: 'moderate',
        label: 'Photobooth Moderate',
        durationHours: 3,
        price: 3_500_000,
      },
      {
        code: 'ultimate',
        label: 'Photobooth Ultimate',
        durationHours: 4,
        price: 4_000_000,
        isTopTier: true,
      },
    ],
    addons: [
      { code: 'projector' },
      { code: 'extra-hour', requiresTopTier: true },
      { code: 'keychain' },
      { code: 'magnet' },
    ],
  },
  {
    slug: 'videobooth-360',
    name: 'Videobooth 360',
    tagline: 'Video berputar yang siap dibagikan ke media sosial',
    description:
      'Booth berputar yang merekam tamu dari segala sisi, didampingi keeper sepanjang sesi. Hasilnya bisa slow-motion, static, atau reverse, dengan rekaman tanpa batas selama durasi paket.\n\nCocok untuk pernikahan, brand activation, dan acara yang ramai konten. Frame custom, lighting profesional, dan softfile sudah termasuk di semua paket.',
    packages: [
      {
        code: 'classic',
        label: 'Videobooth 360 Classic',
        durationHours: 2,
        price: 2_800_000,
      },
      {
        code: 'moderate',
        label: 'Videobooth 360 Moderate',
        durationHours: 3,
        price: 3_500_000,
      },
      {
        code: 'ultimate',
        label: 'Videobooth 360 Ultimate',
        durationHours: 4,
        price: 4_000_000,
        isTopTier: true,
      },
    ],
    addons: [{ code: 'extra-hour', requiresTopTier: true }],
  },
  {
    slug: 'ipadbooth-event',
    name: 'iPadbooth Event',
    tagline: 'Kamera yang menghampiri tamu, bukan sebaliknya',
    description:
      'iPad yang dibawa keeper berkeliling venue dan menghampiri tamu di setiap meja. Cetak paper frame tanpa batas, GIF, dan softfile selama durasi paket.\n\nCocok untuk gathering, resepsi, dan venue luas dengan tamu yang menyebar. Frame custom, lighting profesional, dan aksesoris sudah termasuk di semua paket.',
    packages: [
      {
        code: 'classic',
        label: 'iPadbooth Classic',
        durationHours: 2,
        price: 1_800_000,
      },
      {
        code: 'moderate',
        label: 'iPadbooth Moderate',
        durationHours: 3,
        price: 2_100_000,
      },
      {
        code: 'ultimate',
        label: 'iPadbooth Ultimate',
        durationHours: 4,
        price: 2_500_000,
        isTopTier: true,
      },
    ],
    addons: [
      { code: 'projector' },
      { code: 'extra-hour', requiresTopTier: true },
      { code: 'keychain' },
      { code: 'magnet' },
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
