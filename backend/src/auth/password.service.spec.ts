import { PasswordService } from './password.service';

describe('PasswordService', () => {
  const passwords = new PasswordService();

  it('hashes with argon2id and the documented cost', async () => {
    const hash = await passwords.hash('tompel-2026');

    expect(hash).toMatch(/^\$argon2id\$v=19\$m=65536,p=4,t=3\$/);
  });

  it('never contains the password', async () => {
    const hash = await passwords.hash('tompel-2026');

    expect(hash).not.toContain('tompel-2026');
  });

  it('salts every hash, so the same password hashes differently each time', async () => {
    const [first, second] = await Promise.all([
      passwords.hash('tompel-2026'),
      passwords.hash('tompel-2026'),
    ]);

    expect(first).not.toBe(second);
  });

  it('verifies the right password and refuses a wrong one', async () => {
    const hash = await passwords.hash('tompel-2026');

    await expect(passwords.verify(hash, 'tompel-2026')).resolves.toBe(true);
    await expect(passwords.verify(hash, 'tompel-2027')).resolves.toBe(false);
    await expect(passwords.verify(hash, '')).resolves.toBe(false);
  });

  it('is case-sensitive and keeps spaces', async () => {
    const hash = await passwords.hash('Tompel 2026');

    await expect(passwords.verify(hash, 'tompel 2026')).resolves.toBe(false);
    await expect(passwords.verify(hash, 'Tompel2026')).resolves.toBe(false);
    await expect(passwords.verify(hash, 'Tompel 2026')).resolves.toBe(true);
  });

  it('spendTime does a real check against a throw-away hash, and reuses that hash', async () => {
    const service = new PasswordService();
    const hash = jest.spyOn(service, 'hash');
    const verify = jest.spyOn(service, 'verify');

    await service.spendTime('anything-1');
    await service.spendTime('anything-2');

    expect(hash).toHaveBeenCalledTimes(1);
    expect(verify).toHaveBeenCalledTimes(2);
  });
});
