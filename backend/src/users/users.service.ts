import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppException } from '../common/exceptions/app.exception';
import { isUniqueViolation } from '../database/pg-errors';
import {
  User,
  USER_EMAIL_UNIQUE_INDEX,
  UserRole,
  UserStatus,
} from './user.entity';

export interface NewCustomer {
  email: string;
  passwordHash: string;
  fullName: string;
  whatsapp: string;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  findById(id: string): Promise<User | null> {
    return this.users.findOneBy({ id });
  }

  /**
   * Finds an account by email, ignoring case. This is the one query that loads the password hash,
   * because logging in is the one thing that needs it.
   */
  findByEmailForLogin(email: string): Promise<User | null> {
    return this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('lower(user.email) = lower(:email)', { email })
      .getOne();
  }

  /**
   * Registration always creates a customer; there is no parameter for the role, so a request
   * cannot ask for more. The database's unique index decides who wins a race for an email.
   */
  async createCustomer(input: NewCustomer): Promise<User> {
    try {
      return await this.users.save(
        this.users.create({
          ...input,
          role: UserRole.Customer,
          status: UserStatus.Active,
        }),
      );
    } catch (error) {
      if (isUniqueViolation(error, USER_EMAIL_UNIQUE_INDEX)) {
        throw new AppException(
          'EMAIL_TAKEN',
          'An account with this email already exists',
          HttpStatus.CONFLICT,
        );
      }
      throw error;
    }
  }

  async recordLogin(id: string, at: Date): Promise<void> {
    await this.users.update(id, { lastLoginAt: at });
  }
}
