import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { User } from '../users/user.entity';

/**
 * One row per refresh token ever issued. A login starts a *family*; each refresh adds the next
 * token to the same family and marks the old one `replaced`. A token is therefore in one of four
 * states: live, replaced (rotated away), revoked (logout or a detected theft) or expired.
 * Only the SHA-256 hash of the token is stored, so a copy of this table cannot be used to log in.
 */
@Entity('refresh_tokens')
@Unique('refresh_tokens_token_hash_uq', ['tokenHash'])
@Index('refresh_tokens_family_idx', ['familyId'])
@Index('refresh_tokens_user_idx', ['userId'])
export class RefreshToken {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  /** Every token descended from one login shares it. Revoking the family ends that session. */
  @Column({ type: 'uuid' })
  familyId: string;

  /** SHA-256 of the random token, in hex. */
  @Column({ type: 'char', length: 64 })
  tokenHash: string;

  @Column({ type: 'timestamptz' })
  expiresAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  revokedAt: Date | null;

  /** Set when this token was exchanged for a new one. Presenting it again is a theft signal. */
  @Column({ type: 'uuid', nullable: true })
  replacedById: string | null;

  @ManyToOne(() => RefreshToken, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'replaced_by_id' })
  replacedBy: RefreshToken | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  userAgent: string | null;

  /** Long enough for an IPv6 address (45 characters). */
  @Column({ type: 'varchar', length: 45, nullable: true })
  ip: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
