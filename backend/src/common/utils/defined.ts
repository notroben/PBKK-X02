/**
 * A copy of `values` without the keys whose value is `undefined`: what a PATCH body actually asked
 * to change. The body is a class instance, and its declared fields exist on it even when the
 * request left them out, as `undefined`. Copying those onto an entity would blank it out, so only
 * the fields that were really sent are applied. `null` is kept: for a nullable column it means
 * "clear this".
 */
export function onlyDefined<T extends object>(values: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}
