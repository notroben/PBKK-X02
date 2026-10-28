import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import { Clock } from '../common/clock/clock';
import { durationToSeconds } from '../common/utils/duration';
import { type EnvironmentVariables } from '../config/env.validation';
import { User, UserStatus } from '../users/user.entity';
import type { ClientContext } from './auth.types';
import { RefreshToken } from './refresh-token.entity';

/** A freshly issued token. This is the only moment the raw value exists on the server. */
export interface IssuedRefreshToken {
  token: string;
  expiresAt: Date;
}

export type RotationResult =
  | ({ outcome: 'rotated'; user: User } & IssuedRefreshToken)
  | { outcome: 'reused' }
  | { outcome: 'invalid' };

/**
 * The token is 256 random bits, so it cannot be guessed and does not need a slow hash: SHA-256
 * is enough to make a copy of the table useless for logging in.
 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class RefreshTokenService {
  private readonly logger = new Logger(RefreshTokenService.name);
  private readonly lifetimeMs: number;

  constructor(
    private readonly dataSource: DataSource,
    private readonly clock: Clock,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.lifetimeMs =
      durationToSeconds(config.get('JWT_REFRESH_TTL', { infer: true })) * 1000;
  }

  /** A login: starts a new family with its first token. */
  issue(userId: string, context: ClientContext): Promise<IssuedRefreshToken> {
    return this.insert(this.dataSource.manager, {
      userId,
      familyId: randomUUID(),
      context,
    });
  }

  /**
   * Exchanges a refresh token for the next one in its family.
   *
   * The whole decision happens in one transaction that holds a row lock on the presented token
   * (`FOR UPDATE`). Without the lock, two requests carrying the same token could both see it as
   * live and both mint a successor, leaving two sessions where there should be one. With it, the
   * second request waits, then sees the token already replaced and is handled as reuse.
   *
   * Reuse (a replaced token presented again) means a copy of the token exists somewhere it
   * should not: the thief or the owner may hold the newest token, and we cannot tell which, so
   * the whole family is revoked and both must log in again. That revocation must be *committed*,
   * which is why this returns an outcome instead of throwing inside the transaction (a throw
   * would roll the revocation back).
   */
  rotate(rawToken: string, context: ClientContext): Promise<RotationResult> {
    const now = this.clock.now();

    return this.dataSource.transaction(async (manager) => {
      const current = await manager.findOne(RefreshToken, {
        where: { tokenHash: hashToken(rawToken) },
        lock: { mode: 'pessimistic_write' },
      });
      if (!current) return { outcome: 'invalid' };

      if (current.replacedById !== null) {
        await this.revokeFamily(manager, current.familyId, now);
        this.logger.warn(
          `Refresh token reuse: revoked session ${current.familyId} of user ${current.userId}`,
        );
        return { outcome: 'reused' };
      }
      if (current.revokedAt !== null || current.expiresAt <= now) {
        return { outcome: 'invalid' };
      }

      // A disabled account keeps no sessions, even ones that are otherwise valid.
      const user = await manager.findOneBy(User, { id: current.userId });
      if (user?.status !== UserStatus.Active) {
        await this.revokeFamily(manager, current.familyId, now);
        return { outcome: 'invalid' };
      }

      const next = await this.insert(manager, {
        userId: current.userId,
        familyId: current.familyId,
        context,
      });
      await manager.update(RefreshToken, current.id, {
        replacedById: next.id,
      });
      return {
        outcome: 'rotated',
        user,
        token: next.token,
        expiresAt: next.expiresAt,
      };
    });
  }

  /** Logout: ends the whole session the token belongs to. Unknown tokens are ignored. */
  async endSession(rawToken: string): Promise<void> {
    const token = await this.dataSource.manager.findOneBy(RefreshToken, {
      tokenHash: hashToken(rawToken),
    });
    if (token) {
      await this.revokeFamily(
        this.dataSource.manager,
        token.familyId,
        this.clock.now(),
      );
    }
  }

  private async insert(
    manager: EntityManager,
    input: { userId: string; familyId: string; context: ClientContext },
  ): Promise<IssuedRefreshToken & { id: string }> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(this.clock.now().getTime() + this.lifetimeMs);
    const row = await manager.save(
      manager.create(RefreshToken, {
        userId: input.userId,
        familyId: input.familyId,
        tokenHash: hashToken(token),
        expiresAt,
        userAgent: input.context.userAgent?.slice(0, 255) ?? null,
        ip: input.context.ip?.slice(0, 45) ?? null,
      }),
    );
    return { id: row.id, token, expiresAt };
  }

  private async revokeFamily(
    manager: EntityManager,
    familyId: string,
    at: Date,
  ): Promise<void> {
    await manager.update(
      RefreshToken,
      { familyId, revokedAt: IsNull() },
      { revokedAt: at },
    );
  }
}
