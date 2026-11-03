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
import { Location } from '../locations/location.entity';

export const SLOT_UNIQUE = 'availability_slots_location_date_uq';

/**
 * What is special about one city on one day. A row exists only for a day that has something to
 * record: staff closed it, an admin gave it its own capacity, or an order claimed it (Phase 5).
 * **No row means an ordinary open day**, so the table stays small and a new city needs no setup.
 *
 * It also serves as the lock for claiming a day. Whoever holds this row's lock is the only one
 * counting and claiming that day at that moment (design §5.4). The unique pair below is what
 * makes "make sure the row exists" safe to run from two requests at once.
 *
 * It does not store how many orders hold the day. That number is counted when it is needed, so it
 * cannot drift out of step with the orders themselves.
 */
@Entity('availability_slots')
@Unique(SLOT_UNIQUE, ['locationId', 'date'])
@Check(
  'availability_slots_capacity_chk',
  '"capacity_override" IS NULL OR "capacity_override" > 0',
)
export class AvailabilitySlot {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  locationId: string;

  /** A city's calendar goes with the city. (A city with orders cannot be deleted at all.) */
  @ManyToOne(() => Location, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'location_id' })
  location: Location;

  /** The day, written `2026-12-25`. A calendar date, not an instant (design §5.1). */
  @Column({ type: 'date' })
  date: string;

  /** Staff closed the day. To a visitor it looks the same as a day with no room left. */
  @Column({ type: 'boolean', default: false })
  isBlocked: boolean;

  /** This day's own capacity, or null to use the city's. */
  @Column({ type: 'int', nullable: true })
  capacityOverride: number | null;

  /** Why the day is closed, for staff. Never sent to a visitor. */
  @Column({ type: 'varchar', length: 200, nullable: true })
  note: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
