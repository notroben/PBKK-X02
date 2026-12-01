import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import type { Location } from '../src/locations/location.entity';
import type { Order } from '../src/orders/order.entity';
import type { User } from '../src/users/user.entity';
import { countRows, resetDatabase } from './helpers/database';
import { createLocation, createOrder, createUser } from './helpers/factories';
import { createTestApp } from './helpers/test-app';

/**
 * The application checks every rule of a payment, and these tests do not trust it: they write rows
 * directly, with the API out of the way, and the database must refuse every one that breaks a rule
 * (design §4.4). It is why a bug cannot put money on an order that disagrees with its status.
 */
describe('What the database refuses about payments, files and invoices (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let customer: User;
  let staff: User;
  let city: Location;
  let order: Order;

  /** Inserts a payment with plain SQL. Each test changes the columns it is about. */
  async function insertPayment(columns: Record<string, unknown> = {}) {
    const row: Record<string, unknown> = {
      order_id: order.id,
      amount: 500_000,
      status: 'pending',
      paid_on: '2026-11-03',
      submitted_by: customer.id,
      ...columns,
    };
    const names = Object.keys(row);
    const [inserted] = await dataSource.query<{ id: string }[]>(
      `INSERT INTO payments (${names.join(', ')}) VALUES (${names.map((_n, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
      Object.values(row),
    );
    return inserted.id;
  }

  async function insertFile(columns: Record<string, unknown> = {}) {
    const row: Record<string, unknown> = {
      stored_name: `${Math.random().toString(16).slice(2)}.png`,
      original_name: 'bukti.png',
      mime_type: 'image/png',
      size_bytes: 1234,
      uploaded_by: customer.id,
      ...columns,
    };
    const names = Object.keys(row);
    const [inserted] = await dataSource.query<{ id: string }[]>(
      `INSERT INTO files (${names.join(', ')}) VALUES (${names.map((_n, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
      Object.values(row),
    );
    return inserted.id;
  }

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(dataSource);
    ({ user: customer } = await createUser(dataSource));
    ({ user: staff } = await createUser(dataSource, {
      role: 'operator' as never,
    }));
    city = await createLocation(dataSource);
    order = await createOrder(dataSource, customer, city);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('a payment', () => {
    it('a normal pending payment is accepted', async () => {
      await expect(insertPayment()).resolves.toEqual(expect.any(String));
    });

    it.each([0, -1, -500_000])('an amount of %i is refused', async (amount) => {
      await expect(insertPayment({ amount })).rejects.toThrow(
        'payments_amount_chk',
      );
    });

    it('a status that does not exist is refused', async () => {
      await expect(insertPayment({ status: 'lost' })).rejects.toThrow(
        'payment_status',
      );
    });

    it('a method that does not exist is refused', async () => {
      await expect(insertPayment({ method: 'bitcoin' })).rejects.toThrow(
        'payment_method',
      );
    });

    describe('nobody has reviewed a payment exactly while it is pending', () => {
      it('a pending payment with a review time is refused', async () => {
        await expect(
          insertPayment({ reviewed_at: new Date(), reviewed_by: staff.id }),
        ).rejects.toThrow('payments_reviewed_chk');
      });

      it.each(['settled', 'rejected'])(
        'a %s payment that nobody reviewed is refused',
        async (status) => {
          // A rejected one also needs its reason, so the review rule is the first to be named only when the reason is there.
          await expect(
            insertPayment({
              status,
              reject_reason: status === 'rejected' ? 'buram' : null,
            }),
          ).rejects.toThrow('payments_reviewed_chk');
        },
      );

      it('a reviewer without a review time (or the other way round) is refused', async () => {
        await expect(insertPayment({ reviewed_by: staff.id })).rejects.toThrow(
          'payments_reviewer_chk',
        );
        await expect(
          insertPayment({ status: 'settled', reviewed_at: new Date() }),
        ).rejects.toThrow('payments_reviewer_chk');
      });

      it('a settled payment with its reviewer and time is accepted', async () => {
        await expect(
          insertPayment({
            status: 'settled',
            reviewed_at: new Date(),
            reviewed_by: staff.id,
          }),
        ).resolves.toEqual(expect.any(String));
      });
    });

    describe('a reason is written exactly when a payment was rejected', () => {
      it('a rejected payment with no reason is refused', async () => {
        await expect(
          insertPayment({
            status: 'rejected',
            reviewed_at: new Date(),
            reviewed_by: staff.id,
          }),
        ).rejects.toThrow('payments_reject_reason_chk');
      });

      it('a payment that was not rejected cannot carry a reason', async () => {
        await expect(insertPayment({ reject_reason: 'buram' })).rejects.toThrow(
          'payments_reject_reason_chk',
        );
      });

      it('a rejected payment with its reason is accepted', async () => {
        await expect(
          insertPayment({
            status: 'rejected',
            reviewed_at: new Date(),
            reviewed_by: staff.id,
            reject_reason: 'buram',
          }),
        ).resolves.toEqual(expect.any(String));
      });
    });

    describe('who, when and why are written exactly when a payment is voided', () => {
      /** A voided payment as the application writes it. Each test takes one thing away. */
      const voided = (columns: Record<string, unknown> = {}) =>
        insertPayment({
          status: 'voided',
          reviewed_at: new Date(),
          reviewed_by: staff.id,
          voided_at: new Date(),
          voided_by: staff.id,
          void_reason: 'salah catat',
          ...columns,
        });

      it('a voided payment with all three is accepted', async () => {
        await expect(voided()).resolves.toEqual(expect.any(String));
      });

      it('a voided payment with no time of voiding is refused', async () => {
        await expect(
          voided({ voided_at: null, voided_by: null, void_reason: null }),
        ).rejects.toThrow('payments_voided_chk');
      });

      it('a payment that is not voided cannot carry a time of voiding', async () => {
        await expect(voided({ status: 'settled' })).rejects.toThrow(
          'payments_voided_chk',
        );
      });

      it('a voider is written exactly with the time', async () => {
        await expect(voided({ voided_by: null })).rejects.toThrow(
          'payments_voider_chk',
        );
      });

      it('a reason is written exactly with the time', async () => {
        await expect(voided({ void_reason: null })).rejects.toThrow(
          'payments_void_reason_chk',
        );
      });

      it('the voider must be someone who exists', async () => {
        await expect(
          voided({ voided_by: '00000000-0000-4000-8000-000000000000' }),
        ).rejects.toThrow('foreign key');
      });
    });

    describe('its links', () => {
      it('it must be for an order that exists', async () => {
        await expect(
          insertPayment({ order_id: '00000000-0000-4000-8000-000000000000' }),
        ).rejects.toThrow('foreign key');
      });

      it('it must have been submitted by someone who exists', async () => {
        await expect(
          insertPayment({
            submitted_by: '00000000-0000-4000-8000-000000000000',
          }),
        ).rejects.toThrow('foreign key');
      });

      it('its proof must be a file that exists', async () => {
        await expect(
          insertPayment({
            proof_file_id: '00000000-0000-4000-8000-000000000000',
          }),
        ).rejects.toThrow('foreign key');
      });

      it('an order with payments cannot be deleted: they are the record of the money', async () => {
        await insertPayment();
        await dataSource.query(`DELETE FROM order_items WHERE order_id = $1`, [
          order.id,
        ]);

        await expect(
          dataSource.query(`DELETE FROM orders WHERE id = $1`, [order.id]),
        ).rejects.toThrow(/foreign key/);
      });

      it('an account that submitted a payment cannot be deleted', async () => {
        await insertPayment();

        await expect(
          dataSource.query(`DELETE FROM users WHERE id = $1`, [customer.id]),
        ).rejects.toThrow(/foreign key/);
      });

      it('a file that is some payment’s proof cannot be deleted', async () => {
        const file = await insertFile();
        await insertPayment({ proof_file_id: file });

        await expect(
          dataSource.query(`DELETE FROM files WHERE id = $1`, [file]),
        ).rejects.toThrow(/foreign key/);
      });
    });
  });

  describe('an uploaded file', () => {
    it('a normal file is accepted', async () => {
      await expect(insertFile()).resolves.toEqual(expect.any(String));
    });

    it.each([0, -1])('a size of %i bytes is refused', async (size) => {
      await expect(insertFile({ size_bytes: size })).rejects.toThrow(
        'files_size_chk',
      );
    });

    it('two files cannot share a stored name', async () => {
      await insertFile({ stored_name: 'same.png' });

      await expect(insertFile({ stored_name: 'same.png' })).rejects.toThrow(
        'files_stored_name_uq',
      );
    });

    it('it must have been uploaded by someone who exists', async () => {
      await expect(
        insertFile({ uploaded_by: '00000000-0000-4000-8000-000000000000' }),
      ).rejects.toThrow('foreign key');
    });
  });

  describe('the invoice of a payment', () => {
    const invoice = (columns: Record<string, unknown>) => {
      const row: Record<string, unknown> = {
        order_id: order.id,
        number: `FM/2026/0001/${Math.random().toString(16).slice(2, 6)}`,
        snapshot: '{}',
        ...columns,
      };
      const names = Object.keys(row);
      return dataSource.query(
        `INSERT INTO invoices (${names.join(', ')}) VALUES (${names.map((_n, i) => `$${i + 1}`).join(', ')})`,
        Object.values(row),
      );
    };

    it('a new invoice is issued, not void', async () => {
      await invoice({ seq: 1 });

      const [row] = await dataSource.query<{ status: string }[]>(
        `SELECT status FROM invoices`,
      );
      expect(row.status).toBe('issued');
    });

    it('a void invoice needs a reason, and only a void one has one', async () => {
      await expect(invoice({ seq: 1, status: 'void' })).rejects.toThrow(
        'invoices_void_chk',
      );
      await expect(
        invoice({ seq: 1, void_reason: 'tanpa status' }),
      ).rejects.toThrow('invoices_void_chk');
      await expect(
        invoice({ seq: 1, status: 'void', void_reason: 'salah' }),
      ).resolves.toBeDefined();
    });

    it('a payment has at most one invoice', async () => {
      const payment = await insertPayment({
        status: 'settled',
        reviewed_at: new Date(),
        reviewed_by: staff.id,
      });
      await invoice({ seq: 2, payment_id: payment });

      await expect(invoice({ seq: 3, payment_id: payment })).rejects.toThrow(
        'invoices_payment_uq',
      );
    });

    it('only the opening bill has no payment, and it is number 1', async () => {
      await expect(invoice({ seq: 2 })).rejects.toThrow('invoices_payment_chk');
    });

    it('an invoice of a payment cannot be number 1, which is the opening bill’s', async () => {
      const payment = await insertPayment({
        status: 'settled',
        reviewed_at: new Date(),
        reviewed_by: staff.id,
      });

      await expect(invoice({ seq: 1, payment_id: payment })).rejects.toThrow(
        'invoices_payment_chk',
      );
    });

    it('it must be for a payment that exists', async () => {
      await expect(
        invoice({ seq: 2, payment_id: '00000000-0000-4000-8000-000000000000' }),
      ).rejects.toThrow('foreign key');
    });

    it('a payment that has an invoice cannot be deleted', async () => {
      const payment = await insertPayment({
        status: 'settled',
        reviewed_at: new Date(),
        reviewed_by: staff.id,
      });
      await invoice({ seq: 2, payment_id: payment });

      await expect(
        dataSource.query(`DELETE FROM payments WHERE id = $1`, [payment]),
      ).rejects.toThrow(/foreign key/);
    });
  });

  describe('the status of an order agrees with its money', () => {
    const set = (assignments: string) =>
      dataSource.query(`UPDATE orders SET ${assignments} WHERE id = $1`, [
        order.id,
      ]);

    it('an order cannot be paid without having paid its total', async () => {
      await expect(
        set(`status = 'paid', amount_paid = 1399999`),
      ).rejects.toThrow('orders_paid_chk');
      await expect(set(`status = 'paid', amount_paid = 0`)).rejects.toThrow(
        'orders_paid_chk',
      );
    });

    it('an order that has paid its total can be paid', async () => {
      await expect(
        set(`status = 'paid', amount_paid = 1400000`),
      ).resolves.toBeDefined();
    });

    it('an order cannot be partly paid with nothing paid, or with everything paid', async () => {
      await expect(
        set(`status = 'partially_paid', amount_paid = 0`),
      ).rejects.toThrow('orders_partially_paid_chk');
      await expect(
        set(`status = 'partially_paid', amount_paid = 1400000`),
      ).rejects.toThrow('orders_partially_paid_chk');
    });

    it('an order that has paid something, but not everything, can be partly paid', async () => {
      await expect(
        set(`status = 'partially_paid', amount_paid = 1`),
      ).resolves.toBeDefined();
      await expect(
        set(`status = 'partially_paid', amount_paid = 1399999`),
      ).resolves.toBeDefined();
    });

    it('a cancelled order may keep the money it had received (there are no refunds)', async () => {
      await expect(
        set(`status = 'cancelled', cancelled_at = now(), amount_paid = 500000`),
      ).resolves.toBeDefined();
    });
  });

  it('writing nothing leaves nothing behind', async () => {
    expect(await countRows(dataSource, 'payments')).toBe(0);
    expect(await countRows(dataSource, 'files')).toBe(0);
  });
});
