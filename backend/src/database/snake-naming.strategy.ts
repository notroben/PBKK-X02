import { DefaultNamingStrategy, type NamingStrategyInterface } from 'typeorm';

export function toSnakeCase(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
}

/**
 * Properties are camelCase in TypeScript and columns are snake_case in PostgreSQL, so
 * `passwordHash` is stored as `password_hash` without a `name:` on every column.
 * An explicit `@Column({ name })` still wins.
 */
export class SnakeNamingStrategy
  extends DefaultNamingStrategy
  implements NamingStrategyInterface
{
  columnName(
    propertyName: string,
    customName: string | undefined,
    embeddedPrefixes: string[],
  ): string {
    const prefix =
      embeddedPrefixes.length > 0
        ? `${toSnakeCase(embeddedPrefixes.join('_'))}_`
        : '';
    return prefix + (customName ?? toSnakeCase(propertyName));
  }

  joinColumnName(relationName: string, referencedColumnName: string): string {
    return toSnakeCase(`${relationName}_${referencedColumnName}`);
  }
}
