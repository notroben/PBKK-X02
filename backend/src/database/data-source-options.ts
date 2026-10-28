import { join } from 'node:path';
import type { DataSourceOptions } from 'typeorm';
import { SnakeNamingStrategy } from './snake-naming.strategy';

/** Globs want forward slashes, and Windows paths use backslashes. */
function toGlob(...segments: string[]): string {
  return join(...segments).replaceAll('\\', '/');
}

/**
 * The one place that says how we connect to PostgreSQL. The app, the migration CLI and the
 * test setup all call it, so they can never disagree about where entities and migrations live.
 * `synchronize` stays off: the schema only ever changes through migrations.
 */
export function buildDataSourceOptions(url: string): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    entities: [toGlob(__dirname, '..', '**', '*.entity.{ts,js}')],
    migrations: [toGlob(__dirname, 'migrations', '*.{ts,js}')],
    migrationsTableName: 'migrations',
    namingStrategy: new SnakeNamingStrategy(),
    synchronize: false,
    // Generated UUID keys default to PostgreSQL's built-in gen_random_uuid() (PostgreSQL 13+).
    // Without these two lines TypeORM would silently install the uuid-ossp extension instead.
    uuidExtension: 'pgcrypto',
    installExtensions: false,
  };
}
