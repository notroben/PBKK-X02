import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from './data-source-options';

// The TypeORM CLI does not start Nest, so it has to read .env itself.
try {
  process.loadEnvFile();
} catch {
  // No .env file: rely on variables already present in the environment.
}

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error(
    'DATABASE_URL is not set. Copy backend/.env.example to backend/.env first.',
  );
}

/** Entry point for the TypeORM CLI (`pnpm migration:run`, `pnpm migration:generate`, ...). */
export default new DataSource(buildDataSourceOptions(url));
