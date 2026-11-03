import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

export const LOCATION_SLUG_UNIQUE = 'locations_slug_uq';

/**
 * A city where events can be booked, and how many it can run on one day. The capacity is data and
 * not code (design D8, R22): if the team in Surabaya can suddenly run three events a day, an
 * admin changes a number and nothing is deployed.
 */
@Entity('locations')
@Unique(LOCATION_SLUG_UNIQUE, ['slug'])
@Check('locations_capacity_chk', '"daily_capacity" > 0')
export class Location {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** A short name for addresses and tests, such as `surabaya`. */
  @Column({ type: 'varchar', length: 60 })
  slug: string;

  @Column({ type: 'varchar', length: 80 })
  name: string;

  /**
   * How many events the city can run on one ordinary day. A single day can differ
   * (`AvailabilitySlot.capacityOverride`). Never shown to a visitor.
   */
  @Column({ type: 'int' })
  dailyCapacity: number;

  /** A city that is switched off is not offered, but keeps its history. */
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  /** Smaller numbers come first in the list of cities. */
  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
