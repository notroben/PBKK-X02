import { JwtService } from '@nestjs/jwt';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { Response } from 'supertest';
import { REFRESH_COOKIE_NAME } from '../../src/auth/refresh-cookie';
import type { User } from '../../src/users/user.entity';

export const API = '/api/v1';

/** A real access token for a user, without going through login (which costs a password check). */
export function accessTokenFor(
  app: INestApplication<App>,
  user: Pick<User, 'id' | 'role'>,
): string {
  return app.get(JwtService).sign({ sub: user.id, role: user.role });
}

export function bearer(token: string): string {
  return `Bearer ${token}`;
}

/** The refresh token out of a response's Set-Cookie header, or undefined when the response sets none. */
export function refreshTokenFrom(response: Response): string | undefined {
  const cookies = response.headers['set-cookie'] as
    string[] | string | undefined;
  const list = typeof cookies === 'string' ? [cookies] : (cookies ?? []);
  for (const cookie of list) {
    const match = new RegExp(`^${REFRESH_COOKIE_NAME}=([^;]*)`).exec(cookie);
    if (match) return match[1] || undefined; // an empty value is a cookie being cleared
  }
  return undefined;
}

/** The header a browser would send back for that refresh token. */
export function cookieHeader(refreshToken: string): string {
  return `${REFRESH_COOKIE_NAME}=${refreshToken}`;
}

export interface LoggedIn {
  accessToken: string;
  refreshToken: string;
}

/** Logs in through the real endpoint and returns what a browser would now be holding. */
export async function logIn(
  app: INestApplication<App>,
  credentials: { email: string; password: string },
): Promise<LoggedIn> {
  const response = await request(app.getHttpServer())
    .post(`${API}/auth/login`)
    .send(credentials)
    .expect(200);
  const refreshToken = refreshTokenFrom(response);
  if (!refreshToken) throw new Error('login did not set a refresh cookie');
  return {
    accessToken: (response.body as { accessToken: string }).accessToken,
    refreshToken,
  };
}

/** Reads a JWT's header and claims without verifying it, for assertions. */
export function decodeJwt(token: string): {
  header: Record<string, unknown>;
  claims: Record<string, unknown>;
} {
  const decode = (part: string) =>
    JSON.parse(Buffer.from(part, 'base64url').toString()) as Record<
      string,
      unknown
    >;
  // header.claims.signature: the signature is raw bytes, not JSON, so it is left alone.
  const [header, claims] = token.split('.');
  return { header: decode(header), claims: decode(claims) };
}
