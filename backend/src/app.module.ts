import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { AvailabilityModule } from './availability/availability.module';
import { CatalogueModule } from './catalogue/catalogue.module';
import { ClockModule } from './common/clock/clock.module';
import {
  type EnvironmentVariables,
  validateEnv,
} from './config/env.validation';
import { buildDataSourceOptions } from './database/data-source-options';
import { HealthModule } from './health/health.module';
import { InvoicesModule } from './invoices/invoices.module';
import { LocationsModule } from './locations/locations.module';
import { MailModule } from './mail/mail.module';
import { OrdersModule } from './orders/orders.module';
import { PaymentsModule } from './payments/payments.module';
import { TasksModule } from './tasks/tasks.module';
import { UsersModule } from './users/users.module';

type Config = ConfigService<EnvironmentVariables, true>;

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      // Tests must not depend on a developer's local .env; they bring their own settings.
      ignoreEnvFile: process.env.NODE_ENV === 'test',
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: Config) => ({
        throttlers: [
          {
            ttl: config.get('THROTTLE_TTL_MS', { infer: true }),
            limit: config.get('THROTTLE_LIMIT', { infer: true }),
          },
        ],
      }),
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: Config) => ({
        ...buildDataSourceOptions(config.get('DATABASE_URL', { infer: true })),
        autoLoadEntities: true,
        // Fail within seconds, not minutes, when the database container is not running.
        retryAttempts: 3,
        retryDelay: 1000,
      }),
    }),
    // Timers (the outbox worker) run in development and production, never in tests: a test calls
    // the job directly, so it never waits for a clock and never races one (design §8.3).
    ...(process.env.NODE_ENV === 'test' ? [] : [ScheduleModule.forRoot()]),
    ClockModule,
    UsersModule,
    AuthModule,
    CatalogueModule,
    LocationsModule,
    AvailabilityModule,
    MailModule,
    InvoicesModule,
    OrdersModule,
    PaymentsModule,
    TasksModule,
    HealthModule,
  ],
  providers: [
    // Rate limiting applies to every route unless a route opts out. It is declared here, in the
    // root module, so it runs before the authentication guards that AuthModule adds: a flood of
    // requests without a token is throttled, not just rejected.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
