import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import {
  DEMO_PASSWORD,
  SEED_ACCOUNTS,
  seedUsers,
} from '../src/database/seeds/seed-users';
import { UserRole } from '../src/users/user.entity';
import { logIn } from './helpers/auth';
import { resetDatabase } from './helpers/database';
import { createUser } from './helpers/factories';
import { createTestApp } from './helpers/test-app';

describe('Seeds (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let resetThrottle: () => void;

  beforeAll(async () => {
    ({ app, dataSource, resetThrottle } = await createTestApp());
  });

  beforeEach(async () => {
    resetThrottle();
    await resetDatabase(dataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates one admin, one operator and two customers', async () => {
    const result = await seedUsers(dataSource);

    expect(result.created).toHaveLength(4);
    expect(result.existing).toHaveLength(0);
    const counts = await dataSource.query(
      'SELECT role, count(*)::int AS n FROM users GROUP BY role ORDER BY role',
    );
    expect(counts).toEqual([
      { role: 'customer', n: 2 },
      { role: 'operator', n: 1 },
      { role: 'admin', n: 1 },
    ]);
  });

  it('gives every account the documented password, so the demo can log in as each', async () => {
    await seedUsers(dataSource);

    for (const account of SEED_ACCOUNTS) {
      const { accessToken } = await logIn(app, {
        email: account.email,
        password: DEMO_PASSWORD,
      });
      expect(accessToken).toBeTruthy();
    }
  });

  it('hashes each account separately, so identical passwords do not give identical hashes', async () => {
    await seedUsers(dataSource);

    const [{ distinct }] = await dataSource.query(
      'SELECT count(DISTINCT password_hash)::int AS distinct FROM users',
    );
    expect(distinct).toBe(SEED_ACCOUNTS.length);
  });

  it('can run again without changing anything', async () => {
    await seedUsers(dataSource);
    const before = await dataSource.query(
      'SELECT id, password_hash FROM users ORDER BY email',
    );

    const again = await seedUsers(dataSource);

    expect(again.created).toHaveLength(0);
    expect(again.existing).toHaveLength(4);
    await expect(
      dataSource.query('SELECT id, password_hash FROM users ORDER BY email'),
    ).resolves.toEqual(before);
  });

  it('never overwrites an account that exists, not even its password', async () => {
    await createUser(dataSource, {
      email: 'ADMIN@fotompel.test', // the same address, in another case
      role: UserRole.Admin,
      password: 'my-own-password-1',
    });

    const result = await seedUsers(dataSource);

    expect(result.existing).toContain('admin@fotompel.test');
    await expect(
      logIn(app, {
        email: 'admin@fotompel.test',
        password: 'my-own-password-1',
      }),
    ).resolves.toBeDefined();
  });
});
