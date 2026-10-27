import type { INestApplication, Type } from '@nestjs/common';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/configure-app';

export interface TestApp {
  app: INestApplication<App>;
  dataSource: DataSource;
}

export interface TestAppOptions {
  /** Extra controllers registered next to the real ones, such as the probe controller. */
  controllers?: Type<unknown>[];
  /** Lets a test replace providers before the module is compiled. */
  override?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
}

/**
 * Builds the real application the way main.ts does (same module, same `configureApp`), minus
 * the network listener: Supertest talks to it directly. Set TEST_LOGS=1 to see Nest's logs.
 */
export async function createTestApp(
  options: TestAppOptions = {},
): Promise<TestApp> {
  let builder = Test.createTestingModule({
    imports: [AppModule],
    controllers: options.controllers ?? [],
  });
  if (options.override) builder = options.override(builder);

  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>({
    logger: process.env.TEST_LOGS ? ['error', 'warn'] : false,
  });
  configureApp(app);
  await app.init();

  return { app, dataSource: app.get(DataSource) };
}
