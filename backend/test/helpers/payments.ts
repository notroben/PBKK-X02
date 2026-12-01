import { readdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { User } from '../../src/users/user.entity';
import { accessTokenFor, API, bearer } from './auth';
import { orderBody, type Shop } from './shop';

/** The folder proofs are written to during tests (`STORAGE_DIR` from `test/env.ts`, `private/` below it). */
export const privateDir = () =>
  join(resolve(process.env.STORAGE_DIR ?? './storage'), 'private');

/** Empties it. Call it in `beforeEach`, so a test counts only its own files. */
export async function resetStorage(): Promise<void> {
  await rm(privateDir(), { recursive: true, force: true });
}

/** The names of the files on disk now. */
export async function storedFiles(): Promise<string[]> {
  try {
    return await readdir(privateDir());
  } catch {
    return [];
  }
}

// ---- files with the first bytes of real formats (and some filler: only the signature is read) -----

const filler = (size: number, signature: Buffer): Buffer =>
  Buffer.concat([
    signature,
    Buffer.alloc(Math.max(size - signature.length, 0), 7),
  ]);

export const pngFile = (size = 2048): Buffer =>
  filler(size, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
export const jpegFile = (size = 2048): Buffer =>
  filler(size, Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
export const webpFile = (size = 2048): Buffer =>
  filler(
    size,
    Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.from([0x24, 0, 0, 0]),
      Buffer.from('WEBP'),
    ]),
  );
export const pdfFile = (size = 2048): Buffer =>
  filler(size, Buffer.from('%PDF-1.7\n'));

export interface ProofFile {
  buffer: Buffer;
  filename?: string;
  contentType?: string;
}

/** What a customer would type in the form, unless a test changes one field. */
export const PROOF_FIELDS = { amount: 500_000, paidOn: '2026-11-03' };

type Fields = Record<string, unknown>;

function multipart(
  app: INestApplication<App>,
  user: Pick<User, 'id' | 'role'>,
  path: string,
  fields: Fields,
  file: ProofFile | null,
) {
  let upload = request(app.getHttpServer())
    .post(`${API}${path}`)
    .set('Authorization', bearer(accessTokenFor(app, user)));
  for (const [name, value] of Object.entries(fields)) {
    upload = upload.field(name, String(value));
  }
  if (file !== null) {
    upload = upload.attach('proof', file.buffer, {
      filename: file.filename ?? 'bukti.png',
      contentType: file.contentType ?? 'image/png',
    });
  }
  return upload;
}

/** `POST /orders/:id/payments` as a customer. Pass `null` for no file at all. */
export function uploadProof(
  app: INestApplication<App>,
  user: Pick<User, 'id' | 'role'>,
  orderId: string,
  fields: Fields = {},
  file: ProofFile | null = { buffer: pngFile() },
) {
  return multipart(
    app,
    user,
    `/orders/${orderId}/payments`,
    { ...PROOF_FIELDS, ...fields },
    file,
  );
}

/** `POST /staff/orders/:id/payments`: staff record money they received. The file is optional. */
export function recordPayment(
  app: INestApplication<App>,
  staff: Pick<User, 'id' | 'role'>,
  orderId: string,
  fields: Fields = {},
  file: ProofFile | null = null,
) {
  return multipart(
    app,
    staff,
    `/staff/orders/${orderId}/payments`,
    { ...PROOF_FIELDS, ...fields },
    file,
  );
}

export function approvePayment(
  app: INestApplication<App>,
  staff: Pick<User, 'id' | 'role'>,
  paymentId: string,
) {
  return request(app.getHttpServer())
    .post(`${API}/staff/payments/${paymentId}/approve`)
    .set('Authorization', bearer(accessTokenFor(app, staff)));
}

export function rejectPayment(
  app: INestApplication<App>,
  staff: Pick<User, 'id' | 'role'>,
  paymentId: string,
  body: Fields = { reason: 'Bukti tidak terbaca.' },
) {
  return request(app.getHttpServer())
    .post(`${API}/staff/payments/${paymentId}/reject`)
    .set('Authorization', bearer(accessTokenFor(app, staff)))
    .send(body);
}

/** `POST /admin/payments/:id/void`. Takes any user, so a test can show who is refused. */
export function voidPayment(
  app: INestApplication<App>,
  admin: Pick<User, 'id' | 'role'>,
  paymentId: string,
  body: Fields = { reason: 'Salah catat.' },
) {
  return request(app.getHttpServer())
    .post(`${API}/admin/payments/${paymentId}/void`)
    .set('Authorization', bearer(accessTokenFor(app, admin)))
    .send(body);
}

/** Places an order through the API (so it has its opening invoice) and returns the order in full. */
export async function placeOrder(
  app: INestApplication<App>,
  user: Pick<User, 'id' | 'role'>,
  shop: Shop,
  overrides: Fields = {},
): Promise<{
  id: string;
  code: string;
  total: number;
  payment: { dpRequired: number; amountPaid: number; balance: number };
}> {
  const response = await request(app.getHttpServer())
    .post(`${API}/orders`)
    .set('Authorization', bearer(accessTokenFor(app, user)))
    .send(orderBody(shop, overrides))
    .expect(201);
  return response.body;
}

/** An order of one customer with a proof already waiting, through the real endpoints. Returns both ids. */
export async function orderWithProof(
  app: INestApplication<App>,
  user: Pick<User, 'id' | 'role'>,
  shop: Shop,
  {
    orderOverrides = {},
    proof = {},
  }: { orderOverrides?: Fields; proof?: Fields } = {},
): Promise<{ orderId: string; paymentId: string; total: number }> {
  const order = await placeOrder(app, user, shop, orderOverrides);
  const payment = await uploadProof(app, user, order.id, proof).expect(201);
  return { orderId: order.id, paymentId: payment.body.id, total: order.total };
}
