import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { rupiahColumn } from '../common/utils/money';
import { Order } from './order.entity';

export type OrderItemKind = 'package' | 'addon';

/**
 * One line of an order: the package, or one add-on. The code, the label and the price are
 * **copied** from the catalogue when the order is placed. There is deliberately no foreign key to
 * the catalogue: an admin may rename or delete a package, and an order placed last month must still
 * say what was bought and what it cost.
 */
@Entity('order_items')
@Index('order_items_order_idx', ['orderId', 'position'])
@Check('order_items_qty_chk', '"qty" > 0')
@Check('order_items_unit_price_chk', '"unit_price" >= 0')
// The database re-does the multiplication, so a bug cannot store a line whose total is wrong.
@Check('order_items_line_total_chk', '"line_total" = "unit_price" * "qty"')
export class OrderItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  orderId: string;

  /** CASCADE: the lines are part of the order. (Orders themselves are never deleted.) */
  @ManyToOne(() => Order, (order) => order.items, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'order_id' })
  order: Order;

  /** The package comes first, then the add-ons in the order the customer listed them. */
  @Column({ type: 'smallint' })
  position: number;

  @Column({
    type: 'enum',
    enum: ['package', 'addon'],
    enumName: 'order_item_kind',
  })
  kind: OrderItemKind;

  /** The catalogue code it was bought under (`classic`, `extra-hour`). */
  @Column({ type: 'varchar', length: 40 })
  refCode: string;

  @Column({ type: 'varchar', length: 80 })
  label: string;

  @Column({ type: 'int' })
  qty: number;

  @Column({ type: 'bigint', transformer: rupiahColumn })
  unitPrice: number;

  @Column({ type: 'bigint', transformer: rupiahColumn })
  lineTotal: number;
}
