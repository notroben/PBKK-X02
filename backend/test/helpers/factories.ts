import type { DataSource } from 'typeorm';
import { PasswordService } from '../../src/auth/password.service';
import { User, UserRole, UserStatus } from '../../src/users/user.entity';

/** The password every factory-made user has unless a test picks another. */
export const TEST_PASSWORD = 'tompel-2026-ok';

const passwords = new PasswordService();

/** Hashing costs about 50 ms on purpose, so each distinct password is hashed once per test file. */
const hashes = new Map<string, Promise<string>>();

function hashOf(password: string): Promise<string> {
  let hash = hashes.get(password);
  if (!hash) {
    hash = passwords.hash(password);
    hashes.set(password, hash);
  }
  return hash;
}

let sequence = 0;

export interface UserOverrides {
  email?: string;
  password?: string;
  fullName?: string;
  whatsapp?: string | null;
  role?: UserRole;
  status?: UserStatus;
}

/**
 * Inserts a user straight into the database, skipping the API: tests about something else
 * (catalogue, orders) should not depend on registration working. A customer gets a WhatsApp
 * number, as the database requires; staff do not.
 */
export async function createUser(
  dataSource: DataSource,
  overrides: UserOverrides = {},
): Promise<{ user: User; password: string }> {
  const n = ++sequence;
  const role = overrides.role ?? UserRole.Customer;
  const password = overrides.password ?? TEST_PASSWORD;
  const users = dataSource.getRepository(User);

  const user = await users.save(
    users.create({
      email: overrides.email ?? `${role}${n}@example.com`,
      passwordHash: await hashOf(password),
      fullName: overrides.fullName ?? `Test ${role} ${n}`,
      whatsapp:
        overrides.whatsapp !== undefined
          ? overrides.whatsapp
          : role === UserRole.Customer
            ? `62812345${String(n).padStart(5, '0')}`
            : null,
      role,
      status: overrides.status ?? UserStatus.Active,
    }),
  );
  return { user, password };
}
