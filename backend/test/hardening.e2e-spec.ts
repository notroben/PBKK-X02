import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { type User, UserRole } from '../src/users/user.entity';
import { accessTokenFor, bearer } from './helpers/auth';
import { resetDatabase } from './helpers/database';
import { createUser } from './helpers/factories';
import type { FakeClock } from './helpers/fake-clock';
import { orderWithProof, resetStorage } from './helpers/payments';
import { createShop, NOON_3_NOV, type Shop } from './helpers/shop';
import { createTestApp } from './helpers/test-app';

/**
 * A sweep of every route the application documents, with input nobody sends by accident: NUL
 * bytes, the wrong kind of value, keys that mean something to JavaScript, broken uploads. Whatever
 * arrives, the API must answer that the *request* is wrong (or that it is fine), never `500`, and
 * must not describe its own insides. A route added later is swept without anyone editing this file.
 */
describe('Hostile input never breaks the API (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let clock: FakeClock;
  let resetThrottle: () => void;
  let shop: Shop;
  let people: Record<'customer' | 'operator' | 'admin', User>;
  let ids: { order: string; payment: string; invoice: string };

  type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
  interface Route {
    method: Method;
    /** As documented, with `{name}` for path parameters. */
    path: string;
  }

  beforeAll(async () => {
    ({ app, dataSource, clock, resetThrottle } = await createTestApp());
    clock.set(NOON_3_NOV);
    await resetDatabase(dataSource);
    await resetStorage();
    shop = await createShop(dataSource);
    people = {
      customer: (await createUser(dataSource)).user,
      operator: (await createUser(dataSource, { role: UserRole.Operator }))
        .user,
      admin: (await createUser(dataSource, { role: UserRole.Admin })).user,
    };
    const made = await orderWithProof(app, people.customer, shop);
    const [invoice] = await dataSource.query<{ id: string }[]>(
      `SELECT id FROM invoices WHERE order_id = $1`,
      [made.orderId],
    );
    ids = {
      order: made.orderId,
      payment: made.paymentId,
      invoice: invoice.id,
    };
  });

  afterAll(async () => {
    await app.close();
  });

  async function routes(): Promise<Route[]> {
    const document = (
      await request(app.getHttpServer()).get('/api/docs-json').expect(200)
    ).body as { paths: Record<string, Record<string, unknown>> };
    const methods: Method[] = ['get', 'post', 'put', 'patch', 'delete'];
    return Object.entries(document.paths).flatMap(([path, item]) =>
      methods
        .filter((method) => method in item)
        .map((method) => ({ method, path })),
    );
  }

  /** A real id for each path parameter, so the request gets past "no such thing". */
  function realValue(path: string, name: string): string {
    if (name === 'slug') return shop.service.slug;
    if (name === 'orderId' || path.includes('/orders/')) return ids.order;
    if (path.includes('/payments/')) return ids.payment;
    if (path.includes('/invoices/')) return ids.invoice;
    if (path.includes('/locations/')) return shop.city.id;
    if (path.includes('/addons/')) return shop.extraHour.id;
    if (path.includes('/packages/')) return shop.basic.id;
    return shop.service.id;
  }

  const fill = (path: string, value?: string) =>
    path.replace(
      /\{([^}]+)\}/g,
      (_match, name: string) => value ?? realValue(path, name),
    );

  /** Whoever is allowed furthest in, so the input reaches the code behind the guards. */
  function authorisationFor(path: string): string {
    const who = path.includes('/admin/')
      ? people.admin
      : path.includes('/staff/')
        ? people.operator
        : people.customer;
    return bearer(accessTokenFor(app, who));
  }

  function send(method: Method, url: string, path: string) {
    // The rate limiter is not what is being tested, and would hide everything behind a 429.
    resetThrottle();
    return request(app.getHttpServer())
      [method](url)
      .set('Authorization', authorisationFor(path));
  }

  /** Collects what went wrong, so one run names every route that breaks. */
  function judge(
    failures: string[],
    what: string,
    response: { status: number; text: string },
  ) {
    if (response.status >= 500) failures.push(`${what} -> ${response.status}`);
    else if (
      /QueryFailedError|syntax error at|node_modules|\bat \w+ \(/.test(
        response.text,
      )
    ) {
      failures.push(`${what} -> says too much`);
    }
  }

  it('finds the routes it is meant to sweep', async () => {
    expect((await routes()).length).toBeGreaterThan(35);
  });

  it('hostile path parameters', async () => {
    const values = [
      '%00',
      'a%00b',
      '%27%20OR%201%3D1--',
      'x'.repeat(2000),
      '..%2F..%2Fetc%2Fpasswd',
      '%E2%80%AE',
      '%',
    ];
    const failures: string[] = [];
    for (const { method, path } of await routes()) {
      if (!path.includes('{')) continue;
      for (const value of values) {
        const response = await send(method, fill(path, value), path);
        judge(
          failures,
          `${method.toUpperCase()} ${path} with ${value.slice(0, 20)}`,
          response,
        );
      }
    }
    expect(failures).toEqual([]);
  });

  it('hostile query strings', async () => {
    const queries = [
      'q=%00',
      'q=%27%3B%20DROP%20TABLE%20users%3B--',
      'q=a&q=b',
      'q[x]=y',
      'page=%00',
      'page=1e9',
      'limit=-1',
      'status=%00',
      'service=%00',
      'month=%00',
      'month=9999-99',
      'sort=__proto__',
      'from=%00',
      'locationId=%00',
      '__proto__[a]=1',
      'constructor=1',
      'toString=1',
    ];
    const failures: string[] = [];
    for (const { method, path } of await routes()) {
      if (method !== 'get') continue;
      for (const query of queries) {
        const response = await send(method, `${fill(path)}?${query}`, path);
        judge(failures, `GET ${path}?${query}`, response);
      }
    }
    expect(failures).toEqual([]);
  });

  it('hostile JSON bodies', async () => {
    // A complete order for a real city, so a hostile value is not turned away for another reason.
    const order = {
      serviceSlug: 'photobooth-klasik',
      packageCode: 'basic',
      locationId: shop.city.id,
      eventDate: '2026-12-13',
      paymentChoice: 'full',
      eventStartTime: '19:00',
      eventAddress: 'Jl. Uji No. 1, Surabaya',
      customerName: 'Uji Coba',
      customerWhatsapp: '081234567890',
    };
    // Written as text, so that keys such as `__proto__` really travel.
    const bodies = [
      'null',
      '[]',
      '"text"',
      '1',
      '{}',
      '{"__proto__":{"role":"admin"}}',
      '{"constructor":{"prototype":{"role":"admin"}}}',
      '{"toString":1,"valueOf":2}',
      '{"name":"a\\u0000b","label":"a\\u0000b","reason":"a\\u0000b"}',
      '{"email":"a\\u0000@example.com","password":"pass\\u0000word-123","fullName":"a\\u0000b","whatsapp":"08\\u000012345678"}',
      '{"slug":"a\\u0000b","code":"a\\u0000b","description":"a\\u0000b","unit":"a\\u0000b"}',
      JSON.stringify({ ...order, addons: [null] }),
      JSON.stringify({ ...order, addons: [[]] }),
      JSON.stringify({ ...order, addons: 'x' }),
      JSON.stringify({ ...order, addons: [{ code: 'a\u0000b', qty: 1 }] }),
      JSON.stringify({
        ...order,
        serviceSlug: 'a\u0000b',
        packageCode: 'a\u0000b',
      }),
      '{"rules":[null]}',
      '{"rules":[{"addonId":"a\\u0000b"}]}',
      `${'['.repeat(5000)}${']'.repeat(5000)}`,
      '{"a":',
    ];
    const failures: string[] = [];
    for (const { method, path } of await routes()) {
      if (method === 'get' || method === 'delete') continue;
      for (const body of bodies) {
        const response = await send(method, fill(path), path)
          .set('Content-Type', 'application/json')
          .send(body);
        judge(
          failures,
          `${method.toUpperCase()} ${path} with ${body.slice(0, 60)}`,
          response,
        );
      }
    }
    expect(failures).toEqual([]);
  });

  it('hostile uploads', async () => {
    const part = (headers: string, value: string) =>
      `--X\r\nContent-Disposition: form-data; ${headers}\r\n\r\n${value}\r\n`;
    const png = '\x89PNG\r\n\x1a\n' + 'x'.repeat(64);
    const fields =
      part('name="amount"', '1000') + part('name="paidOn"', '2026-11-03');
    const bodies: Record<string, string> = {
      'a body cut off half way': `${fields}--X\r\nContent-Disposition: form-data; name="proof"; filename="a.png"\r\n\r\n${png}`,
      'no closing boundary': fields,
      'not multipart at all': 'just some words',
      'a NUL in the file name': `${fields}${part('name="proof"; filename="a\u0000b.png"', png)}--X--\r\n`,
      'a NUL in a field': `${part('name="amount"', '10\u000000')}${part('name="paidOn"', '2026-11-03\u0000')}--X--\r\n`,
      'a field named __proto__': `${fields}${part('name="__proto__"', 'x')}--X--\r\n`,
      'a field with no name': `${fields}--X\r\nContent-Disposition: form-data\r\n\r\nx\r\n--X--\r\n`,
    };
    const failures: string[] = [];
    for (const { method, path } of await routes()) {
      if (method !== 'post' || !path.endsWith('/payments')) continue;
      for (const [name, body] of Object.entries(bodies)) {
        const response = await send(method, fill(path), path)
          .set('Content-Type', 'multipart/form-data; boundary=X')
          .send(Buffer.from(body, 'latin1'));
        judge(failures, `POST ${path}, ${name}`, response);
      }
      const noBoundary = await send(method, fill(path), path)
        .set('Content-Type', 'multipart/form-data')
        .send('x');
      judge(failures, `POST ${path}, no boundary`, noBoundary);
    }
    expect(failures).toEqual([]);
  });

  it('hostile cookies and authorisation headers', async () => {
    const failures: string[] = [];
    for (const value of ['%00', 'x'.repeat(4000), 'a.b.c', '%E0%A4%A', '"']) {
      resetThrottle();
      const refresh = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', `fm_refresh=${value}`);
      judge(failures, `refresh cookie ${value.slice(0, 20)}`, refresh);
      resetThrottle();
      const me = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${value}`);
      judge(failures, `token ${value.slice(0, 20)}`, me);
    }
    expect(failures).toEqual([]);
  });
});
