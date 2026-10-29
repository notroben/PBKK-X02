import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { rupiahColumn } from '../../common/utils/money';

export const ADDON_CODE_UNIQUE = 'addons_code_uq';

/**
 * An extra a customer can add to a package, such as another hour. It is defined once and then
 * switched on per service (`ServiceAddon`). Priced per unit; the number of units is the
 * customer's choice, within the limits below.
 */
@Entity('addons')
@Unique(ADDON_CODE_UNIQUE, ['code'])
@Check('addons_price_chk', '"price" >= 0')
@Check('addons_max_qty_chk', '"max_qty" IS NULL OR "max_qty" >= 1')
export class Addon {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** What an order refers to ("extra-hour"). Lower-case words joined by hyphens. */
  @Column({ type: 'varchar', length: 40 })
  code: string;

  @Column({ type: 'varchar', length: 80 })
  label: string;

  /** Whole rupiah, for one unit. */
  @Column({ type: 'bigint', transformer: rupiahColumn })
  price: number;

  /** What one unit is called: "jam", "set". */
  @Column({ type: 'varchar', length: 30 })
  unit: string;

  /** The most units one order may take. `null` means no fixed cap. */
  @Column({ type: 'int', nullable: true })
  maxQty: number | null;

  /** When true, the units cannot exceed the package's hours (one extra hour per hour booked, at most). */
  @Column({ type: 'boolean', default: false })
  capByDuration: boolean;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
