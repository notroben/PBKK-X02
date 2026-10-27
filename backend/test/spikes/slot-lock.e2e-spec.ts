/**
 * THROW-AWAY SPIKE (Phase 0). Delete this file once Phase 5's real concurrency test exists.
 *
 * Question: does the date-locking recipe in TECHNICAL_DESIGN.md §5.4 stop two concurrent requests
 * from taking the last slot of a day, when built with TypeORM on PostgreSQL?
 *
 *   1. lock the order row                  (the same order cannot be settled twice at once)
 *   2. make sure the slot row exists, then lock it   (the mutex for one city on one day)
 *   3. count the orders holding that day, inside the lock
 *   4. refuse if the count has reached the capacity, otherwise take the slot
 *
 * It uses its own `spike` schema, so it touches no real table, and it also answers four things
 * the design had only assumed: that TypeORM's `pessimistic_write` is enough, that the race is
 * real without it (the control test), that a never-used day is safe, and that the transaction
 * isolation level has to stay at PostgreSQL's default.
 */
import {
  Column,
  DataSource,
  Entity,
  PrimaryColumn,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity({ schema: 'spike', name: 'locations' })
class SpikeLocation {
  @PrimaryColumn()
  id: number;

  @Column({ name: 'daily_capacity' })
  dailyCapacity: number;
}

@Entity({ schema: 'spike', name: 'slots' })
class SpikeSlot {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'location_id' })
  locationId: number;

  @Column({ type: 'date' })
  date: string;

  @Column({ name: 'is_blocked', default: false })
  isBlocked: boolean;

  @Column({ name: 'capacity_override', type: 'int', nullable: true })
  capacityOverride: number | null;
}

@Entity({ schema: 'spike', name: 'orders' })
class SpikeOrder {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'location_id' })
  locationId: number;

  @Column({ name: 'event_date', type: 'date' })
  eventDate: string;

  @Column({ name: 'holds_date', default: false })
  holdsDate: boolean;
}

type Outcome = 'CLAIMED' | 'DATE_TAKEN' | 'DATE_CLOSED' | 'ALREADY_HOLDING';

interface ClaimOptions {
  /** false removes step 2's lock: the control experiment. */
  useSlotLock: boolean;
  isolation?: 'READ COMMITTED' | 'REPEATABLE READ';
}

const DAY = '2026-12-12';
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('Spike: claiming a date under concurrency', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = new DataSource({
      type: 'postgres',
      url: process.env.DATABASE_URL,
      entities: [SpikeLocation, SpikeSlot, SpikeOrder],
    });
    await dataSource.initialize();

    await dataSource.query('DROP SCHEMA IF EXISTS spike CASCADE');
    await dataSource.query('CREATE SCHEMA spike');
    await dataSource.query(
      `CREATE TABLE spike.locations (
         id int PRIMARY KEY,
         daily_capacity int NOT NULL CHECK (daily_capacity > 0))`,
    );
    await dataSource.query(
      `CREATE TABLE spike.slots (
         id serial PRIMARY KEY,
         location_id int NOT NULL REFERENCES spike.locations (id),
         date date NOT NULL,
         is_blocked boolean NOT NULL DEFAULT false,
         capacity_override int,
         UNIQUE (location_id, date))`,
    );
    await dataSource.query(
      `CREATE TABLE spike.orders (
         id serial PRIMARY KEY,
         location_id int NOT NULL REFERENCES spike.locations (id),
         event_date date NOT NULL,
         holds_date boolean NOT NULL DEFAULT false)`,
    );
  });

  afterAll(async () => {
    await dataSource.query('DROP SCHEMA IF EXISTS spike CASCADE');
    await dataSource.destroy();
  });

  /** One location with the given capacity, `orders` orders for the same day, and optionally an existing (or blocked) slot row. */
  async function seed(options: {
    capacity: number;
    orders: number;
    slotExists: boolean;
    blocked?: boolean;
  }): Promise<number[]> {
    await dataSource.query(
      'TRUNCATE spike.orders, spike.slots, spike.locations RESTART IDENTITY CASCADE',
    );
    await dataSource.query(
      'INSERT INTO spike.locations (id, daily_capacity) VALUES (1, $1)',
      [options.capacity],
    );
    if (options.slotExists || options.blocked) {
      await dataSource.query(
        'INSERT INTO spike.slots (location_id, date, is_blocked) VALUES (1, $1, $2)',
        [DAY, options.blocked ?? false],
      );
    }
    const ids: number[] = [];
    for (let index = 0; index < options.orders; index++) {
      const [{ id }] = await dataSource.query(
        'INSERT INTO spike.orders (location_id, event_date) VALUES (1, $1) RETURNING id',
        [DAY],
      );
      ids.push(id);
    }
    return ids;
  }

  async function heldCount(): Promise<number> {
    const [{ held }] = await dataSource.query(
      'SELECT count(*)::int AS held FROM spike.orders WHERE holds_date',
    );
    return held;
  }

  /** The recipe from §5.4, steps 1 to 4, inside one transaction. */
  function claimDate(
    orderId: number,
    { useSlotLock, isolation = 'READ COMMITTED' }: ClaimOptions,
  ): Promise<Outcome> {
    return dataSource.transaction(isolation, async (manager) => {
      // 1. Lock the order row.
      const order = await manager.findOneOrFail(SpikeOrder, {
        where: { id: orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (order.holdsDate) return 'ALREADY_HOLDING';

      // 2. Make sure the slot row exists, then lock it. `orIgnore` is INSERT ... ON CONFLICT DO NOTHING.
      await manager
        .createQueryBuilder()
        .insert()
        .into(SpikeSlot)
        .values({ locationId: order.locationId, date: order.eventDate })
        .orIgnore()
        .execute();
      const slot = await manager.findOneOrFail(SpikeSlot, {
        where: { locationId: order.locationId, date: order.eventDate },
        ...(useSlotLock && { lock: { mode: 'pessimistic_write' as const } }),
      });
      if (slot.isBlocked) return 'DATE_CLOSED';

      // 3. Count the holders, inside the lock.
      const location = await manager.findOneByOrFail(SpikeLocation, {
        id: order.locationId,
      });
      const capacity = slot.capacityOverride ?? location.dailyCapacity;
      const held = await manager.count(SpikeOrder, {
        where: {
          locationId: order.locationId,
          eventDate: order.eventDate,
          holdsDate: true,
        },
      });

      // Make the transaction slow on purpose, so two of them reliably overlap.
      await delay(150);

      // 4. Refuse, or take the slot.
      if (held >= capacity) return 'DATE_TAKEN';
      await manager.update(SpikeOrder, { id: orderId }, { holdsDate: true });
      return 'CLAIMED';
    });
  }

  it('CONTROL: without the slot lock, two claims on a one-slot day BOTH succeed (the race is real)', async () => {
    const [first, second] = await seed({
      capacity: 1,
      orders: 2,
      slotExists: true,
    });

    const outcomes = await Promise.all([
      claimDate(first, { useSlotLock: false }),
      claimDate(second, { useSlotLock: false }),
    ]);

    expect(outcomes).toEqual(['CLAIMED', 'CLAIMED']);
    expect(await heldCount()).toBe(2); // oversold: the capacity was 1
  });

  it('with the slot lock, two claims on a one-slot day: exactly one wins', async () => {
    const [first, second] = await seed({
      capacity: 1,
      orders: 2,
      slotExists: true,
    });

    const outcomes = await Promise.all([
      claimDate(first, { useSlotLock: true }),
      claimDate(second, { useSlotLock: true }),
    ]);

    expect([...outcomes].sort()).toEqual(['CLAIMED', 'DATE_TAKEN']);
    expect(await heldCount()).toBe(1);
  });

  it('holds on a day nobody has touched yet: the first claims race to create the slot row', async () => {
    const [first, second] = await seed({
      capacity: 1,
      orders: 2,
      slotExists: false,
    });

    const outcomes = await Promise.all([
      claimDate(first, { useSlotLock: true }),
      claimDate(second, { useSlotLock: true }),
    ]);

    expect([...outcomes].sort()).toEqual(['CLAIMED', 'DATE_TAKEN']);
    expect(await heldCount()).toBe(1);
  });

  it('counts correctly beyond one: capacity 2, three claimants, exactly two win', async () => {
    const ids = await seed({ capacity: 2, orders: 3, slotExists: true });

    const outcomes = await Promise.all(
      ids.map((id) => claimDate(id, { useSlotLock: true })),
    );

    expect(outcomes.filter((o) => o === 'CLAIMED')).toHaveLength(2);
    expect(outcomes.filter((o) => o === 'DATE_TAKEN')).toHaveLength(1);
    expect(await heldCount()).toBe(2);
  });

  it('refuses every claim on a blocked day', async () => {
    const ids = await seed({
      capacity: 2,
      orders: 2,
      slotExists: true,
      blocked: true,
    });

    const outcomes = await Promise.all(
      ids.map((id) => claimDate(id, { useSlotLock: true })),
    );

    expect(outcomes).toEqual(['DATE_CLOSED', 'DATE_CLOSED']);
    expect(await heldCount()).toBe(0);
  });

  it('settling the same order twice at once counts it once (the order lock)', async () => {
    const [only] = await seed({ capacity: 2, orders: 1, slotExists: true });

    const outcomes = await Promise.all([
      claimDate(only, { useSlotLock: true }),
      claimDate(only, { useSlotLock: true }),
    ]);

    expect([...outcomes].sort()).toEqual(['ALREADY_HOLDING', 'CLAIMED']);
    expect(await heldCount()).toBe(1);
  });

  it('HAZARD: under REPEATABLE READ the lock no longer protects the count, so the isolation level must stay READ COMMITTED', async () => {
    const [first, second] = await seed({
      capacity: 1,
      orders: 2,
      slotExists: true,
    });

    const outcomes = await Promise.all([
      claimDate(first, { useSlotLock: true, isolation: 'REPEATABLE READ' }),
      claimDate(second, { useSlotLock: true, isolation: 'REPEATABLE READ' }),
    ]);

    // Both took the lock in turn, but the second counted with a snapshot from before the first committed.
    expect(outcomes).toEqual(['CLAIMED', 'CLAIMED']);
    expect(await heldCount()).toBe(2);
  });
});
