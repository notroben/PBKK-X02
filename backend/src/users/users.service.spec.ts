import { QueryFailedError, type Repository } from 'typeorm';
import { AppException } from '../common/exceptions/app.exception';
import { User, USER_EMAIL_UNIQUE_INDEX } from './user.entity';
import { UsersService } from './users.service';

const NEW_CUSTOMER = {
  email: 'budi@example.com',
  passwordHash: '$argon2id$not-a-real-hash',
  fullName: 'Budi Santoso',
  whatsapp: '6281234567890',
};

function failing(driverError: object): QueryFailedError {
  return new QueryFailedError('INSERT ...', [], driverError as Error);
}

/** A repository whose `save` fails with the given error. */
function serviceWhoseSaveFails(error: Error): UsersService {
  const repository = {
    create: (entity: Partial<User>) => entity,
    save: () => Promise.reject(error),
  };
  return new UsersService(repository as unknown as Repository<User>);
}

describe('UsersService.createCustomer', () => {
  it('turns a lost race for the email into 409 EMAIL_TAKEN', async () => {
    const service = serviceWhoseSaveFails(
      failing({ code: '23505', constraint: USER_EMAIL_UNIQUE_INDEX }),
    );

    const error: unknown = await service
      .createCustomer(NEW_CUSTOMER)
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AppException);
    expect(error).toMatchObject({ code: 'EMAIL_TAKEN' });
    expect((error as AppException).getStatus()).toBe(409);
  });

  it('does not mistake a collision on some other index for a taken email', async () => {
    const original = failing({ code: '23505', constraint: 'some_other_index' });
    const service = serviceWhoseSaveFails(original);

    await expect(service.createCustomer(NEW_CUSTOMER)).rejects.toBe(original);
  });

  it('lets any other failure through unchanged, so it is logged as the 500 it is', async () => {
    const original = new Error('connection reset');
    const service = serviceWhoseSaveFails(original);

    await expect(service.createCustomer(NEW_CUSTOMER)).rejects.toBe(original);
  });
});
