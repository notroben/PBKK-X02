import { ApiProperty } from '@nestjs/swagger';
import { InvoiceSummaryDto } from '../../invoices/dto/invoice-responses.dto';
import type { Invoice } from '../../invoices/invoice.entity';
import type { Location } from '../../locations/location.entity';
import { PaymentDto } from '../../payments/dto/payment-responses.dto';
import type { Payment } from '../../payments/payment.entity';
import {
  PAYMENT_CHOICES,
  type PaymentChoice,
  type Quote,
} from '../../pricing/quote';
import type { User } from '../../users/user.entity';
import type { OrderItem } from '../order-item.entity';
import { type Order, OrderStatus } from '../order.entity';

/**
 * What the API says about orders. Every class is built field by field, so a column added to an
 * entity stays private until someone decides to expose it.
 */

export class QuoteLineDto {
  @ApiProperty({ enum: ['package', 'addon'] })
  kind: 'package' | 'addon';

  @ApiProperty({ example: 'extra-hour' })
  code: string;

  @ApiProperty({ example: 'Tambah durasi' })
  label: string;

  @ApiProperty({ example: 1 })
  qty: number;

  @ApiProperty({ example: 350_000, description: 'Whole rupiah, for one.' })
  unitPrice: number;

  @ApiProperty({ example: 350_000 })
  lineTotal: number;
}

/** A priced selection. Everything in it was worked out by the server. */
export class QuoteDto {
  @ApiProperty({
    type: [QuoteLineDto],
    description: 'The package first, then the add-ons.',
  })
  lines: QuoteLineDto[];

  @ApiProperty({ example: 1_750_000, description: 'Whole rupiah.' })
  total: number;

  @ApiProperty({ enum: PAYMENT_CHOICES })
  paymentChoice: PaymentChoice;

  @ApiProperty({
    example: 500_000,
    description: 'The deposit that locks the date.',
  })
  dpRequired: number;

  @ApiProperty({
    example: 500_000,
    description: 'What to pay now: the deposit, or the whole total.',
  })
  amountDueNow: number;

  @ApiProperty({
    type: Boolean,
    nullable: true,
    description:
      'Whether a deposit may be chosen for this date. `null` when no date was given.',
  })
  dpAllowed: boolean | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '2026-12-09',
    description: 'For a deposit: when the rest is due.',
  })
  balanceDueBy: string | null;

  static from(quote: Quote): QuoteDto {
    const dto = new QuoteDto();
    dto.lines = quote.lines.map((line) => ({ ...line }));
    dto.total = quote.total;
    dto.paymentChoice = quote.paymentChoice;
    dto.dpRequired = quote.dpRequired;
    dto.amountDueNow = quote.amountDueNow;
    dto.dpAllowed = quote.dpAllowed;
    dto.balanceDueBy = quote.balanceDueBy;
    return dto;
  }
}

export class CityRefDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'surabaya' })
  slug: string;

  @ApiProperty({ example: 'Surabaya' })
  name: string;
}

/** One order in a list. */
export class OrderSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'FM-2026-0142' })
  code: string;

  @ApiProperty({ enum: OrderStatus })
  status: OrderStatus;

  @ApiProperty({ example: '2026-12-12' })
  eventDate: string;

  @ApiProperty({ example: 'Surabaya' })
  city: string;

  @ApiProperty({
    example: 'Photobooth Classic',
    description: 'The package that was ordered.',
  })
  packageLabel: string;

  @ApiProperty({ example: 1_750_000 })
  total: number;

  @ApiProperty({ example: 0, description: 'Verified payments so far.' })
  amountPaid: number;

  @ApiProperty({
    description:
      'True once enough has been paid for the date to be held for this order.',
  })
  dateLocked: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;

  static from(
    order: Order & { location: Location },
    packageLabel: string,
  ): OrderSummaryDto {
    const dto = new OrderSummaryDto();
    dto.id = order.id;
    dto.code = order.code;
    dto.status = order.status;
    dto.eventDate = order.eventDate;
    dto.city = order.location.name;
    dto.packageLabel = packageLabel;
    dto.total = order.total;
    dto.amountPaid = order.amountPaid;
    dto.dateLocked = order.holdsDate;
    dto.createdAt = order.createdAt.toISOString();
    return dto;
  }
}

/** An order in the staff's list: the summary, and who to call. */
export class StaffOrderSummaryDto extends OrderSummaryDto {
  @ApiProperty({ example: 'Budi Santoso' })
  customerName: string;

  @ApiProperty({ example: '6281234567890' })
  customerWhatsapp: string;

  @ApiProperty({ enum: PAYMENT_CHOICES })
  paymentChoice: PaymentChoice;

  static forStaff(
    order: Order & { location: Location },
    packageLabel: string,
  ): StaffOrderSummaryDto {
    const dto = new StaffOrderSummaryDto();
    Object.assign(dto, OrderSummaryDto.from(order, packageLabel));
    dto.customerName = order.customerName;
    dto.customerWhatsapp = order.customerWhatsapp;
    dto.paymentChoice = order.paymentChoice;
    return dto;
  }
}

/** A line of an order, as it was bought. */
export class OrderItemDto extends QuoteLineDto {
  static fromItem(item: OrderItem): OrderItemDto {
    const dto = new OrderItemDto();
    dto.kind = item.kind;
    dto.code = item.refCode;
    dto.label = item.label;
    dto.qty = item.qty;
    dto.unitPrice = item.unitPrice;
    dto.lineTotal = item.lineTotal;
    return dto;
  }
}

class OrderEventDto {
  @ApiProperty({ example: '2026-12-12' })
  date: string;

  @ApiProperty({ example: '19:00' })
  startTime: string;

  @ApiProperty()
  address: string;

  @ApiProperty({ type: CityRefDto })
  city: CityRefDto;
}

class OrderContactDto {
  @ApiProperty()
  name: string;

  @ApiProperty({ example: '6281234567890' })
  whatsapp: string;

  @ApiProperty({ type: String, nullable: true })
  billingName: string | null;

  @ApiProperty({ type: String, nullable: true })
  billingAddress: string | null;
}

class OrderPaymentDto {
  @ApiProperty({ enum: PAYMENT_CHOICES })
  choice: PaymentChoice;

  @ApiProperty({
    example: 500_000,
    description: 'The deposit that locks the date.',
  })
  dpRequired: number;

  @ApiProperty({ example: 0, description: 'Verified payments so far.' })
  amountPaid: number;

  @ApiProperty({
    example: 1_750_000,
    description: 'What is still unpaid: the total minus what was paid.',
  })
  balance: number;

  @ApiProperty({ type: String, nullable: true, example: '2026-12-09' })
  balanceDueBy: string | null;
}

class OrderAccountDto {
  @ApiProperty()
  fullName: string;

  @ApiProperty()
  email: string;
}

/** One order in full: what was bought, for when and where, how it is paid, and its invoices. */
export class OrderDetailDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'FM-2026-0142' })
  code: string;

  @ApiProperty({ enum: OrderStatus })
  status: OrderStatus;

  @ApiProperty({ type: OrderEventDto })
  event: OrderEventDto;

  @ApiProperty({ type: OrderContactDto })
  contact: OrderContactDto;

  @ApiProperty({
    type: OrderAccountDto,
    description: 'The account that placed the order.',
  })
  account: OrderAccountDto;

  @ApiProperty({ type: [OrderItemDto] })
  items: OrderItemDto[];

  @ApiProperty({ example: 1_750_000 })
  total: number;

  @ApiProperty({ type: OrderPaymentDto })
  payment: OrderPaymentDto;

  @ApiProperty({
    description:
      'True once enough has been paid for the date to be held for this order. Placing an order does not hold it.',
  })
  dateLocked: boolean;

  @ApiProperty({
    format: 'date-time',
    description: 'When the unpaid order lapses.',
  })
  expiresAt: string;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  cancelledAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  cancelReason: string | null;

  @ApiProperty({ type: [InvoiceSummaryDto] })
  invoices: InvoiceSummaryDto[];

  @ApiProperty({
    type: [PaymentDto],
    description:
      'Every payment of the order, oldest first: proofs waiting for staff, and accepted, rejected and voided payments.',
  })
  payments: PaymentDto[];

  static from(
    order: Order & { location: Location; items: OrderItem[]; user: User },
    invoices: Invoice[],
    payments: Payment[],
    viewer: { isStaff: boolean },
  ): OrderDetailDto {
    const dto = new OrderDetailDto();
    dto.id = order.id;
    dto.code = order.code;
    dto.status = order.status;
    dto.event = {
      date: order.eventDate,
      startTime: order.eventStartTime.slice(0, 5),
      address: order.eventAddress,
      city: {
        id: order.location.id,
        slug: order.location.slug,
        name: order.location.name,
      },
    };
    dto.contact = {
      name: order.customerName,
      whatsapp: order.customerWhatsapp,
      billingName: order.billingName,
      billingAddress: order.billingAddress,
    };
    dto.account = { fullName: order.user.fullName, email: order.user.email };
    dto.items = [...order.items]
      .sort((a, b) => a.position - b.position)
      .map((item) => OrderItemDto.fromItem(item));
    dto.total = order.total;
    dto.payment = {
      choice: order.paymentChoice,
      dpRequired: order.dpRequired,
      amountPaid: order.amountPaid,
      balance: order.total - order.amountPaid,
      balanceDueBy: order.balanceDueBy,
    };
    dto.dateLocked = order.holdsDate;
    dto.expiresAt = order.expiresAt.toISOString();
    dto.createdAt = order.createdAt.toISOString();
    dto.cancelledAt = order.cancelledAt?.toISOString() ?? null;
    dto.cancelReason = order.cancelReason;
    dto.invoices = invoices.map((invoice) => InvoiceSummaryDto.from(invoice));
    dto.payments = payments.map((payment) =>
      PaymentDto.from(payment, { forStaff: viewer.isStaff }),
    );
    return dto;
  }
}
