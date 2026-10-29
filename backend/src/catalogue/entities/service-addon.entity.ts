import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { Addon } from './addon.entity';
import { EventService } from './event-service.entity';

/**
 * Whether one add-on is offered with one service, and on what terms. A service's rules belong to
 * it: deleting the service deletes them. An add-on, on the other hand, cannot be deleted while a
 * service still offers it (`409 IN_USE`).
 */
@Entity('service_addons')
@Index('service_addons_addon_idx', ['addonId'])
export class ServiceAddon {
  @PrimaryColumn({ type: 'uuid' })
  serviceId: string;

  @PrimaryColumn({ type: 'uuid' })
  addonId: string;

  @ManyToOne(() => EventService, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'service_id' })
  service: EventService;

  @ManyToOne(() => Addon, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'addon_id' })
  addon: Addon;

  /** A rule can be kept but switched off, to remember its other setting. */
  @Column({ type: 'boolean', default: true })
  isEnabled: boolean;

  /** Offered only with a package marked `isTopTier`. */
  @Column({ type: 'boolean', default: false })
  requiresTopTier: boolean;
}
