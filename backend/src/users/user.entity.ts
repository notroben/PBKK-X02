import { Exclude } from 'class-transformer';
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** customer = a buyer · operator = day-to-day staff · admin = owner-level (TECHNICAL_DESIGN.md §6.2). */
export enum UserRole {
  Customer = 'customer',
  Operator = 'operator',
  Admin = 'admin',
}

/** `invited` joins this list if staff invitations are built (U-19). */
export enum UserStatus {
  Active = 'active',
  Disabled = 'disabled',
}

/**
 * One account per email, ignoring case. TypeORM cannot declare an index on an expression, so the
 * migration creates it by hand; the `synchronize: false` declaration below only tells TypeORM
 * that the index exists and is not its to drop.
 */
export const USER_EMAIL_UNIQUE_INDEX = 'users_email_lower_uq';

@Entity('users')
@Index(USER_EMAIL_UNIQUE_INDEX, { synchronize: false })
// A customer is reached on WhatsApp; staff accounts do not need a number.
@Check(
  'users_customer_whatsapp_chk',
  `"role" <> 'customer' OR "whatsapp" IS NOT NULL`,
)
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Stored lower-case. */
  @Column({ type: 'varchar', length: 254 })
  email: string;

  /**
   * argon2id. Never loaded unless a query asks for it (`select: false`) and never serialised
   * (`@Exclude`): two independent reasons it cannot reach a response.
   */
  @Exclude()
  @Column({ type: 'varchar', length: 255, select: false })
  passwordHash: string;

  @Column({ type: 'varchar', length: 100 })
  fullName: string;

  /** Digits in international form, for example 6281234567890. */
  @Column({ type: 'varchar', length: 15, nullable: true })
  whatsapp: string | null;

  @Column({
    type: 'enum',
    enum: UserRole,
    enumName: 'user_role',
    default: UserRole.Customer,
  })
  role: UserRole;

  @Column({
    type: 'enum',
    enum: UserStatus,
    enumName: 'user_status',
    default: UserStatus.Active,
  })
  status: UserStatus;

  @Column({ type: 'timestamptz', nullable: true })
  lastLoginAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
