import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { type User, UserRole } from '../src/users/user.entity';
import { accessTokenFor, API, bearer } from './helpers/auth';
import { resetDatabase } from './helpers/database';
import { createUser } from './helpers/factories';
import type { FakeClock } from './helpers/fake-clock';
import type { FakeMailTransport } from './helpers/fake-mail-transport';
import {
  jpegFile,
  pdfFile,
  placeOrder,
  pngFile,
  privateDir,
  recordPayment,
  resetStorage,
  storedFiles,
  uploadProof,
  webpFile,
} from './helpers/payments';
import { createShop, NOON_3_NOV, type Shop } from './helpers/shop';
import { createTestApp } from './helpers/test-app';

describe('Reading a payment proof (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let clock: FakeClock;
  let mail: FakeMailTransport;
  let resetThrottle: () => void;
  let shop: Shop;
  let owner: User;
  let operator: User;
  let admin: User;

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
    ({ user: owner } = await createUser(dataSource));
    ({ user: operator } = await createUser(dataSource, {
      role: UserRole.Operator,
    }));
    ({ user: admin } = await createUser(dataSource, { role: UserRole.Admin }));
  });

  afterAll(async () => {
    await app.close();
  });

  const proofOf = (
    viewer: Pick<User, 'id' | 'role'> | null,
    paymentId: string,
  ) => {
    const call = request(app.getHttpServer()).get(
      `${API}/payments/${paymentId}/proof`,
    );
    return viewer
      ? call.set('Authorization', bearer(accessTokenFor(app, viewer)))
      : call;
  };

  /** A proof of a known file, uploaded by `owner`. */
  async function upload(
    file: Buffer,
    filename = 'bukti.png',
    contentType = 'image/png',
  ) {
    const order = await placeOrder(app, owner, shop);
    const response = await uploadProof(
      app,
      owner,
      order.id,
      {},
      { buffer: file, filename, contentType },
    ).expect(201);
    return {
      orderId: order.id,
      paymentId: response.body.id as string,
      code: order.code,
    };
  }

  /** `supertest` collects non-text bodies as a Buffer when asked to. */
  const bytesOf = (
    viewer: Pick<User, 'id' | 'role'> | null,
    paymentId: string,
  ) =>
    proofOf(viewer, paymentId)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      });

  describe('who may read it', () => {
    it.each([
      ['the customer whose order it is', () => owner],
      ['an operator', () => operator],
      ['an admin', () => admin],
    ])('%s gets the file itself, byte for byte', async (_name, who) => {
      const file = pngFile(4096);
      const { paymentId } = await upload(file);

      const response = await bytesOf(who(), paymentId).expect(200);

      expect(Buffer.compare(response.body as Buffer, file)).toBe(0);
    });

    it('not another customer: 403, and not a byte of the file', async () => {
      const { paymentId } = await upload(pngFile());
      const { user: stranger } = await createUser(dataSource);

      const response = await proofOf(stranger, paymentId).expect(403);

      expect(response.body.code).toBe('FORBIDDEN');
      expect(response.headers['content-type']).toMatch(/json/);
    });

    it('not someone who is not signed in: 401', async () => {
      const { paymentId } = await upload(pngFile());

      await proofOf(null, paymentId).expect(401);
    });

    it('a payment that does not exist: 404', async () => {
      const response = await proofOf(
        operator,
        '00000000-0000-4000-8000-000000000000',
      ).expect(404);

      expect(response.body.code).toBe('PAYMENT_NOT_FOUND');
    });

    it('an id that is not a UUID: 400', async () => {
      await proofOf(operator, 'not-a-uuid').expect(400);
    });

    it('a payment recorded by staff with no file has no proof: 404 PROOF_NOT_FOUND', async () => {
      const order = await placeOrder(app, owner, shop);
      const recorded = await recordPayment(app, operator, order.id, {
        amount: 500_000,
        method: 'cash',
      }).expect(201);

      const response = await proofOf(owner, recorded.body.id).expect(404);

      expect(response.body.code).toBe('PROOF_NOT_FOUND');
    });
  });

  describe('how it is sent', () => {
    it('with the type found in the file, a name made on the server, and headers that stop the browser running it', async () => {
      const { paymentId, code } = await upload(
        pngFile(),
        '<b>nama</b>.html',
        'text/html',
      );

      const response = await proofOf(owner, paymentId).expect(200);

      expect(response.headers['content-type']).toBe('image/png'); // not text/html, whatever the client said
      expect(response.headers['content-disposition']).toBe(
        `inline; filename="bukti-${code}.png"`,
      );
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['content-security-policy']).toBe(
        "default-src 'none'; sandbox",
      );
      expect(response.headers['cache-control']).toBe('private, no-store');
      expect(response.headers['content-length']).toBe(String(pngFile().length));
    });

    it.each([
      ['a JPEG', () => jpegFile(), 'image/jpeg', 'jpg'],
      ['a WebP image', () => webpFile(), 'image/webp', 'webp'],
      ['a PDF', () => pdfFile(), 'application/pdf', 'pdf'],
    ])('%s is sent as what it is', async (_name, make, mime, extension) => {
      const { paymentId, code } = await upload(
        make(),
        'proof.dat',
        'application/octet-stream',
      );

      const response = await proofOf(operator, paymentId).expect(200);

      expect(response.headers['content-type']).toBe(mime);
      expect(response.headers['content-disposition']).toContain(
        `bukti-${code}.${extension}`,
      );
    });

    it('the client’s file name never appears in a header', async () => {
      const { paymentId } = await upload(
        pngFile(),
        'rahasia"; filename="evil.exe',
      );

      const response = await proofOf(owner, paymentId).expect(200);

      expect(response.headers['content-disposition']).not.toContain('evil');
      expect(response.headers['content-disposition']).not.toContain('rahasia');
    });
  });

  describe('where it lives', () => {
    it('is on disk under a random name, in a folder no route serves', async () => {
      const { paymentId } = await upload(pngFile());
      const [name] = await storedFiles();

      for (const path of [
        `/storage/private/${name}`,
        `/private/${name}`,
        `/api/v1/storage/private/${name}`,
        `/api/v1/private/${name}`,
        `/uploads/${name}`,
        `/files/${name}`,
        `/api/v1/files/${name}`,
        `/${name}`,
      ]) {
        const response = await request(app.getHttpServer()).get(path);
        expect(response.status).toBeGreaterThanOrEqual(400);
        expect(response.headers['content-type']).not.toMatch(/image\/png/);
      }
      await proofOf(owner, paymentId).expect(200); // and the checked route still works
    });

    it('the file is gone from the disk: 404 FILE_NOT_FOUND, not a crash', async () => {
      const { paymentId } = await upload(pngFile());
      const [name] = await storedFiles();
      await rm(join(privateDir(), name));

      const response = await proofOf(owner, paymentId).expect(404);

      expect(response.body.code).toBe('FILE_NOT_FOUND');
    });

    it('a stored name that points outside the folder is treated as missing, even if a file is really there', async () => {
      const { paymentId } = await upload(pngFile());
      // A real file one level above the private folder: only the check on the name keeps it unreachable.
      await writeFile(join(privateDir(), '..', 'secret.txt'), 'TOP SECRET');
      await dataSource.query(`UPDATE files SET stored_name = '../secret.txt'`);

      const response = await proofOf(operator, paymentId).expect(404);

      expect(response.body.code).toBe('FILE_NOT_FOUND');
      expect(JSON.stringify(response.body)).not.toContain('SECRET');
      await rm(join(privateDir(), '..', 'secret.txt'), { force: true });
    });

    it('a stored name that is not one of ours is treated as missing, so no path can be steered', async () => {
      const { paymentId } = await upload(pngFile());
      for (const evil of [
        '../../../etc/passwd',
        '..\\..\\secret.txt',
        '/etc/passwd',
        'x.png',
        'a.png/../b.png',
      ]) {
        await dataSource.query(`UPDATE files SET stored_name = $1`, [evil]);

        const response = await proofOf(operator, paymentId).expect(404);

        expect(response.body.code).toBe('FILE_NOT_FOUND');
      }
    });
  });
});
