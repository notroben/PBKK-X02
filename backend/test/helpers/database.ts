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
  // The order-code counter is a sequence of its own, which RESTART IDENTITY does not reach.
  await dataSource.query(`ALTER SEQUENCE order_code_seq RESTART WITH 1`);
}

/** How many rows a table holds. */
export async function countRows(
  dataSource: DataSource,
  table: string,
): Promise<number> {
  const [row] = await dataSource.query<{ n: string }[]>(
    `SELECT count(*) AS n FROM ${table}`,
  );
  return Number(row.n);
}

/** What placing an order writes to: a refused order must leave every one of them at zero. */
export async function orderTableCounts(dataSource: DataSource) {
  return {
    orders: await countRows(dataSource, 'orders'),
    items: await countRows(dataSource, 'order_items'),
    invoices: await countRows(dataSource, 'invoices'),
    outbox: await countRows(dataSource, 'email_outbox'),
  };
}
