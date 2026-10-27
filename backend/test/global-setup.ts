import './env';
import { DataSource } from 'typeorm';
import { isTestDatabase } from '../src/config/env.validation';
import { buildDataSourceOptions } from '../src/database/data-source-options';

/**
 * Runs once before the e2e tests: applies every migration to the test database.
 * It runs DDL, so it checks the database name first, before it even connects.
 */
export default async function globalSetup(): Promise<void> {
  const url = process.env.DATABASE_URL ?? '';
  if (!isTestDatabase(url)) {
    throw new Error(
      'Refusing to run the e2e tests: DATABASE_URL must point at a database whose name ends in "_test".',
    );
  }

  const dataSource = new DataSource(buildDataSourceOptions(url));
  try {
    await dataSource.initialize();
  } catch (cause) {
    throw new Error(
      'Cannot reach the test database. Is it running? From the repository root: docker compose up -d db-test',
      { cause },
    );
  }
  try {
    await dataSource.runMigrations();
  } finally {
    await dataSource.destroy();
  }
}
