import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { resetDatabase } from './helpers/database';
import { createTestApp } from './helpers/test-app';

/** Tests for the test harness itself: the safety net every later e2e file leans on. */
describe('Test harness (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp());
  });

  afterAll(async () => {
    await dataSource.query('DROP TABLE IF EXISTS harness_probe');
    await app.close();
  });

  it('runs against a database whose name ends in _test', async () => {
    const [{ name }] = await dataSource.query(
      'SELECT current_database() AS name',
    );

    expect(name).toMatch(/_test$/);
  });

  it('resetDatabase empties every app table, restarts ids and keeps the migrations table', async () => {
    await dataSource.query(
      'CREATE TABLE IF NOT EXISTS harness_probe (id serial PRIMARY KEY, label text NOT NULL)',
    );
    await dataSource.query(
      `INSERT INTO harness_probe (label) VALUES ('a'), ('b')`,
    );

    await resetDatabase(dataSource);

    const rows = await dataSource.query('SELECT * FROM harness_probe');
    expect(rows).toHaveLength(0);

    const [{ id }] = await dataSource.query(
      `INSERT INTO harness_probe (label) VALUES ('c') RETURNING id`,
    );
    expect(id).toBe(1); // the sequence was restarted

    const [{ present }] = await dataSource.query(
      `SELECT to_regclass('public.migrations') IS NOT NULL AS present`,
    );
    expect(present).toBe(true);
  });
});
