import { Injectable, type PipeTransform } from '@nestjs/common';
import type { ArgumentMetadata } from '@nestjs/common';
import { malformedInput } from '../exceptions/app.exception';

/** Deeper than any real request: the deepest is an order's add-on list, three levels. */
export const MAX_NESTING = 10;

/**
 * Whether objects and arrays are nested more than `MAX_NESTING` levels.
 *
 * The walk keeps its own list of what is left to look at instead of calling itself, because the
 * input being judged is exactly the input that would overflow a recursive one.
 */
export function isNestedTooDeep(value: unknown): boolean {
  const pending: { value: unknown; depth: number }[] = [{ value, depth: 1 }];
  for (let next = pending.pop(); next; next = pending.pop()) {
    if (typeof next.value !== 'object' || next.value === null) continue;
    if (next.depth > MAX_NESTING) return true;
    for (const child of Object.values(next.value)) {
      pending.push({ value: child, depth: next.depth + 1 });
    }
  }
  return false;
}

/**
 * Runs before validation. The framework's validator walks a request body by calling itself, so a
 * body of a few thousand brackets inside each other overflows the stack: a `500` that anyone could
 * cause. Such a body is refused here, as the client's mistake.
 */
@Injectable()
export class NestingLimitPipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata): unknown {
    // `custom` is what the application supplies itself, such as the signed-in user.
    if (metadata.type !== 'custom' && isNestedTooDeep(value)) {
      throw malformedInput();
    }
    return value;
  }
}
