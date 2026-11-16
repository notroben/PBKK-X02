import type { INestApplication, Type } from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { Clock } from '../../src/common/clock/clock';
import { configureApp } from '../../src/configure-app';
import { MailTransport } from '../../src/mail/mail-transport';
import { FakeClock } from './fake-clock';
import { FakeMailTransport } from './fake-mail-transport';
import { ResettableThrottlerStorage } from './throttler-storage';

export interface TestApp {
  app: INestApplication<App>;
  dataSource: DataSource;
  /** Time as the application sees it: frozen when the app started, moved with `advance`. */
  clock: FakeClock;
  /** The mail server: records what the outbox sent, and can be told to fail. Call `mail.reset()` in `beforeEach`. */
  mail: FakeMailTransport;
  /** Forgets every rate-limit counter. Call it in `beforeEach`, so one test never counts against the next. */
  resetThrottle: () => void;
}

export interface TestAppOptions {
  /** Extra controllers registered next to the real ones, such as the probe controller. */
  controllers?: Type<unknown>[];
  /** Lets a test replace providers before the module is compiled. */
  override?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
}

/**
 * Builds the real application the way main.ts does (same module, same `configureApp`), minus
 * the network listener: Supertest talks to it directly. Two things differ from production, both
 * so that tests are repeatable: the clock is a `FakeClock`, the rate-limit counters can be
 * reset, and mail goes to a `FakeMailTransport` instead of an SMTP server. Set TEST_LOGS=1 to see Nest's logs.
 */
export async function createTestApp(
  options: TestAppOptions = {},
): Promise<TestApp> {
  const clock = new FakeClock();
  const throttleStorage = new ResettableThrottlerStorage();
  const mail = new FakeMailTransport();

  let builder = Test.createTestingModule({
    imports: [AppModule],
    controllers: options.controllers ?? [],
  })
    .overrideProvider(Clock)
    .useValue(clock)
    .overrideProvider(ThrottlerStorage)
    .useValue(throttleStorage)
    .overrideProvider(MailTransport)
    .useValue(mail);
  if (options.override) builder = options.override(builder);

  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>({
    logger: process.env.TEST_LOGS ? ['error', 'warn'] : false,
  });
  configureApp(app);
  await app.init();

  return {
    app,
    dataSource: app.get(DataSource),
    clock,
    mail,
    resetThrottle: () => throttleStorage.reset(),
  };
}
