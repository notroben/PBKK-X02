import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { MAX_PRICE } from '../src/common/utils/money';
import { FilesService } from '../src/files/files.service';
import { OutboxService } from '../src/mail/outbox.service';
import { UserRole, UserStatus } from '../src/users/user.entity';
import { accessTokenFor, API, bearer } from './helpers/auth';
import { countRows, resetDatabase } from './helpers/database';
import { createUser } from './helpers/factories';
import type { FakeClock } from './helpers/fake-clock';
import type { FakeMailTransport } from './helpers/fake-mail-transport';
import {
  jpegFile,
  pdfFile,
  placeOrder,
  pngFile,
  rejectPayment,
  resetStorage,
  storedFiles,
  uploadProof,
  webpFile,
} from './helpers/payments';
import { createShop, NOON_3_NOV, type Shop } from './helpers/shop';
import { createTestApp } from './helpers/test-app';

const MB = 1024 * 1024;

describe('Submitting a proof of payment (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let clock: FakeClock;
  let mail: FakeMailTransport;
  let resetThrottle: () => void;
  let shop: Shop;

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

  /** What one upload writes to: all of them must stay at zero when it is refused. */
  async function footprint() {
    return {
      payments: await countRows(dataSource, 'payments'),
      files: await countRows(dataSource, 'files'),
      outbox: await countRows(dataSource, 'email_outbox'),
      onDisk: (await storedFiles()).length,
    };
  }
  const nothingWritten = { payments: 0, files: 0, outbox: 1, onDisk: 0 };

  /** A customer with an order, ready to pay. The outbox holds the "order created" email already. */
  async function customerWithOrder(overrides: Record<string, unknown> = {}) {
    const { user } = await createUser(dataSource);
    const order = await placeOrder(app, user, shop, overrides);
    return { user, order };
  }

  describe('who may upload', () => {
    it('the customer whose order it is: 201, and the payment waits for staff', async () => {
      const { user, order } = await customerWithOrder();

      const response = await uploadProof(app, user, order.id).expect(201);

      expect(response.body).toEqual({
        id: expect.any(String),
        amount: 500_000,
        method: 'bank_transfer',
        status: 'pending',
        paidOn: '2026-11-03',
        hasProof: true,
        rejectReason: null,
        submittedAt: '2026-11-03T05:00:00.000Z',
        reviewedAt: null,
        voidedAt: null,
        voidReason: null,
      });
    });

    it('not someone who is not signed in', async () => {
      const { order } = await customerWithOrder();

      await request(app.getHttpServer())
        .post(`${API}/orders/${order.id}/payments`)
        .field('amount', '500000')
        .field('paidOn', '2026-11-03')
        .attach('proof', pngFile(), {
          filename: 'b.png',
          contentType: 'image/png',
        })
        .expect(401);
    });

    it.each([UserRole.Operator, UserRole.Admin])(
      'not an %s: the upload is the customer’s (staff record payments another way)',
      async (role) => {
        const { order } = await customerWithOrder();
        const { user: staff } = await createUser(dataSource, { role });

        await uploadProof(app, staff, order.id).expect(403);
      },
    );

    it('not another customer: 403, and nothing is written', async () => {
      const { order } = await customerWithOrder();
      const { user: stranger } = await createUser(dataSource);
      const before = await footprint();

      const response = await uploadProof(app, stranger, order.id).expect(403);

      expect(response.body.code).toBe('FORBIDDEN');
      expect(await footprint()).toEqual(before);
    });

    it('an order that does not exist: 404', async () => {
      const { user } = await createUser(dataSource);

      const response = await uploadProof(
        app,
        user,
        '00000000-0000-4000-8000-000000000000',
      ).expect(404);

      expect(response.body.code).toBe('ORDER_NOT_FOUND');
    });

    it('an id that is not a UUID: 400', async () => {
      const { user } = await createUser(dataSource);

      await uploadProof(app, user, 'not-a-uuid').expect(400);
    });
  });

  describe('what is recorded', () => {
    it('a pending payment, a file row and the file itself, and nothing on the order moves', async () => {
      const { user, order } = await customerWithOrder();

      const response = await uploadProof(
        app,
        user,
        order.id,
        {},
        {
          buffer: pngFile(3000),
          filename: 'transfer bca.png',
        },
      ).expect(201);

      const [payment] = await dataSource.query(
        `SELECT p.*, to_char(p.paid_on, 'YYYY-MM-DD') AS paid_day, f.mime_type, f.size_bytes, f.original_name, f.stored_name, f.uploaded_by
           FROM payments p JOIN files f ON f.id = p.proof_file_id`,
      );
      expect(payment).toMatchObject({
        id: response.body.id,
        order_id: order.id,
        method: 'bank_transfer',
        status: 'pending',
        paid_day: '2026-11-03',
        submitted_by: user.id,
        reviewed_by: null,
        reviewed_at: null,
        reject_reason: null,
        mime_type: 'image/png',
        size_bytes: 3000,
        original_name: 'transfer bca.png',
        uploaded_by: user.id,
      });
      expect(Number(payment.amount)).toBe(500_000);
      expect(await storedFiles()).toEqual([payment.stored_name]);

      const [row] = await dataSource.query(
        `SELECT status, amount_paid, holds_date FROM orders WHERE id = $1`,
        [order.id],
      );
      expect(row).toEqual({
        status: 'awaiting_payment',
        amount_paid: '0',
        holds_date: false,
      });
      expect(await countRows(dataSource, 'invoices')).toBe(1);
    });

    it('is not a payment yet: the date stays free for everyone', async () => {
      const { user, order } = await customerWithOrder();
      await uploadProof(app, user, order.id).expect(201);

      const month = await request(app.getHttpServer())
        .get(`${API}/locations/${shop.city.id}/availability?month=2026-12`)
        .expect(200);

      expect(
        month.body.find((day: { date: string }) => day.date === '2026-12-12'),
      ).toEqual({ date: '2026-12-12', state: 'available' });
    });

    it('shows on the order, in order, with no way to read someone else’s', async () => {
      const { user, order } = await customerWithOrder();
      await uploadProof(app, user, order.id, { amount: 300_000 }).expect(201);
      clock.advanceMs(60_000);
      await uploadProof(app, user, order.id, { amount: 200_000 }).expect(201);

      const response = await request(app.getHttpServer())
        .get(`${API}/orders/${order.id}`)
        .set('Authorization', bearer(accessTokenFor(app, user)))
        .expect(200);

      expect(
        response.body.payments.map((p: { amount: number }) => p.amount),
      ).toEqual([300_000, 200_000]);
    });

    it('stores the file under a name of its own making, whatever the client called it', async () => {
      const { user, order } = await customerWithOrder();

      await uploadProof(
        app,
        user,
        order.id,
        {},
        {
          buffer: pngFile(),
          filename: '../../../etc/passwd.png',
        },
      ).expect(201);

      const files = await storedFiles();
      expect(files).toHaveLength(1);
      expect(files[0]).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$/,
      );
      const [{ original_name }] = await dataSource.query(
        `SELECT original_name FROM files`,
      );
      // The upload library already cuts a path off a file name; either way it is only for display.
      expect(original_name).toBe('passwd.png');
    });

    it('two uploads of the same file are two files with two names', async () => {
      const { user, order } = await customerWithOrder();

      await uploadProof(app, user, order.id, { amount: 100_000 }).expect(201);
      await uploadProof(app, user, order.id, { amount: 100_000 }).expect(201);

      const files = await storedFiles();
      expect(files).toHaveLength(2);
      expect(new Set(files).size).toBe(2);
    });

    it('takes the type from the bytes: a PNG called proof.pdf is a PNG', async () => {
      const { user, order } = await customerWithOrder();

      await uploadProof(
        app,
        user,
        order.id,
        {},
        {
          buffer: pngFile(),
          filename: 'proof.pdf',
          contentType: 'application/pdf',
        },
      ).expect(201);

      const [{ mime_type, stored_name }] = await dataSource.query(
        `SELECT mime_type, stored_name FROM files`,
      );
      expect(mime_type).toBe('image/png');
      expect(stored_name.endsWith('.png')).toBe(true);
    });

    it('accepts the amount as text, as a form sends it', async () => {
      const { user, order } = await customerWithOrder();

      const response = await uploadProof(app, user, order.id, {
        amount: '500000',
      }).expect(201);

      expect(response.body.amount).toBe(500_000);
    });
  });

  describe('the file', () => {
    it.each([
      ['a PNG', () => pngFile(), 'image/png', 'png'],
      ['a JPEG', () => jpegFile(), 'image/jpeg', 'jpg'],
      ['a WebP image', () => webpFile(), 'image/webp', 'webp'],
      ['a PDF', () => pdfFile(), 'application/pdf', 'pdf'],
    ])('accepts %s', async (_name, make, mime, extension) => {
      const { user, order } = await customerWithOrder();

      await uploadProof(app, user, order.id, {}, { buffer: make() }).expect(
        201,
      );

      const [{ mime_type, stored_name }] = await dataSource.query(
        `SELECT mime_type, stored_name FROM files`,
      );
      expect(mime_type).toBe(mime);
      expect(stored_name.endsWith(`.${extension}`)).toBe(true);
    });

    it.each([
      [
        'a text file called proof.png',
        Buffer.from('bukan gambar sama sekali'),
        'proof.png',
        'image/png',
      ],
      [
        'an HTML page',
        Buffer.from('<!doctype html><script>alert(1)</script>'),
        'proof.html',
        'text/html',
      ],
      [
        'an SVG',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
        'proof.svg',
        'image/svg+xml',
      ],
      ['a GIF', Buffer.from('GIF89a\u0001\u0000'), 'proof.gif', 'image/gif'],
      [
        'a program',
        Buffer.from('MZ\u0090\u0000\u0003'),
        'proof.exe',
        'application/octet-stream',
      ],
      ['an empty file', Buffer.alloc(0), 'proof.png', 'image/png'],
    ])(
      'refuses %s with 400 INVALID_FILE_TYPE, and writes nothing',
      async (_name, buffer, filename, contentType) => {
        const { user, order } = await customerWithOrder();

        const response = await uploadProof(
          app,
          user,
          order.id,
          {},
          {
            buffer,
            filename,
            contentType,
          },
        ).expect(400);

        expect(response.body.code).toBe('INVALID_FILE_TYPE');
        expect(await footprint()).toEqual(nothingWritten);
      },
    );

    it('refuses a request with no file: 400 FILE_REQUIRED', async () => {
      const { user, order } = await customerWithOrder();

      const response = await uploadProof(app, user, order.id, {}, null).expect(
        400,
      );

      expect(response.body.code).toBe('FILE_REQUIRED');
      expect(await footprint()).toEqual(nothingWritten);
    });

    it('refuses a file sent under another name', async () => {
      const { user, order } = await customerWithOrder();

      await request(app.getHttpServer())
        .post(`${API}/orders/${order.id}/payments`)
        .set('Authorization', bearer(accessTokenFor(app, user)))
        .field('amount', '500000')
        .field('paidOn', '2026-11-03')
        .attach('document', pngFile(), {
          filename: 'b.png',
          contentType: 'image/png',
        })
        .expect(400);

      expect(await footprint()).toEqual(nothingWritten);
    });

    it('refuses two files at once', async () => {
      const { user, order } = await customerWithOrder();

      await request(app.getHttpServer())
        .post(`${API}/orders/${order.id}/payments`)
        .set('Authorization', bearer(accessTokenFor(app, user)))
        .field('amount', '500000')
        .field('paidOn', '2026-11-03')
        .attach('proof', pngFile(), {
          filename: 'a.png',
          contentType: 'image/png',
        })
        .attach('proof', pngFile(), {
          filename: 'b.png',
          contentType: 'image/png',
        })
        .expect(400);

      expect(await footprint()).toEqual(nothingWritten);
    });

    it('accepts a file of exactly 5 MB', async () => {
      const { user, order } = await customerWithOrder();

      await uploadProof(
        app,
        user,
        order.id,
        {},
        { buffer: pngFile(5 * MB) },
      ).expect(201);
    });

    it('refuses a file one byte over 5 MB: 413, and writes nothing', async () => {
      const { user, order } = await customerWithOrder();

      const response = await uploadProof(
        app,
        user,
        order.id,
        {},
        {
          buffer: pngFile(5 * MB + 1),
        },
      ).expect(413);

      expect(response.body.code).toBe('PAYLOAD_TOO_LARGE');
      expect(await footprint()).toEqual(nothingWritten);
    });
  });

  describe('the fields', () => {
    it.each(['amount', 'paidOn'])(
      'a missing %s is a 400 that names it',
      async (field) => {
        const { user, order } = await customerWithOrder();
        // `uploadProof` merges in the defaults, so send the request by hand without that one field.
        let upload = request(app.getHttpServer())
          .post(`${API}/orders/${order.id}/payments`)
          .set('Authorization', bearer(accessTokenFor(app, user)))
          .attach('proof', pngFile(), {
            filename: 'b.png',
            contentType: 'image/png',
          });
        if (field !== 'amount') upload = upload.field('amount', '500000');
        if (field !== 'paidOn') upload = upload.field('paidOn', '2026-11-03');

        const response = await upload.expect(400);

        expect(response.body.code).toBe('VALIDATION_FAILED');
        expect(response.body.details).toEqual(
          expect.arrayContaining([expect.objectContaining({ field })]),
        );
      },
    );

    it.each([
      ['zero', '0'],
      ['negative', '-5'],
      ['a fraction', '1.5'],
      ['words', 'lima ratus ribu'],
      ['scientific notation', '1e3'],
      ['a hexadecimal number', '0x10'],
      ['empty', ''],
      ['a space', ' '],
      ['more than any price', String(MAX_PRICE + 1)],
    ])('an amount that is %s is refused', async (_name, amount) => {
      const { user, order } = await customerWithOrder();

      const response = await uploadProof(app, user, order.id, {
        amount,
      }).expect(400);

      expect(response.body.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field: 'amount' })]),
      );
      expect(await footprint()).toEqual(nothingWritten);
    });

    it.each([
      ['a date that does not exist', '2026-02-30'],
      ['words', 'kemarin'],
      ['the wrong order of parts', '03-11-2026'],
      ['empty', ''],
    ])('a payment day that is %s is refused', async (_name, paidOn) => {
      const { user, order } = await customerWithOrder();

      const response = await uploadProof(app, user, order.id, {
        paidOn,
      }).expect(400);

      expect(response.body.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field: 'paidOn' })]),
      );
    });

    it.each([
      ['status', 'settled'],
      ['method', 'cash'],
      ['orderId', '00000000-0000-4000-8000-000000000000'],
      ['amountPaid', '1400000'],
      ['submittedBy', '00000000-0000-4000-8000-000000000000'],
      ['reviewedBy', '00000000-0000-4000-8000-000000000000'],
    ])('a client cannot send "%s": UNKNOWN_FIELD', async (field, value) => {
      const { user, order } = await customerWithOrder();

      const response = await uploadProof(app, user, order.id, {
        [field]: value,
      }).expect(400);

      expect(response.body.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field, code: 'UNKNOWN_FIELD' }),
        ]),
      );
      expect(await footprint()).toEqual(nothingWritten);
    });
  });

  describe('the rules of paying', () => {
    it('refuses more than is still owed: 422 AMOUNT_EXCEEDS_BALANCE, with the balance', async () => {
      const { user, order } = await customerWithOrder();

      const response = await uploadProof(app, user, order.id, {
        amount: order.total + 1,
      }).expect(422);

      expect(response.body).toMatchObject({
        code: 'AMOUNT_EXCEEDS_BALANCE',
        details: { balance: order.total },
      });
      expect(await footprint()).toEqual(nothingWritten);
    });

    it('accepts exactly what is owed', async () => {
      const { user, order } = await customerWithOrder();

      await uploadProof(app, user, order.id, { amount: order.total }).expect(
        201,
      );
    });

    it('counts only what was paid, so a part-paid order may be paid up to its balance and no more', async () => {
      const { user, order } = await customerWithOrder();
      await dataSource.query(
        `UPDATE orders SET status = 'partially_paid', amount_paid = 1000000 WHERE id = $1`,
        [order.id],
      );

      await uploadProof(app, user, order.id, { amount: 400_001 }).expect(422);
      await uploadProof(app, user, order.id, { amount: 400_000 }).expect(201);
    });

    it('refuses a payment day in the future (Jakarta’s days), and accepts today', async () => {
      const { user, order } = await customerWithOrder();

      const tomorrow = await uploadProof(app, user, order.id, {
        paidOn: '2026-11-04',
      }).expect(422);
      expect(tomorrow.body.code).toBe('PAID_ON_IN_FUTURE');

      await uploadProof(app, user, order.id, { paidOn: '2026-11-03' }).expect(
        201,
      );
    });

    it('refuses a payment day before the order existed, and accepts the day it was placed', async () => {
      const { user, order } = await customerWithOrder();
      clock.advanceMs(2 * 24 * 60 * 60 * 1000); // 5 November, noon

      const before = await uploadProof(app, user, order.id, {
        paidOn: '2026-11-02',
      }).expect(422);
      expect(before.body.code).toBe('PAID_ON_BEFORE_ORDER');

      await uploadProof(app, user, order.id, { paidOn: '2026-11-03' }).expect(
        201,
      );
    });

    it('judges "the day the order was placed" in Jakarta, not in UTC', async () => {
      // 00:30 on 4 November in Jakarta is still 3 November in UTC.
      clock.set('2026-11-03T17:30:00Z');
      const { user, order } = await customerWithOrder();

      const utcDay = await uploadProof(app, user, order.id, {
        paidOn: '2026-11-03',
      }).expect(422);
      expect(utcDay.body.code).toBe('PAID_ON_BEFORE_ORDER');

      await uploadProof(app, user, order.id, { paidOn: '2026-11-04' }).expect(
        201,
      );
    });

    it.each([
      [
        'cancelled',
        `UPDATE orders SET status = 'cancelled', cancelled_at = now() WHERE id = $1`,
      ],
      ['expired', `UPDATE orders SET status = 'expired' WHERE id = $1`],
      [
        'paid in full',
        `UPDATE orders SET status = 'paid', amount_paid = total WHERE id = $1`,
      ],
    ])(
      'an order that is %s cannot be paid: 409 ORDER_NOT_PAYABLE',
      async (_name, change) => {
        const { user, order } = await customerWithOrder();
        await dataSource.query(change, [order.id]);

        const response = await uploadProof(app, user, order.id).expect(409);

        expect(response.body.code).toBe('ORDER_NOT_PAYABLE');
        expect(await countRows(dataSource, 'payments')).toBe(0);
      },
    );
  });

  describe('limits against abuse', () => {
    it('at most three proofs of one order wait at once (MAX_PENDING_PROOFS_PER_ORDER)', async () => {
      const { user, order } = await customerWithOrder();
      for (let i = 0; i < 3; i++) {
        await uploadProof(app, user, order.id, { amount: 100_000 }).expect(201);
      }

      const response = await uploadProof(app, user, order.id, {
        amount: 100_000,
      }).expect(409);

      expect(response.body).toMatchObject({
        code: 'TOO_MANY_PENDING_PROOFS',
        details: { limit: 3 },
      });
      expect(await countRows(dataSource, 'payments')).toBe(3);
      expect(await storedFiles()).toHaveLength(3); // the refused one left no file behind
    });

    it('a decided proof no longer counts as waiting', async () => {
      const { user, order } = await customerWithOrder();
      const { user: staff } = await createUser(dataSource, {
        role: UserRole.Operator,
      });
      const ids: string[] = [];
      for (let i = 0; i < 3; i++) {
        const made = await uploadProof(app, user, order.id, {
          amount: 100_000,
        }).expect(201);
        ids.push(made.body.id);
      }
      await uploadProof(app, user, order.id, { amount: 100_000 }).expect(409);

      await rejectPayment(app, staff, ids[0]).expect(200);

      await uploadProof(app, user, order.id, { amount: 100_000 }).expect(201);
    });

    it('four proofs sent at the same moment: three are kept, one is refused (the order is locked while it counts)', async () => {
      const { user, order } = await customerWithOrder();

      const results = await Promise.all(
        [1, 2, 3, 4].map(() =>
          uploadProof(app, user, order.id, { amount: 100_000 }),
        ),
      );

      expect(results.map((r) => r.status).sort()).toEqual([201, 201, 201, 409]);
      expect(await countRows(dataSource, 'payments')).toBe(3);
      expect(await storedFiles()).toHaveLength(3);
    });

    it('ten uploads an hour per customer, counted in the database: the eleventh is 429', async () => {
      const { user } = await createUser(dataSource);
      const orders = [
        await placeOrder(app, user, shop),
        await placeOrder(app, user, shop),
        await placeOrder(app, user, shop),
        await placeOrder(app, user, shop),
      ];
      // Three proofs may wait on one order, so spread ten over four.
      const targets = [0, 0, 0, 1, 1, 1, 2, 2, 2, 3];
      for (const index of targets) {
        await uploadProof(app, user, orders[index].id, {
          amount: 10_000,
        }).expect(201);
      }

      const response = await uploadProof(app, user, orders[3].id, {
        amount: 10_000,
      }).expect(429);

      expect(response.body.code).toBe('TOO_MANY_REQUESTS');
      expect(await countRows(dataSource, 'payments')).toBe(10);
    });

    it('the hour passes, and the customer may upload again; another customer was never affected', async () => {
      const { user } = await createUser(dataSource);
      const { user: other } = await createUser(dataSource);
      const orders = [
        await placeOrder(app, user, shop),
        await placeOrder(app, user, shop),
        await placeOrder(app, user, shop),
        await placeOrder(app, user, shop),
      ];
      const otherOrder = await placeOrder(app, other, shop, {
        eventDate: '2026-12-13',
      });
      for (const index of [0, 0, 0, 1, 1, 1, 2, 2, 2, 3]) {
        await uploadProof(app, user, orders[index].id, {
          amount: 10_000,
        }).expect(201);
      }
      await uploadProof(app, user, orders[3].id, { amount: 10_000 }).expect(
        429,
      );

      await uploadProof(app, other, otherOrder.id, { amount: 10_000 }).expect(
        201,
      );
      clock.advanceMs(60 * 60 * 1000 + 1000);

      await uploadProof(app, user, orders[3].id, { amount: 10_000 }).expect(
        201,
      );
    });
  });

  describe('telling the staff', () => {
    it('queues one email for each active operator and admin, and for nobody else', async () => {
      const { user, order } = await customerWithOrder();
      const { user: operator } = await createUser(dataSource, {
        role: UserRole.Operator,
        email: 'operator@fotompel.test',
      });
      const { user: admin } = await createUser(dataSource, {
        role: UserRole.Admin,
        email: 'admin@fotompel.test',
      });
      await createUser(dataSource, {
        role: UserRole.Operator,
        email: 'gone@fotompel.test',
        status: UserStatus.Disabled,
      });
      await dataSource.query(`DELETE FROM email_outbox`); // forget the "order created" email

      const response = await uploadProof(app, user, order.id).expect(201);

      const rows = await dataSource.query(
        `SELECT to_email, template, dedupe_key, payload FROM email_outbox ORDER BY to_email`,
      );
      expect(rows.map((r: { to_email: string }) => r.to_email)).toEqual([
        'admin@fotompel.test',
        'operator@fotompel.test',
      ]);
      expect(rows[0]).toMatchObject({
        template: 'proof-submitted',
        dedupe_key: `proof-submitted:${response.body.id}:${admin.id}`,
      });
      expect(rows[1].dedupe_key).toBe(
        `proof-submitted:${response.body.id}:${operator.id}`,
      );
      expect(rows[0].payload).toEqual({
        queueUrl: 'http://localhost:5173/staf/pembayaran',
        orderCode: order.code,
        customerName: 'Budi Santoso',
        amount: 500_000,
        paidOn: '2026-11-03',
        eventDate: '2026-12-12',
        city: 'Surabaya',
      });
    });

    it('the email says what staff need to open the queue', async () => {
      const { user, order } = await customerWithOrder();
      await createUser(dataSource, {
        role: UserRole.Operator,
        email: 'operator@fotompel.test',
      });
      await uploadProof(app, user, order.id, { amount: 750_000 }).expect(201);

      await app.get(OutboxService).processDue();

      const email = mail.sent.find((m) => m.to === 'operator@fotompel.test');
      expect(email?.subject).toBe(`Bukti pembayaran baru untuk ${order.code}`);
      // `\s` also matches the non-breaking space the rupiah formatter writes after "Rp".
      expect(email?.text).toMatch(/Rp\s750\.000/);
      expect(email?.text).toContain('Budi Santoso');
      expect(email?.text).toContain('http://localhost:5173/staf/pembayaran');
      expect(email?.html).toContain('Buka antrean verifikasi');
    });

    it('with no staff at all the upload still works', async () => {
      const { user, order } = await customerWithOrder();

      await uploadProof(app, user, order.id).expect(201);

      const staffMail = await dataSource.query(
        `SELECT 1 FROM email_outbox WHERE template = 'proof-submitted'`,
      );
      expect(staffMail).toEqual([]);
    });
  });

  describe('all or nothing', () => {
    it('if the file cannot be recorded, the bytes just written are taken off the disk again', async () => {
      const { user } = await createUser(dataSource);
      // A transaction whose insert fails, as a database that has gone away would.
      const brokenManager = {
        create: (_entity: unknown, values: unknown) => values,
        save: () => Promise.reject(new Error('the database went away')),
      };

      await expect(
        app
          .get(FilesService)
          .savePrivate(
            brokenManager as never,
            { buffer: pngFile(), originalName: 'bukti.png' },
            user.id,
          ),
      ).rejects.toThrow('the database went away');

      expect(await storedFiles()).toEqual([]);
    });

    it('if the email cannot be queued, there is no payment, no file row and no file on disk', async () => {
      const { user, order } = await customerWithOrder();
      await createUser(dataSource, { role: UserRole.Operator });
      const before = await footprint();
      const enqueue = jest
        .spyOn(OutboxService.prototype, 'enqueue')
        .mockRejectedValueOnce(new Error('the outbox is broken'));

      try {
        await uploadProof(app, user, order.id).expect(500);
      } finally {
        enqueue.mockRestore();
      }

      expect(await footprint()).toEqual(before);
      expect(await storedFiles()).toEqual([]);
    });
  });
});
