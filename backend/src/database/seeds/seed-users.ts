import type { DataSource } from 'typeorm';
import { PasswordService } from '../../auth/password.service';
import { User, UserRole, UserStatus } from '../../users/user.entity';

/**
 * The password of every demo account. It is public (it is in the README) because these accounts
 * exist only on a developer's machine; `run-seed.ts` refuses to run in production.
 */
export const DEMO_PASSWORD = 'Tompel-2026-demo';

interface SeedAccount {
  email: string;
  fullName: string;
  role: UserRole;
  whatsapp: string | null;
}

/** Fictional people (decision R14): nothing here comes from a real client. */
export const SEED_ACCOUNTS: readonly SeedAccount[] = [
  {
    email: 'admin@fotompel.test',
    fullName: 'Admin FotoMpel',
    role: UserRole.Admin,
    whatsapp: null,
  },
  {
    email: 'operator@fotompel.test',
    fullName: 'Operator FotoMpel',
    role: UserRole.Operator,
    whatsapp: null,
  },
  {
    email: 'budi@example.com',
    fullName: 'Budi Santoso',
    role: UserRole.Customer,
    whatsapp: '6281234567801',
  },
  {
    email: 'sari@example.com',
    fullName: 'Sari Wulandari',
    role: UserRole.Customer,
    whatsapp: '6285712345602',
  },
];

export interface SeedResult {
  created: string[];
  existing: string[];
}

/**
 * Creates the demo accounts that do not exist yet. Safe to run again: an account that already
 * exists is left exactly as it is (its password included), never overwritten.
 */
export async function seedUsers(
  dataSource: DataSource,
  passwords = new PasswordService(),
): Promise<SeedResult> {
  const users = dataSource.getRepository(User);
  const result: SeedResult = { created: [], existing: [] };

  for (const account of SEED_ACCOUNTS) {
    const found = await users
      .createQueryBuilder('user')
      .where('lower(user.email) = :email', { email: account.email })
      .getExists();
    if (found) {
      result.existing.push(account.email);
      continue;
    }

    await users.save(
      users.create({
        ...account,
        passwordHash: await passwords.hash(DEMO_PASSWORD),
        status: UserStatus.Active,
      }),
    );
    result.created.push(account.email);
  }
  return result;
}
