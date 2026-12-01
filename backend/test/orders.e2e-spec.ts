import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { Addon } from '../src/catalogue/entities/addon.entity';
import { ServicePackage } from '../src/catalogue/entities/service-package.entity';
import { Location } from '../src/locations/location.entity';
import { UserRole } from '../src/users/user.entity';
import { accessTokenFor, API, bearer } from './helpers/auth';
import { orderTableCounts, resetDatabase } from './helpers/database';
import { createOrder, createSlot, createUser } from './helpers/factories';
import type { FakeClock } from './helpers/fake-clock';
import type { FakeMailTransport } from './helpers/fake-mail-transport';
import {
  createShop,
  EVENT_DATE,
  NOON_3_NOV,
  orderBody,
  type Shop,
} from './helpers/shop';
import { createTestApp } from './helpers/test-app';

describe('Placing an order (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let clock: FakeClock;
  let mail: FakeMailTransport;
  let resetThrottle: () => void;
  let shop: Shop;

  const authorise = (user: Parameters<typeof accessTokenFor>[1]) =>
    bearer(accessTokenFor(app, user));

  const place = (
    user: Parameters<typeof accessTokenFor>[1],
    body: Record<string, unknown>,
  ) =>
    request(app.getHttpServer())
      .post(`${API}/orders`)
      .set('Authorization', authorise(user))
      .send(body);

  const rowCounts = () => orderTableCounts(dataSource);
  const NOTHING_SAVED = { orders: 0, items: 0, invoices: 0, outbox: 0 };

  beforeAll(async () => {
    ({ app, dataSource, clock, mail, resetThrottle } = await createTestApp());
  });

  beforeEach(async () => {
    resetThrottle();
    mail.reset();
    clock.set(NOON_3_NOV);
    await resetDatabase(dataSource);
    shop = await createShop(dataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('who may place one', () => {
    it('a customer', async () => {
      const { user } = await createUser(dataSource);

      await place(user, orderBody(shop)).expect(201);
    });

    it('not someone who is not signed in', async () => {
      await request(app.getHttpServer())
        .post(`${API}/orders`)
        .send(orderBody(shop))
        .expect(401);

      await expect(rowCounts()).resolves.toEqual(NOTHING_SAVED);
    });

    it.each([UserRole.Operator, UserRole.Admin])(
      'not an %s: staff place orders for customers in another way',
      async (role) => {
        const { user } = await createUser(dataSource, { role });

        const response = await place(user, orderBody(shop)).expect(403);

        expect(response.body.code).toBe('FORBIDDEN');
        await expect(rowCounts()).resolves.toEqual(NOTHING_SAVED);
      },
    );
  });

  describe('what a placed order is', () => {
    it('is recorded with everything the customer gave, and what the server worked out', async () => {
      const { user } = await createUser(dataSource, {
        fullName: 'Akun Budi',
        email: 'budi@example.com',
      });

      const response = await place(
        user,
        orderBody(shop, {
          addons: [
            { code: 'extra-hour', qty: 1 },
            { code: 'backdrop', qty: 2 },
          ],
          billingName: 'PT Contoh Abadi',
          billingAddress: 'Jl. Kantor No. 9, Surabaya',
        }),
      ).expect(201);

      expect(response.body).toEqual({
        id: expect.any(String),
        code: 'FM-2026-0001',
        status: 'awaiting_payment',
        event: {
          date: EVENT_DATE,
          startTime: '19:00',
          address: 'Gedung Serbaguna, Jl. Contoh No. 5, Surabaya',
          city: {
            id: shop.city.id,
            slug: 'surabaya',
            name: 'Surabaya',
          },
        },
        contact: {
          name: 'Budi Santoso',
          whatsapp: '6281234567890',
          billingName: 'PT Contoh Abadi',
          billingAddress: 'Jl. Kantor No. 9, Surabaya',
        },
        account: { fullName: 'Akun Budi', email: 'budi@example.com' },
        items: [
          {
            kind: 'package',
            code: 'basic',
            label: 'Basic 2 Jam',
            qty: 1,
            unitPrice: 1_400_000,
            lineTotal: 1_400_000,
          },
          {
            kind: 'addon',
            code: 'extra-hour',
            label: 'Tambah durasi',
            qty: 1,
            unitPrice: 350_000,
            lineTotal: 350_000,
          },
          {
            kind: 'addon',
            code: 'backdrop',
            label: 'Backdrop custom',
            qty: 2,
            unitPrice: 250_000,
            lineTotal: 500_000,
          },
        ],
        total: 2_250_000,
        payment: {
          choice: 'full',
          dpRequired: 500_000,
          amountPaid: 0,
          balance: 2_250_000,
          balanceDueBy: null,
        },
        dateLocked: false,
        expiresAt: '2026-11-05T05:00:00.000Z',
        createdAt: '2026-11-03T05:00:00.000Z',
        cancelledAt: null,
        cancelReason: null,
        invoices: [
          {
            id: expect.any(String),
            seq: 1,
            number: 'FM/2026/0001/01',
            issuedAt: '2026-11-03T05:00:00.000Z',
            paymentId: null,
            status: 'issued',
            paidInFull: false,
          },
        ],
        payments: [],
      });
    });

    it('a deposit order says when the rest is due', async () => {
      const { user } = await createUser(dataSource);

      const response = await place(
        user,
        orderBody(shop, { paymentChoice: 'dp' }),
      ).expect(201);

      expect(response.body.payment).toEqual({
        choice: 'dp',
        dpRequired: 500_000,
        amountPaid: 0,
        balance: 1_400_000,
        balanceDueBy: '2026-12-09',
      });
    });

    it('the total is the catalogue price however the order is worded', async () => {
      const { user } = await createUser(dataSource);

      const response = await place(
        user,
        orderBody(shop, {
          packageCode: 'premium',
          addons: [
            { code: 'video', qty: 1 },
            { code: 'extra-hour', qty: 4 },
          ],
        }),
      ).expect(201);

      expect(response.body.total).toBe(2_800_000 + 600_000 + 4 * 350_000);
    });

    it('copies the prices, so editing the catalogue later changes nothing', async () => {
      const { user } = await createUser(dataSource);
      const placed = await place(
        user,
        orderBody(shop, { addons: [{ code: 'backdrop', qty: 1 }] }),
      ).expect(201);

      await dataSource
        .getRepository(ServicePackage)
        .update(shop.basic.id, { price: 9_000_000, label: 'Renamed' });
      await dataSource
        .getRepository(Addon)
        .update(shop.backdrop.id, { price: 1, label: 'Renamed too' });
      await dataSource
        .getRepository(Location)
        .update(shop.city.id, { name: 'Kota Baru' });
      const again = await request(app.getHttpServer())
        .get(`${API}/orders/${placed.body.id}`)
        .set('Authorization', authorise(user))
        .expect(200);

      expect(again.body.total).toBe(1_650_000);
      expect(
        again.body.items.map((item: { label: string }) => item.label),
      ).toEqual(['Basic 2 Jam', 'Backdrop custom']);
      // The city is read live, since an order's place is a reference and not a price; its name is
      // frozen where it matters, on the invoice.
      const invoice = await request(app.getHttpServer())
        .get(`${API}/invoices/${placed.body.invoices[0].id}`)
        .set('Authorization', authorise(user))
        .expect(200);
      expect(invoice.body.snapshot.event.city).toBe('Surabaya');
    });

    it('numbers orders one after another', async () => {
      const { user } = await createUser(dataSource);

      const first = await place(user, orderBody(shop)).expect(201);
      const second = await place(
        user,
        orderBody(shop, { eventDate: '2026-12-13' }),
      ).expect(201);

      expect(first.body.code).toBe('FM-2026-0001');
      expect(second.body.code).toBe('FM-2026-0002');
      expect(second.body.invoices[0].number).toBe('FM/2026/0002/01');
    });

    it('takes the year of the code from Jakarta, not from UTC', async () => {
      const { user } = await createUser(dataSource);
      // 17:30 UTC on New Year's Eve is already 00:30 on 1 January in Jakarta.
      clock.set('2026-12-31T17:30:00Z');

      const response = await place(
        user,
        orderBody(shop, { eventDate: '2027-02-01' }),
      ).expect(201);

      expect(response.body.code).toBe('FM-2027-0001');
    });

    it('gives out a distinct code to every order placed at the same moment', async () => {
      const users = await Promise.all(
        Array.from({ length: 8 }, () => createUser(dataSource)),
      );

      const responses = await Promise.all(
        users.map(({ user }) => place(user, orderBody(shop))),
      );

      expect(responses.map((response) => response.status)).toEqual(
        Array.from({ length: 8 }, () => 201),
      );
      const codes = responses.map((response) => response.body.code as string);
      expect(new Set(codes).size).toBe(8);
      const numbers = responses.map(
        (response) => response.body.invoices[0].number as string,
      );
      expect(new Set(numbers).size).toBe(8);
    });

    it('cleans the text and normalises the WhatsApp number', async () => {
      const { user } = await createUser(dataSource);

      const response = await place(
        user,
        orderBody(shop, {
          customerName: '  Budi \t  Santoso\u0000 ',
          customerWhatsapp: '+62 812-3456-7890',
          eventAddress: '  Gedung A\r\n\r\n\r\n\r\nLantai 2  ',
        }),
      ).expect(201);

      expect(response.body.contact.name).toBe('Budi Santoso');
      expect(response.body.contact.whatsapp).toBe('6281234567890');
      expect(response.body.event.address).toBe('Gedung A\n\nLantai 2');
    });

    it('leaves the billing details empty when none are given', async () => {
      const { user } = await createUser(dataSource);

      const response = await place(user, orderBody(shop)).expect(201);

      expect(response.body.contact).toMatchObject({
        billingName: null,
        billingAddress: null,
      });
    });

    it('stays open for the number of hours in the settings', async () => {
      const { user } = await createUser(dataSource);
      clock.set('2026-11-03T20:00:00Z');

      const response = await place(user, orderBody(shop)).expect(201);

      expect(response.body.expiresAt).toBe('2026-11-05T20:00:00.000Z');
    });

    it('is placed under the account that placed it, whatever the contact says', async () => {
      const { user: budi } = await createUser(dataSource);
      const { user: other } = await createUser(dataSource, {
        email: 'other@example.com',
      });

      const placed = await place(
        budi,
        orderBody(shop, { customerName: 'Orang Lain' }),
      ).expect(201);

      expect(placed.body.account.email).toBe(budi.email);
      await request(app.getHttpServer())
        .get(`${API}/orders/${placed.body.id}`)
        .set('Authorization', authorise(other))
        .expect(403);
    });
  });

  describe('it holds no date', () => {
    it('placing an order leaves the day free, and so another customer can order the same one', async () => {
      const { user: first } = await createUser(dataSource);
      const { user: second } = await createUser(dataSource);

      const one = await place(first, orderBody(shop)).expect(201);
      const two = await place(second, orderBody(shop)).expect(201);

      expect(one.body.dateLocked).toBe(false);
      expect(two.body.dateLocked).toBe(false);
      const calendar = await request(app.getHttpServer())
        .get(`${API}/locations/${shop.city.id}/availability`)
        .query({ month: '2026-12' })
        .expect(200);
      expect(
        calendar.body.find((day: { date: string }) => day.date === EVENT_DATE),
      ).toEqual({ date: EVENT_DATE, state: 'available' });
    });
  });

  describe('the email', () => {
    it('is queued in the outbox for the account’s address, once, with the invoice in it', async () => {
      const { user } = await createUser(dataSource, {
        email: 'budi@example.com',
      });

      const response = await place(user, orderBody(shop)).expect(201);

      const rows = await dataSource.query<
        {
          to_email: string;
          template: string;
          status: string;
          dedupe_key: string;
          payload: { orderUrl: string; invoice: { number: string } };
        }[]
      >(
        `SELECT to_email, template, status, dedupe_key, payload FROM email_outbox`,
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        to_email: 'budi@example.com',
        template: 'order-created',
        status: 'pending',
        dedupe_key: `order-created:${response.body.id}`,
      });
      expect(rows[0].payload.orderUrl).toBe(
        `http://localhost:5173/pesanan/${response.body.id}`,
      );
      expect(rows[0].payload.invoice.number).toBe('FM/2026/0001/01');
    });

    it('is not sent inside the request: the mail server is not asked until the outbox runs', async () => {
      const { user } = await createUser(dataSource);

      await place(user, orderBody(shop)).expect(201);

      expect(mail.attempts).toHaveLength(0);
    });
  });

  describe('what the client cannot decide', () => {
    it.each([
      ['a price', { price: 1 }],
      ['a total', { total: 1 }],
      ['a status', { status: 'paid' }],
      ['an owner', { userId: '00000000-0000-4000-8000-000000000000' }],
      ['a deposit', { dpRequired: 1 }],
      ['an amount paid', { amountPaid: 1_400_000 }],
      ['a held date', { holdsDate: true }],
      ['a code', { code: 'FM-2026-0001' }],
      ['an id', { id: '00000000-0000-4000-8000-000000000000' }],
      ['an expiry', { expiresAt: '2099-01-01T00:00:00Z' }],
    ])('refuses %s', async (_name, extra) => {
      const { user } = await createUser(dataSource);
      const [field] = Object.keys(extra);

      const response = await place(user, orderBody(shop, extra)).expect(400);

      expect(response.body.code).toBe('VALIDATION_FAILED');
      expect(response.body.details).toEqual([
        expect.objectContaining({ field, code: 'UNKNOWN_FIELD' }),
      ]);
      await expect(rowCounts()).resolves.toEqual(NOTHING_SAVED);
    });

    it('refuses a price slipped into an add-on line', async () => {
      const { user } = await createUser(dataSource);

      const response = await place(
        user,
        orderBody(shop, { addons: [{ code: 'backdrop', qty: 1, price: 1 }] }),
      ).expect(400);

      expect(response.body.details).toEqual([
        expect.objectContaining({
          field: 'addons.0.price',
          code: 'UNKNOWN_FIELD',
        }),
      ]);
      await expect(rowCounts()).resolves.toEqual(NOTHING_SAVED);
    });
  });

  describe('what must be there, and how it must be written', () => {
    it.each([
      'serviceSlug',
      'packageCode',
      'locationId',
      'eventDate',
      'paymentChoice',
      'eventStartTime',
      'eventAddress',
      'customerName',
      'customerWhatsapp',
    ])('%s is required', async (field) => {
      const { user } = await createUser(dataSource);
      const body = orderBody(shop);
      delete body[field];

      const response = await place(user, body).expect(400);

      expect(response.body.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field })]),
      );
      await expect(rowCounts()).resolves.toEqual(NOTHING_SAVED);
    });

    it.each([
      'serviceSlug',
      'packageCode',
      'locationId',
      'eventDate',
      'paymentChoice',
      'eventStartTime',
      'eventAddress',
      'customerName',
      'customerWhatsapp',
      'billingName',
      'billingAddress',
      'addons',
    ])('%s cannot be null', async (field) => {
      const { user } = await createUser(dataSource);

      const response = await place(
        user,
        orderBody(shop, { [field]: null }),
      ).expect(400);

      expect(response.body.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field })]),
      );
      await expect(rowCounts()).resolves.toEqual(NOTHING_SAVED);
    });

    it.each([
      [
        'a date that does not exist',
        { eventDate: '2026-02-30' },
        'eventDate',
        'INVALID_DATE',
      ],
      [
        'a date written the wrong way',
        { eventDate: '12-12-2026' },
        'eventDate',
        'INVALID_DATE',
      ],
      [
        'a date with a time on it',
        { eventDate: '2026-12-12T10:00:00Z' },
        'eventDate',
        'INVALID_DATE',
      ],
      [
        'a time that is not on the clock',
        { eventStartTime: '25:00' },
        'eventStartTime',
        'INVALID_TIME',
      ],
      [
        'a time without the colon',
        { eventStartTime: '1900' },
        'eventStartTime',
        'INVALID_TIME',
      ],
      [
        'a landline',
        { customerWhatsapp: '0315551234' },
        'customerWhatsapp',
        'INVALID_WHATSAPP',
      ],
      [
        'a number that is nonsense',
        { customerWhatsapp: '123123123123' },
        'customerWhatsapp',
        'INVALID_WHATSAPP',
      ],
      [
        'a payment choice that does not exist',
        { paymentChoice: 'half' },
        'paymentChoice',
        'IS_IN',
      ],
      [
        'a city that is not an id',
        { locationId: 'surabaya' },
        'locationId',
        'IS_UUID',
      ],
      [
        'a service that is not a slug',
        { serviceSlug: 'Photobooth Klasik' },
        'serviceSlug',
        'INVALID_SLUG',
      ],
      [
        'a name of one letter',
        { customerName: 'B' },
        'customerName',
        'MIN_LENGTH',
      ],
      [
        'a name that is only spaces',
        { customerName: '    ' },
        'customerName',
        'MIN_LENGTH',
      ],
      [
        'an address that is too short',
        { eventAddress: 'x' },
        'eventAddress',
        'MIN_LENGTH',
      ],
      [
        'an address that is too long',
        { eventAddress: 'x'.repeat(301) },
        'eventAddress',
        'MAX_LENGTH',
      ],
      [
        'a quantity of zero',
        { addons: [{ code: 'backdrop', qty: 0 }] },
        'addons.0.qty',
        'MIN',
      ],
      [
        'a quantity that is not whole',
        { addons: [{ code: 'backdrop', qty: 1.5 }] },
        'addons.0.qty',
        'IS_INT',
      ],
      [
        'a quantity far too large',
        { addons: [{ code: 'backdrop', qty: 101 }] },
        'addons.0.qty',
        'MAX',
      ],
      [
        'an add-on that is not a slug',
        { addons: [{ code: 'Back Drop', qty: 1 }] },
        'addons.0.code',
        'INVALID_SLUG',
      ],
      [
        'add-ons that are not a list',
        { addons: 'backdrop' },
        'addons',
        'IS_ARRAY',
      ],
      [
        'more add-ons than anyone could mean',
        {
          addons: Array.from({ length: 11 }, () => ({
            code: 'backdrop',
            qty: 1,
          })),
        },
        'addons',
        'ARRAY_MAX_SIZE',
      ],
    ])('refuses %s', async (_name, change, field, code) => {
      const { user } = await createUser(dataSource);

      const response = await place(user, orderBody(shop, change)).expect(400);

      expect(response.body.code).toBe('VALIDATION_FAILED');
      expect(response.body.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field, code })]),
      );
      await expect(rowCounts()).resolves.toEqual(NOTHING_SAVED);
    });

    it('refuses an empty body, naming every missing field', async () => {
      const { user } = await createUser(dataSource);

      const response = await place(user, {}).expect(400);

      const fields = (response.body.details as { field: string }[]).map(
        (detail) => detail.field,
      );
      expect(fields).toEqual(
        expect.arrayContaining(['serviceSlug', 'locationId', 'eventDate']),
      );
    });
  });

  describe('the rules of the booking', () => {
    it.each([
      [
        'a service that does not exist',
        { serviceSlug: 'no-such-service' },
        404,
        'SERVICE_NOT_FOUND',
      ],
      [
        'a package that does not exist',
        { packageCode: 'nonsense' },
        404,
        'PACKAGE_NOT_FOUND',
      ],
      [
        'an add-on this service does not offer',
        { addons: [{ code: 'hologram', qty: 1 }] },
        422,
        'ADDON_NOT_ALLOWED',
      ],
      [
        'a top-tier add-on on the basic package',
        { addons: [{ code: 'video', qty: 1 }] },
        422,
        'ADDON_NEEDS_TOP_TIER',
      ],
      [
        'more of an add-on than its limit',
        { addons: [{ code: 'backdrop', qty: 4 }] },
        422,
        'ADDON_QTY_EXCEEDED',
      ],
      [
        'more extra hours than the package has hours',
        { addons: [{ code: 'extra-hour', qty: 3 }] },
        422,
        'ADDON_QTY_EXCEEDED',
      ],
      [
        'the same add-on twice, to get round its limit',
        {
          addons: [
            { code: 'backdrop', qty: 2 },
            { code: 'backdrop', qty: 2 },
          ],
        },
        422,
        'ADDON_DUPLICATED',
      ],
      [
        'a city that does not exist',
        { locationId: '00000000-0000-4000-8000-000000000000' },
        404,
        'LOCATION_NOT_FOUND',
      ],
      [
        'today, which is inside the lead time',
        { eventDate: '2026-11-03' },
        422,
        'DATE_OUT_OF_RANGE',
      ],
      [
        'a date that has passed',
        { eventDate: '2026-10-01' },
        422,
        'DATE_OUT_OF_RANGE',
      ],
      [
        'a date beyond the horizon',
        { eventDate: '2027-12-31' },
        422,
        'DATE_OUT_OF_RANGE',
      ],
      [
        'a deposit for an event two days away',
        { eventDate: '2026-11-05', paymentChoice: 'dp' },
        422,
        'DP_NOT_ALLOWED',
      ],
    ])('refuses %s', async (_name, change, status, code) => {
      const { user } = await createUser(dataSource);

      const response = await place(user, orderBody(shop, change)).expect(
        status,
      );

      expect(response.body.code).toBe(code);
      await expect(rowCounts()).resolves.toEqual(NOTHING_SAVED);
    });

    it('a deposit is allowed exactly three days ahead, and not a day later than that', async () => {
      const { user } = await createUser(dataSource);

      await place(
        user,
        orderBody(shop, { eventDate: '2026-11-06', paymentChoice: 'dp' }),
      ).expect(201);
      const tooLate = await place(
        user,
        orderBody(shop, { eventDate: '2026-11-05', paymentChoice: 'dp' }),
      ).expect(422);

      expect(tooLate.body.code).toBe('DP_NOT_ALLOWED');
    });

    it('an event so close can still be ordered, and paid in full', async () => {
      const { user } = await createUser(dataSource);

      const response = await place(
        user,
        orderBody(shop, { eventDate: '2026-11-05', paymentChoice: 'full' }),
      ).expect(201);

      expect(response.body.payment.balanceDueBy).toBeNull();
    });

    it('a package that was switched off cannot be ordered, and says so', async () => {
      const { user } = await createUser(dataSource);
      await dataSource
        .getRepository(ServicePackage)
        .update(shop.basic.id, { isActive: false });

      const response = await place(user, orderBody(shop)).expect(422);

      expect(response.body.code).toBe('PACKAGE_NOT_AVAILABLE');
    });

    it('an add-on that was switched off cannot be ordered', async () => {
      const { user } = await createUser(dataSource);
      await dataSource
        .getRepository(Addon)
        .update(shop.backdrop.id, { isActive: false });

      const response = await place(
        user,
        orderBody(shop, { addons: [{ code: 'backdrop', qty: 1 }] }),
      ).expect(422);

      expect(response.body.code).toBe('ADDON_NOT_ALLOWED');
    });

    it('a service that was switched off cannot be ordered from', async () => {
      const { user } = await createUser(dataSource);
      await dataSource.query(`UPDATE services SET is_active = false`);

      const response = await place(user, orderBody(shop)).expect(404);

      expect(response.body.code).toBe('SERVICE_NOT_FOUND');
    });

    it('a city that was switched off cannot take orders, and looks like one that does not exist', async () => {
      const { user } = await createUser(dataSource);
      await dataSource.getRepository(Location).update(shop.city.id, {
        isActive: false,
      });

      const response = await place(user, orderBody(shop)).expect(404);

      expect(response.body.code).toBe('LOCATION_NOT_FOUND');
    });

    it('a day the team closed cannot be ordered, and neither can a day that is full: the same answer', async () => {
      const { user } = await createUser(dataSource);
      await createSlot(dataSource, shop.city, '2026-12-20', {
        isBlocked: true,
      });
      const { user: other } = await createUser(dataSource);
      // One place a day, and an order that already holds it.
      await createOrder(dataSource, other, shop.city, {
        eventDate: '2026-12-21',
        total: 500_000,
        amountPaid: 500_000,
        holdsDate: true,
      });

      const closed = await place(
        user,
        orderBody(shop, { eventDate: '2026-12-20' }),
      ).expect(409);
      const full = await place(
        user,
        orderBody(shop, { eventDate: '2026-12-21' }),
      ).expect(409);

      expect(closed.body.code).toBe('DATE_UNAVAILABLE');
      expect(full.body.code).toBe('DATE_UNAVAILABLE');
      expect(full.body.message).toBe(closed.body.message);
      await expect(rowCounts()).resolves.toMatchObject({
        orders: 1,
        outbox: 0,
      });
    });

    it('the lead time and the horizon follow the settings of the day, counted in Jakarta', async () => {
      const { user } = await createUser(dataSource);
      // 20:00 UTC on 3 November is 03:00 on the 4th in Jakarta: the first bookable day is now the 5th.
      clock.set('2026-11-03T20:00:00Z');

      await place(user, orderBody(shop, { eventDate: '2026-11-04' })).expect(
        422,
      );
      await place(user, orderBody(shop, { eventDate: '2026-11-05' })).expect(
        201,
      );
    });
  });

  describe('opening an order', () => {
    it('the customer opens their own', async () => {
      const { user } = await createUser(dataSource);
      const placed = await place(user, orderBody(shop)).expect(201);

      const response = await request(app.getHttpServer())
        .get(`${API}/orders/${placed.body.id}`)
        .set('Authorization', authorise(user))
        .expect(200);

      expect(response.body).toEqual(placed.body);
    });

    it.each([UserRole.Operator, UserRole.Admin])(
      'an %s opens any order',
      async (role) => {
        const { user } = await createUser(dataSource);
        const { user: staff } = await createUser(dataSource, { role });
        const placed = await place(user, orderBody(shop)).expect(201);

        const response = await request(app.getHttpServer())
          .get(`${API}/orders/${placed.body.id}`)
          .set('Authorization', authorise(staff))
          .expect(200);

        expect(response.body.code).toBe(placed.body.code);
      },
    );

    it('another customer is told 403, not 404, and learns nothing about it', async () => {
      const { user } = await createUser(dataSource);
      const { user: stranger } = await createUser(dataSource);
      const placed = await place(user, orderBody(shop)).expect(201);

      const response = await request(app.getHttpServer())
        .get(`${API}/orders/${placed.body.id}`)
        .set('Authorization', authorise(stranger))
        .expect(403);

      expect(response.body.code).toBe('FORBIDDEN');
      expect(JSON.stringify(response.body)).not.toContain(placed.body.code);
    });

    it('an order that does not exist is 404', async () => {
      const { user } = await createUser(dataSource);

      const response = await request(app.getHttpServer())
        .get(`${API}/orders/00000000-0000-4000-8000-000000000000`)
        .set('Authorization', authorise(user))
        .expect(404);

      expect(response.body.code).toBe('ORDER_NOT_FOUND');
    });

    it('an id that is not an id is 400, not a database error', async () => {
      const { user } = await createUser(dataSource);

      await request(app.getHttpServer())
        .get(`${API}/orders/not-an-id`)
        .set('Authorization', authorise(user))
        .expect(400);
    });

    it('nobody who is not signed in opens one', async () => {
      await request(app.getHttpServer())
        .get(`${API}/orders/00000000-0000-4000-8000-000000000000`)
        .expect(401);
    });
  });

  describe('how many a customer can place', () => {
    const PLACED_RECENTLY = 10;

    /** Orders placed at `createdAt`, straight into the database: ten API calls would only test the throttle. */
    async function placeDirectly(
      user: { id: string },
      createdAt: string,
      count: number,
    ) {
      for (let i = 0; i < count; i++) {
        await createOrder(dataSource, user, shop.city, {
          createdAt: new Date(createdAt),
        });
      }
    }

    it('ten in an hour is the most: the eleventh is refused', async () => {
      const { user } = await createUser(dataSource);
      await placeDirectly(user, '2026-11-03T04:30:00Z', PLACED_RECENTLY);

      const response = await place(user, orderBody(shop)).expect(429);

      expect(response.body.code).toBe('TOO_MANY_REQUESTS');
      await expect(rowCounts()).resolves.toMatchObject({
        orders: PLACED_RECENTLY,
        outbox: 0,
      });
    });

    it('nine is still fine', async () => {
      const { user } = await createUser(dataSource);
      await placeDirectly(user, '2026-11-03T04:30:00Z', PLACED_RECENTLY - 1);

      await place(user, orderBody(shop)).expect(201);
    });

    it('an order from an hour ago or more no longer counts', async () => {
      const { user } = await createUser(dataSource);
      // Exactly one hour before the fake "now" of 05:00:00.
      await placeDirectly(user, '2026-11-03T04:00:00Z', PLACED_RECENTLY);

      await place(user, orderBody(shop)).expect(201);
    });

    it('is counted for each customer on their own', async () => {
      const { user: busy } = await createUser(dataSource);
      const { user: other } = await createUser(dataSource);
      await placeDirectly(busy, '2026-11-03T04:30:00Z', PLACED_RECENTLY);

      await place(other, orderBody(shop)).expect(201);
    });
  });
});
