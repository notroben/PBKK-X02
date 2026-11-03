import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { DateHolds } from '../src/availability/date-holds';
import { accessTokenFor, API, bearer } from './helpers/auth';
import { resetDatabase } from './helpers/database';
import { createLocation, createSlot, createUser } from './helpers/factories';
import type { FakeClock } from './helpers/fake-clock';
import { FakeDateHolds } from './helpers/fake-date-holds';
import { createTestApp } from './helpers/test-app';

/** 12:00 in Jakarta on Tuesday 3 November 2026. With the default lead time, the first date to book is the 4th. */
const NOON_3_NOV = '2026-11-03T05:00:00Z';

interface Day {
  date: string;
  state: string;
}

describe('Availability (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let clock: FakeClock;
  let resetThrottle: () => void;
  // Orders do not exist yet, so the tests say which days they hold.
  const holds = new FakeDateHolds();

  const calendar = (locationId: string, month?: string) => {
    const call = request(app.getHttpServer()).get(
      `${API}/locations/${locationId}/availability`,
    );
    return month === undefined ? call : call.query({ month });
  };

  async function daysOf(locationId: string, month: string): Promise<Day[]> {
    const response = await calendar(locationId, month).expect(200);
    return response.body as Day[];
  }

  const stateOn = (days: Day[], date: string) =>
    days.find((day) => day.date === date)?.state;

  beforeAll(async () => {
    ({ app, dataSource, clock, resetThrottle } = await createTestApp({
      override: (builder) =>
        builder.overrideProvider(DateHolds).useValue(holds),
    }));
  });

  beforeEach(async () => {
    resetThrottle();
    holds.reset();
    clock.set(NOON_3_NOV);
    await resetDatabase(dataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('who may look', () => {
    it('anyone, without an account', async () => {
      const city = await createLocation(dataSource);

      await calendar(city.id, '2026-12').expect(200);
    });

    it('and a signed-in customer sees exactly the same', async () => {
      const city = await createLocation(dataSource, { dailyCapacity: 2 });
      await createSlot(dataSource, city, '2026-12-25', { isBlocked: true });
      const { user } = await createUser(dataSource);

      const anonymous = await calendar(city.id, '2026-12').expect(200);
      const signedIn = await calendar(city.id, '2026-12')
        .set('Authorization', bearer(accessTokenFor(app, user)))
        .expect(200);

      expect(signedIn.body).toEqual(anonymous.body);
    });
  });

  describe('which dates are listed', () => {
    it('every date of a month that is wholly ahead, in order', async () => {
      const city = await createLocation(dataSource);

      const days = await daysOf(city.id, '2026-12');

      expect(days).toHaveLength(31);
      expect(days[0]).toEqual({ date: '2026-12-01', state: 'available' });
      expect(days.at(-1)).toEqual({ date: '2026-12-31', state: 'available' });
      expect(days.map((day) => day.date)).toEqual(
        [...days.map((day) => day.date)].sort(),
      );
    });

    it('not today, and not the dates before the lead time is over', async () => {
      const city = await createLocation(dataSource);

      const days = await daysOf(city.id, '2026-11');

      // Today is the 3rd and the lead time is one day, so the 4th is the first date to book.
      expect(days[0].date).toBe('2026-11-04');
      expect(days).toHaveLength(27);
      expect(stateOn(days, '2026-11-03')).toBeUndefined();
      expect(stateOn(days, '2026-11-01')).toBeUndefined();
    });

    it.each(['2026-10', '2026-01', '2025-11'])(
      'a month that has passed is an empty list: %s',
      async (month) => {
        const city = await createLocation(dataSource);

        await expect(daysOf(city.id, month)).resolves.toEqual([]);
      },
    );

    it('stops at the horizon, and that last date is included', async () => {
      const city = await createLocation(dataSource);

      // 365 days after 3 November 2026 is 3 November 2027.
      const days = await daysOf(city.id, '2027-11');

      expect(days.map((day) => day.date)).toEqual([
        '2027-11-01',
        '2027-11-02',
        '2027-11-03',
      ]);
    });

    it.each(['2027-12', '2030-06', '2099-12'])(
      'a month beyond the horizon is an empty list: %s',
      async (month) => {
        const city = await createLocation(dataSource);

        await expect(daysOf(city.id, month)).resolves.toEqual([]);
      },
    );

    it('carries on across the end of the year', async () => {
      const city = await createLocation(dataSource);

      const days = await daysOf(city.id, '2027-01');

      expect(days).toHaveLength(31);
      expect(days[0].date).toBe('2027-01-01');
    });

    it.each([
      ['2028-02', '2028-01-10T05:00:00Z', 29, '2028-02-29'],
      ['2027-02', '2027-01-10T05:00:00Z', 28, '2027-02-28'],
    ])(
      'February %s has the right number of days',
      async (month, now, count, last) => {
        clock.set(now);
        const city = await createLocation(dataSource);

        const days = await daysOf(city.id, month);

        expect(days).toHaveLength(count);
        expect(days.at(-1)?.date).toBe(last);
      },
    );

    it.each([
      ['23:59:59 in Jakarta on the 3rd', '2026-11-03T16:59:59Z', '2026-11-04'],
      [
        'midnight in Jakarta, the start of the 4th',
        '2026-11-03T17:00:00Z',
        '2026-11-05',
      ],
      ['00:01 in Jakarta on the 4th', '2026-11-03T17:01:00Z', '2026-11-05'],
      ['noon in Jakarta on the 4th', '2026-11-04T05:00:00Z', '2026-11-05'],
      ['23:59 in Jakarta on the 4th', '2026-11-04T16:59:00Z', '2026-11-05'],
      ['00:01 in Jakarta on the 5th', '2026-11-04T17:01:00Z', '2026-11-06'],
    ])(
      'the day changes at midnight in Jakarta, not in UTC: at %s the first date is %s',
      async (_moment, now, firstDate) => {
        clock.set(now);
        const city = await createLocation(dataSource);

        const days = await daysOf(city.id, '2026-11');

        expect(days[0].date).toBe(firstDate);
      },
    );

    it('moves the end of the horizon with the day, too', async () => {
      const city = await createLocation(dataSource);

      clock.set('2026-11-03T16:59:59Z'); // still the 3rd in Jakarta
      const before = await daysOf(city.id, '2027-11');
      clock.set('2026-11-03T17:00:00Z'); // the 4th
      const after = await daysOf(city.id, '2027-11');

      expect(before.at(-1)?.date).toBe('2027-11-03');
      expect(after.at(-1)?.date).toBe('2027-11-04');
    });
  });

  describe('the state of a date', () => {
    it.each([
      // [capacity, held, expected]
      [1, 0, 'available'],
      [1, 1, 'full'],
      [2, 0, 'available'],
      [2, 1, 'half'],
      [2, 2, 'full'],
      [2, 3, 'full'], // the capacity was lowered after the day was taken
      [3, 1, 'half'],
      [3, 2, 'half'],
      [3, 3, 'full'],
    ])(
      'a city that runs %i a day, with %i held, is %s',
      async (dailyCapacity, held, expected) => {
        const city = await createLocation(dataSource, { dailyCapacity });
        holds.hold(city.id, '2026-12-10', held);

        const days = await daysOf(city.id, '2026-12');

        expect(stateOn(days, '2026-12-10')).toBe(expected);
        // Every other day of that month is untouched.
        expect(stateOn(days, '2026-12-09')).toBe('available');
        expect(stateOn(days, '2026-12-11')).toBe('available');
      },
    );

    it('a day with no stored row is open at the usual capacity', async () => {
      const city = await createLocation(dataSource, { dailyCapacity: 2 });
      await expect(
        dataSource.query('SELECT 1 FROM availability_slots'),
      ).resolves.toEqual([]);

      const days = await daysOf(city.id, '2026-12');

      expect(days.every((day) => day.state === 'available')).toBe(true);
    });

    it('a day staff closed is full, though nothing is held', async () => {
      const city = await createLocation(dataSource, { dailyCapacity: 2 });
      await createSlot(dataSource, city, '2026-12-25', { isBlocked: true });

      const days = await daysOf(city.id, '2026-12');

      expect(stateOn(days, '2026-12-25')).toBe('full');
      expect(stateOn(days, '2026-12-24')).toBe('available');
      expect(stateOn(days, '2026-12-26')).toBe('available');
    });

    it('a closed day stays full when something is held on it as well', async () => {
      const city = await createLocation(dataSource, { dailyCapacity: 3 });
      await createSlot(dataSource, city, '2026-12-25', { isBlocked: true });
      holds.hold(city.id, '2026-12-25', 1);

      const days = await daysOf(city.id, '2026-12');

      expect(stateOn(days, '2026-12-25')).toBe('full');
    });

    it('a stored row that closes nothing changes nothing', async () => {
      const city = await createLocation(dataSource, { dailyCapacity: 2 });
      await createSlot(dataSource, city, '2026-12-25', { note: 'just a note' });

      const days = await daysOf(city.id, '2026-12');

      expect(stateOn(days, '2026-12-25')).toBe('available');
    });

    it("a day with its own capacity uses it instead of the city's", async () => {
      const city = await createLocation(dataSource, { dailyCapacity: 1 });
      await createSlot(dataSource, city, '2026-12-10', { capacityOverride: 3 });
      await createSlot(dataSource, city, '2026-12-11', { capacityOverride: 3 });
      holds.hold(city.id, '2026-12-10', 1); // one of three: half, though the city usually runs one
      holds.hold(city.id, '2026-12-11', 3); // three of three

      const days = await daysOf(city.id, '2026-12');

      expect(stateOn(days, '2026-12-10')).toBe('half');
      expect(stateOn(days, '2026-12-11')).toBe('full');
    });

    it('a day can be given less room than the city usually has', async () => {
      const city = await createLocation(dataSource, { dailyCapacity: 3 });
      await createSlot(dataSource, city, '2026-12-10', { capacityOverride: 1 });
      holds.hold(city.id, '2026-12-10', 1);
      holds.hold(city.id, '2026-12-11', 1); // the same hold on an ordinary day

      const days = await daysOf(city.id, '2026-12');

      expect(stateOn(days, '2026-12-10')).toBe('full');
      expect(stateOn(days, '2026-12-11')).toBe('half');
    });

    it('the first and the last day of a month are worked out like any other', async () => {
      const city = await createLocation(dataSource, { dailyCapacity: 2 });
      await createSlot(dataSource, city, '2026-12-01', { isBlocked: true });
      await createSlot(dataSource, city, '2026-12-31', { isBlocked: true });
      holds.hold(city.id, '2026-12-02', 1);
      holds.hold(city.id, '2026-12-30', 2);

      const days = await daysOf(city.id, '2026-12');

      expect(stateOn(days, '2026-12-01')).toBe('full');
      expect(stateOn(days, '2026-12-02')).toBe('half');
      expect(stateOn(days, '2026-12-30')).toBe('full');
      expect(stateOn(days, '2026-12-31')).toBe('full');
    });

    it('the first bookable day of the current month and its last day, too', async () => {
      const city = await createLocation(dataSource, { dailyCapacity: 1 });
      await createSlot(dataSource, city, '2026-11-04', { isBlocked: true });
      await createSlot(dataSource, city, '2026-11-30', { isBlocked: true });
      // A closed day that can no longer be booked is not listed at all.
      await createSlot(dataSource, city, '2026-11-03', { isBlocked: true });

      const days = await daysOf(city.id, '2026-11');

      expect(days[0]).toEqual({ date: '2026-11-04', state: 'full' });
      expect(days.at(-1)).toEqual({ date: '2026-11-30', state: 'full' });
      expect(stateOn(days, '2026-11-03')).toBeUndefined();
    });

    it('a day in the next month is not mixed up with this one', async () => {
      const city = await createLocation(dataSource);
      await createSlot(dataSource, city, '2027-01-01', { isBlocked: true });

      const december = await daysOf(city.id, '2026-12');
      const january = await daysOf(city.id, '2027-01');

      expect(december.every((day) => day.state === 'available')).toBe(true);
      expect(stateOn(january, '2027-01-01')).toBe('full');
    });

    it("another city's closed days and orders do not leak into this one", async () => {
      const here = await createLocation(dataSource, { dailyCapacity: 2 });
      const there = await createLocation(dataSource, { dailyCapacity: 2 });
      await createSlot(dataSource, there, '2026-12-05', { isBlocked: true });
      await createSlot(dataSource, there, '2026-12-07', {
        capacityOverride: 1,
      });
      holds.hold(there.id, '2026-12-06', 2);
      holds.hold(there.id, '2026-12-08', 1);

      const days = await daysOf(here.id, '2026-12');

      expect(days.every((day) => day.state === 'available')).toBe(true);
      const theirs = await daysOf(there.id, '2026-12');
      expect(stateOn(theirs, '2026-12-05')).toBe('full');
      expect(stateOn(theirs, '2026-12-06')).toBe('full');
      expect(stateOn(theirs, '2026-12-08')).toBe('half');
    });

    it('the same date in two cities is two different days', async () => {
      const surabaya = await createLocation(dataSource, { dailyCapacity: 2 });
      const malang = await createLocation(dataSource, { dailyCapacity: 1 });
      holds.hold(surabaya.id, '2026-12-10', 1);
      holds.hold(malang.id, '2026-12-10', 1);

      expect(stateOn(await daysOf(surabaya.id, '2026-12'), '2026-12-10')).toBe(
        'half',
      );
      expect(stateOn(await daysOf(malang.id, '2026-12'), '2026-12-10')).toBe(
        'full',
      );
    });

    it('only asks about the dates it is about to show', async () => {
      const city = await createLocation(dataSource);

      await daysOf(city.id, '2026-12');
      await daysOf(city.id, '2026-11'); // starts on the 4th
      await daysOf(city.id, '2027-11'); // ends on the 3rd

      expect(holds.asked).toEqual([
        { locationId: city.id, from: '2026-12-01', until: '2026-12-31' },
        { locationId: city.id, from: '2026-11-04', until: '2026-11-30' },
        { locationId: city.id, from: '2027-11-01', until: '2027-11-03' },
      ]);
    });

    it('does not ask at all when no date of the month can be booked', async () => {
      const city = await createLocation(dataSource);

      await daysOf(city.id, '2026-10');
      await daysOf(city.id, '2027-12');

      expect(holds.asked).toEqual([]);
    });
  });

  describe('what a visitor is not told', () => {
    it('a day carries a date and a state, and nothing else', async () => {
      const city = await createLocation(dataSource, { dailyCapacity: 2 });
      await createSlot(dataSource, city, '2026-12-25', {
        isBlocked: true,
        note: 'Libur Natal',
        capacityOverride: 5,
      });
      holds.hold(city.id, '2026-12-10', 1);
      holds.hold(city.id, '2026-12-11', 2);

      const days = await daysOf(city.id, '2026-12');

      // All three states are present, so this checks them all.
      expect(new Set(days.map((day) => day.state))).toEqual(
        new Set(['available', 'half', 'full']),
      );
      for (const day of days) {
        expect(Object.keys(day).sort()).toEqual(['date', 'state']);
      }
    });

    it('the answer says nothing of counts, capacity or why a day is closed', async () => {
      const city = await createLocation(dataSource, { dailyCapacity: 7 });
      await createSlot(dataSource, city, '2026-12-25', {
        isBlocked: true,
        note: 'Rahasia internal',
        capacityOverride: 9,
      });
      holds.hold(city.id, '2026-12-10', 3);

      const response = await calendar(city.id, '2026-12').expect(200);

      const text = JSON.stringify(response.body);
      expect(text).not.toMatch(
        /capacity|held|count|note|block|override|order/i,
      );
      expect(text).not.toContain('Rahasia');
      // Take the dates out and no digit is left: not 7, not 9, not 3, not any count at all.
      expect(text.replace(/\d{4}-\d{2}-\d{2}/g, '')).not.toMatch(/\d/);
    });

    it('a closed day and a day with no room left cannot be told apart', async () => {
      const city = await createLocation(dataSource, { dailyCapacity: 2 });
      await createSlot(dataSource, city, '2026-12-05', { isBlocked: true });
      holds.hold(city.id, '2026-12-06', 2);

      const days = await daysOf(city.id, '2026-12');
      const closed = days.find((day) => day.date === '2026-12-05');
      const full = days.find((day) => day.date === '2026-12-06');

      expect({ ...closed, date: '' }).toEqual({ ...full, date: '' });
    });

    it('two orders and three orders on a city that runs five look the same', async () => {
      const city = await createLocation(dataSource, { dailyCapacity: 5 });
      holds.hold(city.id, '2026-12-10', 2);
      holds.hold(city.id, '2026-12-11', 3);

      const days = await daysOf(city.id, '2026-12');

      expect(days.find((day) => day.date === '2026-12-10')).toEqual({
        date: '2026-12-10',
        state: 'half',
      });
      expect(days.find((day) => day.date === '2026-12-11')).toEqual({
        date: '2026-12-11',
        state: 'half',
      });
    });
  });

  describe('a city that cannot be shown', () => {
    const MISSING = '00000000-0000-4000-8000-000000000000';

    it('an unknown city is 404', async () => {
      const response = await calendar(MISSING, '2026-12').expect(404);

      expect(response.body).toMatchObject({ code: 'LOCATION_NOT_FOUND' });
    });

    it('so is a city that is switched off, and the answer is the same', async () => {
      const off = await createLocation(dataSource, { isActive: false });
      await createSlot(dataSource, off, '2026-12-25', { isBlocked: true });

      const switchedOff = await calendar(off.id, '2026-12').expect(404);
      const missing = await calendar(MISSING, '2026-12').expect(404);

      expect(switchedOff.body).toMatchObject({
        statusCode: 404,
        code: 'LOCATION_NOT_FOUND',
        message: (missing.body as { message: string }).message,
      });
    });

    it('comes back when it is switched on again', async () => {
      const city = await createLocation(dataSource, { isActive: false });
      await calendar(city.id, '2026-12').expect(404);

      await dataSource.query(
        'UPDATE locations SET is_active = true WHERE id = $1',
        [city.id],
      );

      await calendar(city.id, '2026-12').expect(200);
    });

    it.each(['not-a-uuid', '123', '00000000-0000-4000-8000-00000000000'])(
      'an id that is not a UUID is 400: %s',
      async (id) => {
        await calendar(id, '2026-12').expect(400);
      },
    );
  });

  describe('a month that is not a month', () => {
    const BAD_MONTHS = [
      '2026-13',
      '2026-00',
      '2026-1',
      '202611',
      '2026-11-04',
      '1999-12',
      '2100-01',
      'november',
      ' 2026-11',
      "2026-12' OR '1'='1",
      '2026-12; DROP TABLE locations',
      '',
    ];

    it.each(BAD_MONTHS)('%p is 400 INVALID_MONTH', async (month) => {
      const city = await createLocation(dataSource);

      const response = await calendar(city.id, month).expect(400);

      expect(response.body).toMatchObject({
        code: 'VALIDATION_FAILED',
        details: [
          expect.objectContaining({ field: 'month', code: 'INVALID_MONTH' }),
        ],
      });
    });

    it('a missing month is 400 too', async () => {
      const city = await createLocation(dataSource);

      const response = await calendar(city.id).expect(400);

      expect(response.body).toMatchObject({
        details: [
          expect.objectContaining({ field: 'month', code: 'INVALID_MONTH' }),
        ],
      });
    });

    it('so is a month given twice', async () => {
      const city = await createLocation(dataSource);

      await request(app.getHttpServer())
        .get(
          `${API}/locations/${city.id}/availability?month=2026-12&month=2027-01`,
        )
        .expect(400);
    });

    it('and a parameter nobody asked for', async () => {
      const city = await createLocation(dataSource);

      const response = await request(app.getHttpServer())
        .get(`${API}/locations/${city.id}/availability`)
        .query({ month: '2026-12', capacity: '5' })
        .expect(400);

      expect(response.body).toMatchObject({
        details: [
          expect.objectContaining({ field: 'capacity', code: 'UNKNOWN_FIELD' }),
        ],
      });
    });

    it('text that looks like SQL is only ever text: the cities are still there afterwards', async () => {
      const city = await createLocation(dataSource);

      await calendar(city.id, '2026-12; DROP TABLE locations').expect(400);

      await expect(
        dataSource.query('SELECT count(*)::int AS n FROM locations'),
      ).resolves.toEqual([{ n: 1 }]);
    });
  });
});
