import { Injectable } from '@nestjs/common';

/**
 * The only source of "now" in business code. Services ask the clock instead of calling
 * `new Date()`, so a test can pin time or move it forward (a refresh token that is 7 days old,
 * an order that expired yesterday) without waiting.
 */
export abstract class Clock {
  abstract now(): Date;
}

@Injectable()
export class SystemClock extends Clock {
  now(): Date {
    return new Date();
  }
}
