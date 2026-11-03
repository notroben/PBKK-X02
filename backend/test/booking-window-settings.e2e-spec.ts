// This import comes first on purpose: it sets the two settings before the application is loaded.
import './helpers/short-booking-window';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { API } from './helpers/auth';
import { resetDatabase } from './helpers/database';
import { createLocation } from './helpers/factories';
import type { FakeClock } from './helpers/fake-clock';
import { createTestApp } from './helpers/test-app';

/** 12:00 in Jakarta on Tuesday 3 November 2026. */
const NOON_3_NOV = '2026-11-03T05:00:00Z';

interface Day {
  date: string;
  state: string;
}

/**
 * The calendar with `MIN_LEAD_DAYS=0` and `MAX_HORIZON_DAYS=30` instead of the defaults of 1 and
 * 365. It has a file of its own because every test file loads the application once, and the
 * settings are read at that moment.
 */
describe('Availability with other booking-window settings (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let clock: FakeClock;

  beforeAll(async () => {
    ({ app, dataSource, clock } = await createTestApp());
  });

  beforeEach(async () => {
    clock.set(NOON_3_NOV);
    await resetDatabase(dataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  const daysOf = async (locationId: string, month: string) =>
    (
      await request(app.getHttpServer())
        .get(`${API}/locations/${locationId}/availability`)
        .query({ month })
        .expect(200)
    ).body as Day[];

  it('a lead time of zero makes today the first date', async () => {
    const city = await createLocation(dataSource);

    const days = await daysOf(city.id, '2026-11');

    expect(days[0].date).toBe('2026-11-03');
    expect(days).toHaveLength(28);
  });

  it('a horizon of 30 days ends 30 days from today, that day included', async () => {
    const city = await createLocation(dataSource);

    const days = await daysOf(city.id, '2026-12');

    expect(days.map((day) => day.date)).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
    ]);
    await expect(daysOf(city.id, '2027-01')).resolves.toEqual([]);
  });
});
