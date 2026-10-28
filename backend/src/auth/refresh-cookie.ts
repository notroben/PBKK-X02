import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Request, Response } from 'express';
import { API_PREFIX } from '../common/http/api-prefix';
import { type EnvironmentVariables, NodeEnv } from '../config/env.validation';

export const REFRESH_COOKIE_NAME = 'fm_refresh';

/**
 * The refresh token's cookie, and the only place that knows its attributes:
 * - `httpOnly`: JavaScript on the page cannot read it, so an injected script cannot steal it.
 * - `sameSite: 'strict'`: the browser sends it only for requests that start on our own site,
 *   which is what stops another site from triggering a refresh or a logout.
 * - `path`: only the auth routes ever see it, not the catalogue or the orders.
 * - `secure`: https only. Off in development, where the API runs on plain http://localhost.
 */
@Injectable()
export class RefreshCookie {
  private readonly options: CookieOptions;

  constructor(config: ConfigService<EnvironmentVariables, true>) {
    this.options = {
      httpOnly: true,
      secure: config.get('NODE_ENV', { infer: true }) === NodeEnv.Production,
      sameSite: 'strict',
      path: `/${API_PREFIX}/auth`,
    };
  }

  set(response: Response, token: string, expiresAt: Date): void {
    response.cookie(REFRESH_COOKIE_NAME, token, {
      ...this.options,
      expires: expiresAt,
    });
  }

  /** Browsers only delete a cookie when the clearing one has the same path and flags. */
  clear(response: Response): void {
    response.clearCookie(REFRESH_COOKIE_NAME, this.options);
  }

  read(request: Request): string | undefined {
    const value: unknown = request.cookies?.[REFRESH_COOKIE_NAME];
    return typeof value === 'string' && value !== '' ? value : undefined;
  }
}
