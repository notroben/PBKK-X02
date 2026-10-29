import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { rupiahColumn } from '../../common/utils/money';
import { EventService } from './event-service.entity';

export const PACKAGE_CODE_UNIQUE = 'packages_service_code_uq';

/**
 * One thing a service sells: a duration at a price, such as "Basic, 2 hours". Called
 * `ServicePackage` in code because `package` is a reserved word; the table is `packages`.
 * An order copies the label and the price when it is placed, so editing a package never changes
 * an order that already exists.
 */
@Entity('packages')
// The same code can exist under two services ("basic"), but not twice under one.
@Unique(PACKAGE_CODE_UNIQUE, ['serviceId', 'code'])
@Check('packages_price_chk', '"price" >= 0')
@Check('packages_duration_chk', '"duration_hours" BETWEEN 1 AND 24')
export class ServicePackage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  serviceId: string;

  /**
   * RESTRICT: a service that still has packages cannot be deleted. The admin is told to remove
   * the packages first, or to deactivate the service instead (`409 IN_USE`).
   */
  @ManyToOne(() => EventService, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'service_id' })
  service: EventService;

  /** What an order refers to ("basic"). Lower-case words joined by hyphens. */
  @Column({ type: 'varchar', length: 40 })
  code: string;

  @Column({ type: 'varchar', length: 80 })
  label: string;

  @Column({ type: 'smallint' })
  durationHours: number;

  /** Whole rupiah. */
  @Column({ type: 'bigint', transformer: rupiahColumn })
  price: number;

  /** Some add-ons are offered only with the top tier (`ServiceAddon.requiresTopTier`). */
  @Column({ type: 'boolean', default: false })
  isTopTier: boolean;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
