import {
  ClassSerializerInterceptor,
  type INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost, Reflector } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { API_PREFIX } from './common/http/api-prefix';
import { securityHeaders } from './common/http/security-headers';
import { setupSwagger } from './common/swagger/setup-swagger';
import { NestingLimitPipe } from './common/validation/nesting-limit.pipe';
import { validationExceptionFactory } from './common/validation/validation-errors';
import { type EnvironmentVariables, NodeEnv } from './config/env.validation';

/**
 * Everything that sits around the controllers: URL prefix, security headers, CORS, validation,
 * error shape, serialisation and API docs. Both main.ts and the end-to-end tests call it, so the
 * tests exercise the same pipeline as production.
 */
export function configureApp(app: INestApplication): void {
  const config =
    app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);
  const nodeEnv = config.get('NODE_ENV', { infer: true });

  // Before Swagger builds its document, so the documented paths include the prefix.
  app.setGlobalPrefix(API_PREFIX);

  app.use(securityHeaders(nodeEnv === NodeEnv.Production));
  // Reads the Cookie header into `request.cookies`; the refresh token travels in one.
  app.use(cookieParser());
  // What the auth routes answer (tokens, the signed-in profile) must never be kept by a browser
  // cache or a proxy. Scoped to /auth, so public pages and images can still be cached later.
  app.use(
    `/${API_PREFIX}/auth`,
    (_request: Request, response: Response, next: NextFunction) => {
      response.setHeader('Cache-Control', 'no-store');
      next();
    },
  );

  // Only the listed frontend origins may call the API from a browser. `credentials` lets the
  // browser send the refresh-token cookie.
  app.enableCors({
    origin: config.get('CORS_ORIGINS', { infer: true }),
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  });

  app.useGlobalPipes(
    // First: refuses a body so deeply nested that the validator itself would crash on it.
    new NestingLimitPipe(),
    new ValidationPipe({
      whitelist: true, // strip properties the DTO does not declare ...
      forbidNonWhitelisted: true, // ... and reject the request that sent them (a client-sent `price`)
      transform: true, // hand controllers real DTO instances, with @Type conversions applied
      validationError: { target: false, value: false }, // never keep the submitted payload in the error
      exceptionFactory: validationExceptionFactory,
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter(app.get(HttpAdapterHost)));
  // Honours @Exclude(), so a password hash can never be serialised by accident.
  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));

  if (config.get('SWAGGER_ENABLED', { infer: true })) {
    setupSwagger(app);
  }
}
