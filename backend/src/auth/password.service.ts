import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';

/**
 * argon2id with the settings RFC 9106 recommends when memory is not scarce: 64 MiB, 3 passes,
 * 4 lanes (about 50 ms here). They are written out instead of left to the library's defaults so
 * an upgrade cannot quietly weaken new hashes. The settings travel inside each hash, so changing
 * them later never locks anyone out.
 */
const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 64 * 1024, // KiB
  timeCost: 3,
  parallelism: 4,
} as const;

/** Has no dependencies on purpose: the seed script and the tests create it with `new`. */
@Injectable()
export class PasswordService {
  private dummyHash?: Promise<string>;

  hash(password: string): Promise<string> {
    return argon2.hash(password, ARGON2_OPTIONS);
  }

  verify(hash: string, password: string): Promise<boolean> {
    return argon2.verify(hash, password);
  }

  /**
   * Does the work of a password check without an account to check against. Logging in with an
   * unknown email would otherwise answer in microseconds and a wrong password in 50 ms, and that
   * difference tells an attacker which emails are registered.
   */
  async spendTime(password: string): Promise<void> {
    this.dummyHash ??= this.hash(randomBytes(16).toString('hex'));
    await this.verify(await this.dummyHash, password);
  }
}
