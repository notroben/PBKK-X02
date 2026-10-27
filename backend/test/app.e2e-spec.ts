import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { resetDatabase } from './helpers/database';
import { createTestApp } from './helpers/test-app';

describe('App (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(dataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /api/v1/health', () => {
    it('reports the API and its database as up', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/health')
        .expect(200);

      expect(response.body).toEqual({ status: 'ok', database: 'up' });
    });

    it('answers 503 DATABASE_UNAVAILABLE when the database cannot be reached', async () => {
      const query = jest
        .spyOn(dataSource, 'query')
        .mockRejectedValueOnce(new Error('connection refused'));

      const response = await request(app.getHttpServer())
        .get('/api/v1/health')
        .expect(503);

      expect(response.body).toMatchObject({
        statusCode: 503,
        code: 'DATABASE_UNAVAILABLE',
      });
      query.mockRestore();
    });
  });

  describe('unknown routes', () => {
    it('answer 404 in the standard error shape', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/does-not-exist?token=secret')
        .expect(404);

      expect(response.body).toEqual({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: expect.stringContaining('/api/v1/does-not-exist'),
        // the query string is dropped, so tokens passed in it never echo back
        path: '/api/v1/does-not-exist',
        timestamp: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      });
    });
  });

  describe('security headers', () => {
    it('are set on every response, and the framework is not advertised', async () => {
      const { headers } = await request(app.getHttpServer()).get(
        '/api/v1/health',
      );

      expect(headers['x-content-type-options']).toBe('nosniff');
      expect(headers['x-frame-options']).toBe('SAMEORIGIN');
      expect(headers['x-powered-by']).toBeUndefined();
      expect(headers['content-security-policy']).toContain(
        "default-src 'self'",
      );
    });

    it('keep Swagger UI working over plain http outside production', async () => {
      const { headers } = await request(app.getHttpServer()).get(
        '/api/v1/health',
      );

      expect(headers['content-security-policy']).not.toContain(
        'upgrade-insecure-requests',
      );
    });
  });

  describe('CORS', () => {
    it('lets the configured frontend origin call the API with credentials', async () => {
      const response = await request(app.getHttpServer())
        .options('/api/v1/health')
        .set('Origin', 'http://localhost:5173')
        .set('Access-Control-Request-Method', 'GET')
        .set('Access-Control-Request-Headers', 'authorization')
        .expect(204);

      expect(response.headers['access-control-allow-origin']).toBe(
        'http://localhost:5173',
      );
      expect(response.headers['access-control-allow-credentials']).toBe('true');
      expect(response.headers['access-control-allow-headers']).toContain(
        'Authorization',
      );
    });

    it('does not grant access to any other origin', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/health')
        .set('Origin', 'http://evil.example');

      expect(response.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('API documentation', () => {
    it('serves the OpenAPI document, with paths under the /api/v1 prefix', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/docs-json')
        .expect(200);

      expect(response.body.info.title).toBe('FotoMpel API');
      expect(Object.keys(response.body.paths)).toContain('/api/v1/health');
    });

    it('serves Swagger UI', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/docs')
        .expect(200);

      expect(response.headers['content-type']).toContain('text/html');
    });
  });
});
