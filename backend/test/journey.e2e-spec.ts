import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { OutboxService } from '../src/mail/outbox.service';
import { UserRole } from '../src/users/user.entity';
import { API, bearer, logIn } from './helpers/auth';
import { resetDatabase } from './helpers/database';
import { createUser, TEST_PASSWORD } from './helpers/factories';
import type { FakeClock } from './helpers/fake-clock';
import type { FakeMailTransport } from './helpers/fake-mail-transport';
import { pngFile, resetStorage } from './helpers/payments';
import {
  createShop,
  EVENT_DATE,
  NOON_3_NOV,
  orderBody,
  type Shop,
} from './helpers/shop';
import { createTestApp } from './helpers/test-app';

/**
 * The whole product in one story, through the real endpoints and real tokens, and nothing set up
 * behind the API's back except the shop and the staff account (design §10.2): a customer registers,
 * logs in, browses, checks the calendar, gets a quote, places an order, pays by uploading a proof,
 * and staff approve it. The date locks, the next customer sees it full, and a second payment
 * finishes the order. Then the second customer, who wanted the same day, finds out.
 */
describe('The whole journey (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let clock: FakeClock;
  let mail: FakeMailTransport;
  let resetThrottle: () => void;
  let shop: Shop;

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({
    get: (path: string) =>
      http().get(`${API}${path}`).set('Authorization', bearer(token)),
    post: (path: string) =>
      http().post(`${API}${path}`).set('Authorization', bearer(token)),
  });

  beforeAll(async () => {
    ({ app, dataSource, clock, mail, resetThrottle } = await createTestApp());
  });

  beforeEach(async () => {
    resetThrottle();
    mail.reset();
    clock.set(NOON_3_NOV);
    await resetDatabase(dataSource);
    await resetStorage();
    shop = await createShop(dataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  async function newCustomer(email: string, whatsapp: string) {
    await http()
      .post(`${API}/auth/register`)
      .send({
        email,
        password: TEST_PASSWORD,
        fullName: email.split('@')[0],
        whatsapp,
      })
      .expect(201);
    const { accessToken } = await logIn(app, {
      email,
      password: TEST_PASSWORD,
    });
    return as(accessToken);
  }

  /** The public calendar: no sign-in is needed to see a day. */
  const dayState = async (date = EVENT_DATE) => {
    const response = await http()
      .get(
        `${API}/locations/${shop.city.id}/availability?month=${date.slice(0, 7)}`,
      )
      .expect(200);
    return (response.body as { date: string; state: string }[]).find(
      (day) => day.date === date,
    )?.state;
  };

  it('from registration to a paid order, and the day is gone for the next customer', async () => {
    // ---- two customers register and log in --------------------------------------------------------
    const budi = await newCustomer('budi@example.com', '0812-3456-7890');
    const sari = await newCustomer('sari@example.com', '0813-9876-5432');
    await createUser(dataSource, {
      role: UserRole.Operator,
      email: 'operator@fotompel.test',
    });
    const operatorLogin = await logIn(app, {
      email: 'operator@fotompel.test',
      password: TEST_PASSWORD,
    });
    const staff = as(operatorLogin.accessToken);

    // ---- browse, and look at the calendar ---------------------------------------------------------
    const services = await http().get(`${API}/services`).expect(200);
    expect(services.body.data.map((s: { slug: string }) => s.slug)).toContain(
      shop.service.slug,
    );
    expect(await dayState()).toBe('available');

    // ---- Budi: quote, order -----------------------------------------------------------------------
    const quote = await budi
      .post('/orders/quote')
      .send({
        serviceSlug: shop.service.slug,
        packageCode: 'basic',
        addons: [],
        locationId: shop.city.id,
        eventDate: EVENT_DATE,
        paymentChoice: 'dp',
      })
      .expect(200);
    expect(quote.body).toMatchObject({
      total: 1_400_000,
      dpRequired: 500_000,
      dpAllowed: true,
      balanceDueBy: '2026-12-09',
    });

    const order = (
      await budi
        .post('/orders')
        .send(
          orderBody(shop, {
            paymentChoice: 'dp',
            customerName: 'Budi Santoso',
          }),
        )
        .expect(201)
    ).body;
    expect(order).toMatchObject({
      code: 'FM-2026-0001',
      status: 'awaiting_payment',
      dateLocked: false,
    });
    expect(order.invoices.map((i: { number: string }) => i.number)).toEqual([
      'FM/2026/0001/01',
    ]);

    // ---- Sari wants the same day, and may order it: nothing is locked yet --------------------------
    const sariOrder = (
      await sari
        .post('/orders')
        .send(orderBody(shop, { customerName: 'Sari Wulandari' }))
        .expect(201)
    ).body;
    expect(await dayState()).toBe('available');

    // ---- Budi pays the deposit: he uploads the proof ------------------------------------------------
    const proof = (
      await budi
        .post(`/orders/${order.id}/payments`)
        .field('amount', '500000')
        .field('paidOn', '2026-11-03')
        .attach('proof', pngFile(), {
          filename: 'transfer.png',
          contentType: 'image/png',
        })
        .expect(201)
    ).body;
    expect(proof).toMatchObject({
      status: 'pending',
      amount: 500_000,
      hasProof: true,
    });
    expect(await dayState()).toBe('available'); // a proof is a claim, not a payment

    // ---- the staff work the queue ---------------------------------------------------------------------
    const queue = await staff.get('/staff/payments').expect(200);
    expect(queue.body.data.map((p: { id: string }) => p.id)).toEqual([
      proof.id,
    ]);
    expect(queue.body.data[0].order).toMatchObject({
      code: 'FM-2026-0001',
      customerName: 'Budi Santoso',
    });
    const seen = await staff.get(`/payments/${proof.id}/proof`).expect(200);
    expect(seen.headers['content-type']).toBe('image/png');
    await sari.get(`/payments/${proof.id}/proof`).expect(403); // Sari may not look at Budi's proof

    // ---- approval: the date locks -----------------------------------------------------------------------
    const approved = await staff
      .post(`/staff/payments/${proof.id}/approve`)
      .expect(200);
    expect(approved.body.order).toMatchObject({
      status: 'partially_paid',
      amountPaid: 500_000,
      dateLocked: true,
    });

    // ---- the next customer sees the day full --------------------------------------------------------------
    expect(await dayState()).toBe('full');
    const refused = await sari
      .post('/orders/quote')
      .send({
        serviceSlug: shop.service.slug,
        packageCode: 'basic',
        addons: [],
        locationId: shop.city.id,
        eventDate: EVENT_DATE,
        paymentChoice: 'full',
      })
      .expect(409);
    expect(refused.body.code).toBe('DATE_UNAVAILABLE');
    await sari.post('/orders').send(orderBody(shop)).expect(409);

    // ---- Budi's side: the order, the invoice, the email -------------------------------------------------
    const budiOrder = (await budi.get(`/orders/${order.id}`).expect(200)).body;
    expect(budiOrder).toMatchObject({
      status: 'partially_paid',
      dateLocked: true,
      payment: { amountPaid: 500_000, balance: 900_000 },
    });
    expect(budiOrder.invoices.map((i: { number: string }) => i.number)).toEqual(
      ['FM/2026/0001/01', 'FM/2026/0001/02'],
    );

    // ---- he pays the rest, and the order is paid -------------------------------------------------------------
    const rest = (
      await budi
        .post(`/orders/${order.id}/payments`)
        .field('amount', '900000')
        .field('paidOn', '2026-11-03')
        .attach('proof', pngFile(), {
          filename: 'pelunasan.png',
          contentType: 'image/png',
        })
        .expect(201)
    ).body;
    await staff.post(`/staff/payments/${rest.id}/approve`).expect(200);
    const paid = (await budi.get(`/orders/${order.id}`).expect(200)).body;
    expect(paid).toMatchObject({
      status: 'paid',
      payment: { amountPaid: 1_400_000, balance: 0 },
    });
    expect(paid.invoices).toHaveLength(3);
    expect(paid.invoices[2]).toMatchObject({
      number: 'FM/2026/0001/03',
      paidInFull: true,
    });
    expect(paid.payments.map((p: { status: string }) => p.status)).toEqual([
      'settled',
      'settled',
    ]);

    // ---- Sari's order for the same day cannot lock it: her proof is turned down -------------------------------
    const sariProof = (
      await sari
        .post(`/orders/${sariOrder.id}/payments`)
        .field('amount', '500000')
        .field('paidOn', '2026-11-03')
        .attach('proof', pngFile(), {
          filename: 'sari.png',
          contentType: 'image/png',
        })
        .expect(201)
    ).body;
    const taken = await staff
      .post(`/staff/payments/${sariProof.id}/approve`)
      .expect(409);
    expect(taken.body.code).toBe('DATE_TAKEN');
    await staff
      .post(`/staff/payments/${sariProof.id}/reject`)
      .send({ reason: 'Tanggal sudah terisi. Silakan pesan tanggal lain.' })
      .expect(200);
    const sariSees = (await sari.get(`/orders/${sariOrder.id}`).expect(200))
      .body;
    expect(sariSees.payments[0]).toMatchObject({
      status: 'rejected',
      rejectReason: 'Tanggal sudah terisi. Silakan pesan tanggal lain.',
    });
    expect(sariSees).toMatchObject({
      status: 'awaiting_payment',
      dateLocked: false,
    });

    // ---- what went out by email ---------------------------------------------------------------------------------------
    const outbox = await dataSource.query<
      { template: string; to_email: string }[]
    >(
      `SELECT template, to_email FROM email_outbox ORDER BY created_at, template, to_email`,
    );
    const count = (template: string) =>
      outbox.filter((row) => row.template === template).length;
    expect(count('order-created')).toBe(2);
    expect(count('proof-submitted')).toBe(3); // one proof from Budi, then the rest, then Sari's: each tells the operator
    expect(count('payment-approved')).toBe(2);
    expect(count('payment-rejected')).toBe(1);

    await app.get(OutboxService).processDue();
    const toBudi = mail.sent
      .filter((m) => m.to === 'budi@example.com')
      .map((m) => m.subject);
    expect(toBudi).toEqual(
      expect.arrayContaining([
        'Pesananmu FM-2026-0001 sudah kami terima',
        'Pembayaranmu untuk FM-2026-0001 sudah kami terima',
      ]),
    );
    expect(
      mail.sent.some(
        (m) =>
          m.to === 'sari@example.com' &&
          m.subject.includes('belum bisa kami terima'),
      ),
    ).toBe(true);
  });
});
