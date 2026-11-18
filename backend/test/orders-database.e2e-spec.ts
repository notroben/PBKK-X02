import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { Invoice } from '../src/invoices/invoice.entity';
import { OrderItem } from '../src/orders/order-item.entity';
import { Order, OrderStatus } from '../src/orders/order.entity';
import { Location } from '../src/locations/location.entity';
import { User } from '../src/users/user.entity';
import { countRows, resetDatabase } from './helpers/database';
import {
  createLocation,
  createOrder,
  createUser,
  type OrderOverrides,
} from './helpers/factories';
import { createTestApp } from './helpers/test-app';

/**
 * The application checks everything an order must satisfy, and these tests do not trust it: they
 * write rows directly, with the API out of the way, and the database must refuse every one that
 * breaks a rule (design §4.4). It is the reason a bug cannot corrupt the money.
 */
describe('What the database refuses about orders (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let customer: User;
  let city: Location;

  const make = (overrides: OrderOverrides = {}) =>
    createOrder(dataSource, customer, city, overrides);

  /** Changes one column of an order with plain SQL, as a buggy query would. */
  const update = (orderId: string, assignments: string) =>
    dataSource.query(`UPDATE orders SET ${assignments} WHERE id = $1`, [
      orderId,
    ]);

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(dataSource);
    ({ user: customer } = await createUser(dataSource));
    city = await createLocation(dataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('the money of an order', () => {
    it('a negative total is refused', async () => {
      // It breaks three rules at once (the total, the deposit and the amount paid are all bounded
      // by it), and PostgreSQL reports whichever it checks first; any of the three is the point.
      await expect(make({ total: -1, dpRequired: 0 })).rejects.toThrow(
        /orders_(total|dp_required|amount_paid)_chk/,
      );
    });

    it('a deposit larger than the total is refused', async () => {
      await expect(
        make({ total: 400_000, dpRequired: 500_000 }),
      ).rejects.toThrow('orders_dp_required_chk');
    });

    it('a negative deposit is refused', async () => {
      await expect(make({ dpRequired: -1 })).rejects.toThrow(
        'orders_dp_required_chk',
      );
    });

    it('more paid than the order costs is refused', async () => {
      await expect(
        make({ total: 1_000_000, amountPaid: 1_000_001 }),
      ).rejects.toThrow('orders_amount_paid_chk');
    });

    it('a negative amount paid is refused', async () => {
      await expect(make({ amountPaid: -1 })).rejects.toThrow(
        'orders_amount_paid_chk',
      );
    });

    it('paying exactly the total is fine, and so is a free order', async () => {
      await make({ total: 1_000_000, amountPaid: 1_000_000 });
      await make({ total: 0, dpRequired: 0 });
    });
  });

  describe('holding a day', () => {
    it('an order that has paid too little cannot hold its day', async () => {
      await expect(
        make({ holdsDate: true, amountPaid: 499_999, dpRequired: 500_000 }),
      ).rejects.toThrow('orders_holds_date_chk');
    });

    it('and one that has paid exactly the deposit can', async () => {
      await make({ holdsDate: true, amountPaid: 500_000, dpRequired: 500_000 });
    });

    it('an unpaid order cannot be switched to holding a day by a stray update', async () => {
      const order = await make();

      await expect(update(order.id, 'holds_date = true')).rejects.toThrow(
        'orders_holds_date_chk',
      );
    });

    it('nor can the money be taken away from an order that holds one', async () => {
      const order = await make({
        holdsDate: true,
        amountPaid: 500_000,
        dpRequired: 500_000,
      });

      await expect(update(order.id, 'amount_paid = 0')).rejects.toThrow(
        'orders_holds_date_chk',
      );
    });
  });

  describe('a deposit and its balance date go together', () => {
    it('a deposit order with no balance date is refused', async () => {
      await expect(
        dataSource
          .getRepository(Order)
          .update((await make()).id, { paymentChoice: 'dp' }),
      ).rejects.toThrow('orders_balance_due_chk');
    });

    it('a full-payment order with a balance date is refused', async () => {
      const order = await make();

      await expect(
        update(order.id, `balance_due_by = '2026-12-09'`),
      ).rejects.toThrow('orders_balance_due_chk');
    });

    it('a deposit order with its date is fine', async () => {
      await make({ paymentChoice: 'dp' });
    });
  });

  describe('being cancelled', () => {
    it('a cancelled order needs the moment it was cancelled', async () => {
      const order = await make();

      await expect(update(order.id, `status = 'cancelled'`)).rejects.toThrow(
        'orders_cancelled_chk',
      );
    });

    it('a cancellation time on an order that is not cancelled is refused too', async () => {
      const order = await make();

      await expect(update(order.id, `cancelled_at = now()`)).rejects.toThrow(
        'orders_cancelled_chk',
      );
    });

    it('both together are fine', async () => {
      await make({
        status: OrderStatus.Cancelled,
        cancelledAt: new Date(),
      });
    });
  });

  describe('identity', () => {
    it('two orders cannot share a code', async () => {
      await make({ code: 'FM-2026-0001' });

      await expect(make({ code: 'FM-2026-0001' })).rejects.toThrow(
        'orders_code_uq',
      );
    });

    it('a status that does not exist is refused', async () => {
      const order = await make();

      await expect(update(order.id, `status = 'shipped'`)).rejects.toThrow(
        'order_status',
      );
    });

    it('an order must belong to an account that exists', async () => {
      await expect(
        dataSource.getRepository(Order).insert({
          code: 'FM-2026-0009',
          userId: '00000000-0000-4000-8000-000000000000',
          customerName: 'x',
          customerWhatsapp: '6281234567890',
          locationId: city.id,
          eventDate: '2026-12-12',
          eventStartTime: '19:00',
          eventAddress: 'x',
          total: 1,
          paymentChoice: 'full',
          dpRequired: 1,
          expiresAt: new Date(),
        }),
      ).rejects.toThrow('foreign key');
    });
  });

  describe('history is kept', () => {
    it('an account that has orders cannot be deleted', async () => {
      await make();

      await expect(
        dataSource.query(`DELETE FROM users WHERE id = $1`, [customer.id]),
      ).rejects.toThrow('foreign key');
    });

    it('a city that has orders cannot be deleted: IN_USE, with no code of its own needed', async () => {
      await make();

      await expect(
        dataSource.query(`DELETE FROM locations WHERE id = $1`, [city.id]),
      ).rejects.toThrow('foreign key');
    });

    it('a city with orders can still be switched off, which is the way to retire it', async () => {
      await make();

      await dataSource
        .getRepository(Location)
        .update(city.id, { isActive: false });
    });

    it('the catalogue can be deleted freely, because an order copied what it needed', async () => {
      await make();

      await dataSource.query(`DELETE FROM packages`);
      await dataSource.query(`DELETE FROM addons`);

      expect(await countRows(dataSource, 'order_items')).toBe(1);
    });
  });

  describe('the lines of an order', () => {
    const line = async (overrides: Record<string, unknown> = {}) => {
      const order = await make();
      return dataSource.getRepository(OrderItem).insert({
        orderId: order.id,
        position: 5,
        kind: 'addon',
        refCode: 'backdrop',
        label: 'Backdrop',
        qty: 2,
        unitPrice: 250_000,
        lineTotal: 500_000,
        ...overrides,
      });
    };

    it('a line total must be the price times the quantity', async () => {
      await expect(line({ lineTotal: 499_999 })).rejects.toThrow(
        'order_items_line_total_chk',
      );
    });

    it('a quantity of zero is refused', async () => {
      await expect(line({ qty: 0, lineTotal: 0 })).rejects.toThrow(
        'order_items_qty_chk',
      );
    });

    it('a negative price is refused', async () => {
      await expect(
        line({ unitPrice: -1, qty: 1, lineTotal: -1 }),
      ).rejects.toThrow('order_items_unit_price_chk');
    });

    it('a kind that does not exist is refused', async () => {
      await expect(line({ kind: 'voucher' })).rejects.toThrow(
        'order_item_kind',
      );
    });

    it('a line must belong to an order that exists', async () => {
      await expect(
        dataSource.getRepository(OrderItem).insert({
          orderId: '00000000-0000-4000-8000-000000000000',
          position: 0,
          kind: 'package',
          refCode: 'basic',
          label: 'x',
          qty: 1,
          unitPrice: 1,
          lineTotal: 1,
        }),
      ).rejects.toThrow('foreign key');
    });

    it('the lines go if the order is deleted outright', async () => {
      const order = await make();

      await dataSource.query(`DELETE FROM orders WHERE id = $1`, [order.id]);

      expect(await countRows(dataSource, 'order_items')).toBe(0);
    });
  });

  describe('invoices', () => {
    const issue = (orderId: string, seq: number, number: string) =>
      dataSource.getRepository(Invoice).insert({
        orderId,
        seq,
        number,
        snapshot: {} as never,
      });

    it('an order cannot have two invoices with the same sequence number', async () => {
      const order = await make();
      await issue(order.id, 1, 'FM/2026/0001/01');

      await expect(issue(order.id, 1, 'FM/2026/0001/99')).rejects.toThrow(
        'invoices_order_seq_uq',
      );
    });

    it('no two invoices share a number', async () => {
      const order = await make();
      const other = await make();
      await issue(order.id, 1, 'FM/2026/0001/01');

      await expect(issue(other.id, 1, 'FM/2026/0001/01')).rejects.toThrow(
        'invoices_number_uq',
      );
    });

    it('a sequence number below one is refused', async () => {
      const order = await make();

      // A row with no payment must be number 1, so Postgres may name either rule first.
      await expect(issue(order.id, 0, 'FM/2026/0001/00')).rejects.toThrow(
        /invoices_seq_chk|invoices_payment_chk/,
      );
    });

    it('an order with invoices cannot be deleted: they are the record', async () => {
      const order = await make();
      await issue(order.id, 1, 'FM/2026/0001/01');

      await expect(
        dataSource.query(`DELETE FROM orders WHERE id = $1`, [order.id]),
      ).rejects.toThrow('foreign key');
    });

    it('an invoice must belong to an order that exists', async () => {
      await expect(
        issue('00000000-0000-4000-8000-000000000000', 1, 'FM/2026/0001/01'),
      ).rejects.toThrow('foreign key');
    });
  });

  describe('the email outbox', () => {
    const queue = (dedupeKey: string | null, status = 'pending') =>
      dataSource.query(
        `INSERT INTO email_outbox (dedupe_key, to_email, template, payload, status)
         VALUES ($1, 'a@example.com', 'order-created', '{}', $2)`,
        [dedupeKey, status],
      );

    it('the same reason cannot be queued twice', async () => {
      await queue('order-created:1');

      await expect(queue('order-created:1')).rejects.toThrow(
        'email_outbox_dedupe_uq',
      );
    });

    it('emails with no reason named can be queued as often as needed', async () => {
      await queue(null);
      await queue(null);
    });

    it('a status that does not exist is refused', async () => {
      await expect(queue(null, 'lost')).rejects.toThrow('outbox_status');
    });
  });

  describe('the order code counter', () => {
    it('hands out increasing numbers, and a rolled-back transaction still uses one up', async () => {
      const next = async () => {
        const [row] = await dataSource.query<{ n: string }[]>(
          `SELECT nextval('order_code_seq') AS n`,
        );
        return Number(row.n);
      };

      const first = await next();
      const runner = dataSource.createQueryRunner();
      await runner.connect();
      await runner.startTransaction();
      await runner.query(`SELECT nextval('order_code_seq')`);
      await runner.rollbackTransaction();
      await runner.release();
      const afterRollback = await next();

      // Numbers are never handed out twice; the one the rolled-back transaction took is a gap.
      expect(first).toBe(1);
      expect(afterRollback).toBe(3);
    });
  });
});
