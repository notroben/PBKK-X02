import type { INestApplication } from '@nestjs/common';
import { getOptionsToken } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { resetDatabase } from './helpers/database';
import { ProbeController } from './helpers/probe.controller';
import { createTestApp } from './helpers/test-app';

describe('Request pipeline (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp({
      controllers: [ProbeController],
    }));
  });

  beforeEach(async () => {
    await resetDatabase(dataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('validation', () => {
    it('accepts a valid body and converts types for the controller', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/probe/validate')
        .send({ email: 'tompel@example.com', quantity: '3' })
        .expect(201);

      expect(response.body).toEqual({
        email: 'tompel@example.com',
        quantity: 3,
      });
    });

    it('rejects invalid fields with one code per broken rule', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/probe/validate')
        .send({ email: 'not-an-email', quantity: 0 })
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'VALIDATION_FAILED',
      });
      expect(response.body.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'email', code: 'IS_EMAIL' }),
          expect.objectContaining({ field: 'quantity', code: 'MIN' }),
        ]),
      );
    });

    it('rejects a request that is missing required fields', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/probe/validate')
        .send({})
        .expect(400);

      const fields = response.body.details.map(
        (detail: { field: string }) => detail.field,
      );
      expect(fields).toEqual(expect.arrayContaining(['email', 'quantity']));
    });

    it('rejects fields the DTO does not declare, so a client cannot send its own price', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/probe/validate')
        .send({ email: 'tompel@example.com', quantity: 1, price: 1 })
        .expect(400);

      expect(response.body.details).toEqual([
        expect.objectContaining({ field: 'price', code: 'UNKNOWN_FIELD' }),
      ]);
    });

    it('never echoes the submitted values back', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/probe/validate')
        .send({ email: 'tompel@example.com', quantity: 'hunter2' })
        .expect(400);

      expect(response.text).not.toContain('hunter2');
    });
  });

  describe('error shape', () => {
    it('carries the code and details a domain error chooses', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/probe/conflict')
        .expect(409);

      expect(response.body).toEqual({
        statusCode: 409,
        code: 'DATE_TAKEN',
        message: 'That date is already taken',
        details: { date: '2026-12-01' },
        path: '/api/v1/probe/conflict',
        timestamp: expect.any(String),
      });
    });

    it('hides the cause of an unexpected error', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/probe/crash')
        .expect(500);

      expect(response.body).toMatchObject({
        statusCode: 500,
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
      });
      expect(response.text).not.toContain('hunter2');
      expect(response.text).not.toContain('postgres://');
    });

    it('answers malformed JSON with 400 in the same shape', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/probe/validate')
        .set('Content-Type', 'application/json')
        .send('{"email": ')
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'BAD_REQUEST',
      });
    });

    it('answers an oversized body with 413 in the same shape', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/probe/validate')
        .send({
          email: 'tompel@example.com',
          quantity: 1,
          junk: 'x'.repeat(200_000),
        })
        .expect(413);

      expect(response.body).toMatchObject({
        statusCode: 413,
        code: 'PAYLOAD_TOO_LARGE',
      });
    });
  });

  describe('serialisation', () => {
    it('never serialises a field marked @Exclude()', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/probe/account')
        .expect(200);

      expect(response.body).toEqual({ name: 'Tompel' });
    });
  });
});

describe('Rate limiting (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    ({ app } = await createTestApp({
      controllers: [ProbeController],
      // Three requests per minute instead of the test suite's generous limit.
      override: (builder) =>
        builder
          .overrideProvider(getOptionsToken())
          .useValue({ throttlers: [{ ttl: 60_000, limit: 3 }] }),
    }));
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers 429 once a client exceeds the limit', async () => {
    for (let attempt = 1; attempt <= 3; attempt++) {
      await request(app.getHttpServer()).get('/api/v1/probe/ping').expect(200);
    }

    const response = await request(app.getHttpServer())
      .get('/api/v1/probe/ping')
      .expect(429);

    expect(response.body).toMatchObject({
      statusCode: 429,
      code: 'TOO_MANY_REQUESTS',
    });
    expect(response.headers['retry-after']).toBeDefined();
  });
});
