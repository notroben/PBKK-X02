import type { DataSource } from 'typeorm';
import { AvailabilitySlot } from '../../availability/availability-slot.entity';
import { Location } from '../../locations/location.entity';

interface SeedLocation {
  slug: string;
  name: string;
  dailyCapacity: number;
}

/**
 * Three fictional service areas (decision R14). Surabaya can run two events on one day and the
 * others one, which is what lets the calendar show all three of `available`, `half` and `full`
 * once orders exist. Sort orders go up in tens so a city can later be slotted between two others.
 */
export const SEED_LOCATIONS: readonly SeedLocation[] = [
  { slug: 'surabaya', name: 'Surabaya', dailyCapacity: 2 },
  { slug: 'sidoarjo', name: 'Sidoarjo', dailyCapacity: 1 },
  { slug: 'malang', name: 'Malang', dailyCapacity: 1 },
];

/**
 * Days the demo team is closed in every city. They give the calendar some `full` days to show
 * before any order has been paid. The reason is for staff and is never sent to a visitor.
 */
export const SEED_CLOSED_DATES: readonly { date: string; note: string }[] = [
  { date: '2026-12-25', note: 'Libur Natal' },
  { date: '2027-01-01', note: 'Libur Tahun Baru' },
];

export interface LocationSeedResult {
  locations: number;
  closedDates: number;
}

/**
 * Creates the demo cities where they are missing. Safe to run again, and it never changes what an
 * admin has edited: a city that exists is left exactly as it is, and its closed days are not
 * recreated, so a day an admin opened again stays open.
 */
export async function seedLocations(
  dataSource: DataSource,
): Promise<LocationSeedResult> {
  const created: LocationSeedResult = { locations: 0, closedDates: 0 };

  // One transaction: a seed that fails halfway leaves nothing half-made.
  await dataSource.transaction(async (manager) => {
    for (const [index, seed] of SEED_LOCATIONS.entries()) {
      if (await manager.existsBy(Location, { slug: seed.slug })) continue;

      const location = await manager.save(
        manager.create(Location, { ...seed, sortOrder: (index + 1) * 10 }),
      );
      created.locations++;

      for (const closed of SEED_CLOSED_DATES) {
        await manager.save(
          manager.create(AvailabilitySlot, {
            locationId: location.id,
            date: closed.date,
            isBlocked: true,
            note: closed.note,
          }),
        );
        created.closedDates++;
      }
    }
  });
  return created;
}
