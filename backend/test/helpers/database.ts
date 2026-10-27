import type { DataSource } from 'typeorm';

/**
 * Empties every table the app created and restarts their id sequences, so each test starts from
 * a known state. TypeORM's own `migrations` table is left alone: it records which schema changes
 * were applied, not test data.
 */
export async function resetDatabase(dataSource: DataSource): Promise<void> {
  const tables: { tablename: string }[] = await dataSource.query(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'migrations'`,
  );
  if (tables.length === 0) return;

  const list = tables
    .map(({ tablename }) => `"${tablename.replaceAll('"', '""')}"`)
    .join(', ');
  await dataSource.query(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}
