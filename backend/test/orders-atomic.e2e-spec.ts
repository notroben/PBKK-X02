import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { InvoicesService } from '../src/invoices/invoices.service';
import { OutboxService } from '../src/mail/outbox.service';
import { accessTokenFor, API, bearer } from './helpers/auth';
import { orderTableCounts, resetDatabase } from './helpers/database';
import { createUser } from './helpers/factories';
import type { FakeClock } from './helpers/fake-clock';
import { createShop, NOON_3_NOV, orderBody, type Shop } from './helpers/shop';
import { createTestApp } from './helpers/test-app';

/**
 * An order is written together with its lines, its invoice and its email, or not at all. Each
 * test makes one of the later steps fail and then looks in every table.
 */
describe('Placing an order is all or nothing (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let clock: FakeClock;
  let shop: Shop;

  const rowCounts = () => orderTableCounts(dataSource);

  const place = async () => {
    const { user } = await createUser(dataSource);
    return request(app.getHttpServer())
      .post(`${API}/orders`)
      .set('Authorization', bearer(accessTokenFor(app, user)))
      .send(orderBody(shop));
  };

  afterEach(async () => {
    await app.close();
  });

  async function start(
    override: Parameters<typeof createTestApp>[0] = {},
  ): Promise<void> {
    ({ app, dataSource, clock } = await createTestApp(override));
    clock.set(NOON_3_NOV);
    await resetDatabase(dataSource);
    shop = await createShop(dataSource);
  }

  it('the email cannot be queued: no order, no lines, no invoice', async () => {
    await start({
      override: (builder) =>
        builder.overrideProvider(OutboxService).useValue({
          enqueue: () => Promise.reject(new Error('the outbox is broken')),
        }),
    });

    const response = await place();

    expect(response.status).toBe(500);
    expect(response.body.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(response.body)).not.toContain('the outbox is broken');
    await expect(rowCounts()).resolves.toEqual({
      orders: 0,
      items: 0,
      invoices: 0,
      outbox: 0,
    });
  });

  it('the invoice cannot be issued: no order, no lines, no email', async () => {
    await start({
      override: (builder) =>
        builder.overrideProvider(InvoicesService).useValue({
          issueOpening: () => Promise.reject(new Error('the invoice failed')),
        }),
    });

    const response = await place();

    expect(response.status).toBe(500);
    await expect(rowCounts()).resolves.toEqual({
      orders: 0,
      items: 0,
      invoices: 0,
      outbox: 0,
    });
  });

  it('after a failed attempt the customer can try again, and the next order is fine', async () => {
    await start({
      override: (builder) =>
        builder.overrideProvider(OutboxService).useValue({
          enqueue: jest
            .fn()
            .mockRejectedValueOnce(new Error('the outbox is broken'))
            .mockResolvedValue(undefined),
        }),
    });
    const { user } = await createUser(dataSource);
    const send = () =>
      request(app.getHttpServer())
        .post(`${API}/orders`)
        .set('Authorization', bearer(accessTokenFor(app, user)))
        .send(orderBody(shop));

    await send().expect(500);
    const retry = await send().expect(201);

    // The failed attempt used up number 1 (a sequence is not rolled back): a gap is normal.
    expect(retry.body.code).toBe('FM-2026-0002');
    const counts = await rowCounts();
    expect(counts).toMatchObject({ orders: 1, items: 1, invoices: 1 });
  });
});
