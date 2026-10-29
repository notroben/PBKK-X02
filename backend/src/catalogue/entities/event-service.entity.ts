import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

export const SERVICE_SLUG_UNIQUE = 'services_slug_uq';

/**
 * Something a customer can book for an event, such as a photobooth or a 360° video booth. It is
 * called `EventService` in code (the table is `services`) so it is never mistaken for a Nest
 * service class. What it sells is in its packages; the extras it allows are in `ServiceAddon`.
 */
@Entity('services')
@Unique(SERVICE_SLUG_UNIQUE, ['slug'])
export class EventService {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** The address of its page, `/layanan/<slug>`. Lower-case words joined by hyphens. */
  @Column({ type: 'varchar', length: 60 })
  slug: string;

  @Column({ type: 'varchar', length: 80 })
  name: string;

  /** One line for the cards in the catalogue. Empty when there is none. */
  @Column({ type: 'varchar', length: 160, default: '' })
  tagline: string;

  /** Several paragraphs for the service's own page. Empty when there is none. */
  @Column({ type: 'text', default: '' })
  description: string;

  /** Smaller numbers come first in the catalogue. */
  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  /** An inactive service is hidden from visitors but keeps its data, and can be switched back on. */
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
