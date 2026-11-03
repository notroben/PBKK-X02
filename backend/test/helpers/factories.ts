import type { DataSource } from 'typeorm';
import { PasswordService } from '../../src/auth/password.service';
import { AvailabilitySlot } from '../../src/availability/availability-slot.entity';
import { Addon } from '../../src/catalogue/entities/addon.entity';
import { EventService } from '../../src/catalogue/entities/event-service.entity';
import { ServiceAddon } from '../../src/catalogue/entities/service-addon.entity';
import { ServicePackage } from '../../src/catalogue/entities/service-package.entity';
import { Location } from '../../src/locations/location.entity';
import { User, UserRole, UserStatus } from '../../src/users/user.entity';

/** The password every factory-made user has unless a test picks another. */
export const TEST_PASSWORD = 'tompel-2026-ok';

const passwords = new PasswordService();

/** Hashing costs about 50 ms on purpose, so each distinct password is hashed once per test file. */
const hashes = new Map<string, Promise<string>>();

function hashOf(password: string): Promise<string> {
  let hash = hashes.get(password);
  if (!hash) {
    hash = passwords.hash(password);
    hashes.set(password, hash);
  }
  return hash;
}

let sequence = 0;

export interface UserOverrides {
  email?: string;
  password?: string;
  fullName?: string;
  whatsapp?: string | null;
  role?: UserRole;
  status?: UserStatus;
}

/**
 * Inserts a user straight into the database, skipping the API: tests about something else
 * (catalogue, orders) should not depend on registration working. A customer gets a WhatsApp
 * number, as the database requires; staff do not.
 */
export async function createUser(
  dataSource: DataSource,
  overrides: UserOverrides = {},
): Promise<{ user: User; password: string }> {
  const n = ++sequence;
  const role = overrides.role ?? UserRole.Customer;
  const password = overrides.password ?? TEST_PASSWORD;
  const users = dataSource.getRepository(User);

  const user = await users.save(
    users.create({
      email: overrides.email ?? `${role}${n}@example.com`,
      passwordHash: await hashOf(password),
      fullName: overrides.fullName ?? `Test ${role} ${n}`,
      whatsapp:
        overrides.whatsapp !== undefined
          ? overrides.whatsapp
          : role === UserRole.Customer
            ? `62812345${String(n).padStart(5, '0')}`
            : null,
      role,
      status: overrides.status ?? UserStatus.Active,
    }),
  );
  return { user, password };
}

let catalogueSequence = 0;

export interface ServiceOverrides {
  slug?: string;
  name?: string;
  tagline?: string;
  description?: string;
  sortOrder?: number;
  isActive?: boolean;
}

/** Inserts a service straight into the database, skipping the admin API. */
export async function createService(
  dataSource: DataSource,
  overrides: ServiceOverrides = {},
): Promise<EventService> {
  const n = ++catalogueSequence;
  const services = dataSource.getRepository(EventService);
  return services.save(
    services.create({
      slug: `service-${n}`,
      name: `Service ${n}`,
      ...overrides,
    }),
  );
}

export interface PackageOverrides {
  code?: string;
  label?: string;
  durationHours?: number;
  price?: number;
  isTopTier?: boolean;
  isActive?: boolean;
  sortOrder?: number;
}

export async function createPackage(
  dataSource: DataSource,
  service: Pick<EventService, 'id'>,
  overrides: PackageOverrides = {},
): Promise<ServicePackage> {
  const n = ++catalogueSequence;
  const packages = dataSource.getRepository(ServicePackage);
  return packages.save(
    packages.create({
      serviceId: service.id,
      code: `package-${n}`,
      label: `Package ${n}`,
      durationHours: 2,
      price: 1_000_000,
      ...overrides,
    }),
  );
}

export interface AddonOverrides {
  code?: string;
  label?: string;
  price?: number;
  unit?: string;
  maxQty?: number | null;
  capByDuration?: boolean;
  isActive?: boolean;
}

export async function createAddon(
  dataSource: DataSource,
  overrides: AddonOverrides = {},
): Promise<Addon> {
  const n = ++catalogueSequence;
  const addons = dataSource.getRepository(Addon);
  return addons.save(
    addons.create({
      code: `addon-${n}`,
      label: `Addon ${n}`,
      price: 100_000,
      unit: 'set',
      maxQty: null,
      ...overrides,
    }),
  );
}

/** Makes a service offer an add-on (or records that it does not, with `isEnabled: false`). */
export async function offerAddon(
  dataSource: DataSource,
  service: Pick<EventService, 'id'>,
  addon: Pick<Addon, 'id'>,
  rule: { isEnabled?: boolean; requiresTopTier?: boolean } = {},
): Promise<ServiceAddon> {
  const rules = dataSource.getRepository(ServiceAddon);
  return rules.save(
    rules.create({
      serviceId: service.id,
      addonId: addon.id,
      isEnabled: rule.isEnabled ?? true,
      requiresTopTier: rule.requiresTopTier ?? false,
    }),
  );
}

let locationSequence = 0;

export interface LocationOverrides {
  slug?: string;
  name?: string;
  dailyCapacity?: number;
  isActive?: boolean;
  sortOrder?: number;
}

/** Inserts a city straight into the database. Unless a test says otherwise it runs one event a day. */
export async function createLocation(
  dataSource: DataSource,
  overrides: LocationOverrides = {},
): Promise<Location> {
  const n = ++locationSequence;
  const locations = dataSource.getRepository(Location);
  return locations.save(
    locations.create({
      slug: `city-${n}`,
      name: `City ${n}`,
      dailyCapacity: 1,
      ...overrides,
    }),
  );
}

export interface SlotOverrides {
  isBlocked?: boolean;
  capacityOverride?: number | null;
  note?: string | null;
}

/** Records something special about one day of a city, such as that staff closed it. */
export async function createSlot(
  dataSource: DataSource,
  location: Pick<Location, 'id'>,
  date: string,
  overrides: SlotOverrides = {},
): Promise<AvailabilitySlot> {
  const slots = dataSource.getRepository(AvailabilitySlot);
  return slots.save(
    slots.create({ locationId: location.id, date, ...overrides }),
  );
}
