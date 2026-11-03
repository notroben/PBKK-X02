import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from '../data-source-options';
import { seedCatalogue } from './seed-catalogue';
import { seedLocations } from './seed-locations';
import { DEMO_PASSWORD, seedUsers } from './seed-users';

/** `pnpm seed`: puts demo data into the development database. Later phases add their own seeds here. */
async function main(): Promise<void> {
  // Like the TypeORM CLI, this does not start Nest, so it reads .env itself.
  try {
    process.loadEnvFile();
  } catch {
    // No .env file: rely on variables already present in the environment.
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'Refusing to create demo accounts with NODE_ENV=production.',
    );
  }
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      'DATABASE_URL is not set. Copy backend/.env.example to backend/.env first.',
    );
  }

  const dataSource = new DataSource(buildDataSourceOptions(url));
  await dataSource.initialize();
  try {
    const users = await seedUsers(dataSource);
    console.log(
      `Users: ${users.created.length} created, ${users.existing.length} already there.`,
    );
    if (users.created.length > 0) {
      console.log(`Demo password for the new accounts: ${DEMO_PASSWORD}`);
    }

    const catalogue = await seedCatalogue(dataSource);
    console.log(
      `Catalogue: ${catalogue.services} services, ${catalogue.packages} packages, ` +
        `${catalogue.addons} add-ons and ${catalogue.rules} add-on rules created.`,
    );

    const locations = await seedLocations(dataSource);
    console.log(
      `Cities: ${locations.locations} created, with ${locations.closedDates} closed dates.`,
    );
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
