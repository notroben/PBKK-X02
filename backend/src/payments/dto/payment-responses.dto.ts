import { ApiProperty } from '@nestjs/swagger';
import type { Location } from '../../locations/location.entity';
import { type Order, OrderStatus } from '../../orders/order.entity';
import { type Payment, PaymentMethod, PaymentStatus } from '../payment.entity';

/**
 * What the API says about payments. Built field by field, so a column added to the entity (who
 * reviewed it, the id of the stored file) stays private until someone decides to expose it.
 */

/** One payment of an order, as the customer and the staff see it on the order page. */
export class PaymentDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 500_000, description: 'Whole rupiah.' })
  amount: number;

  @ApiProperty({ enum: PaymentMethod })
  method: PaymentMethod;

  @ApiProperty({
    enum: PaymentStatus,
    description:
      '`pending`: waiting for staff. `settled`: accepted, counted in what the order has paid. `rejected`: not accepted, with a reason. `voided`: accepted once, then taken back by an admin; no longer counted.',
  })
  status: PaymentStatus;

  @ApiProperty({
    example: '2026-12-03',
    description: 'The day the money was sent.',
  })
  paidOn: string;

  @ApiProperty({
    description:
      'Whether a proof file is attached (`GET /payments/:id/proof`).',
  })
  hasProof: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Why it was rejected. Only a rejected payment has one.',
  })
  rejectReason: string | null;

  @ApiProperty({ format: 'date-time' })
  submittedAt: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When staff decided it. `null` while it is pending.',
  })
  reviewedAt: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When an admin voided it. Only a voided payment has one.',
  })
  voidedAt: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Why it was voided. Sent to staff only: a customer always gets `null`.',
  })
  voidReason: string | null;

  /** Pass `forStaff` to include what only the team may read. Left out, the safe answer. */
  static from(payment: Payment, { forStaff = false } = {}): PaymentDto {
    const dto = new PaymentDto();
    dto.id = payment.id;
    dto.amount = payment.amount;
    dto.method = payment.method;
    dto.status = payment.status;
    dto.paidOn = payment.paidOn;
    dto.hasProof = payment.proofFileId !== null;
    dto.rejectReason = payment.rejectReason;
    dto.submittedAt = payment.createdAt.toISOString();
    dto.reviewedAt = payment.reviewedAt?.toISOString() ?? null;
    dto.voidedAt = payment.voidedAt?.toISOString() ?? null;
    dto.voidReason = forStaff ? payment.voidReason : null;
    return dto;
  }
}

/** The order a payment is for, as much as the staff need to decide on it. */
class PaymentOrderDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'FM-2026-0142' })
  code: string;

  @ApiProperty({ enum: OrderStatus })
  status: OrderStatus;

  @ApiProperty({ example: 1_750_000 })
  total: number;

  @ApiProperty({ example: 0, description: 'Settled payments so far.' })
  amountPaid: number;

  @ApiProperty({
    example: 500_000,
    description: 'The deposit that locks the date.',
  })
  dpRequired: number;

  @ApiProperty({ description: 'Whether the order holds its date.' })
  dateLocked: boolean;

  @ApiProperty({ example: '2026-12-12' })
  eventDate: string;

  @ApiProperty({ example: 'Surabaya' })
  city: string;

  @ApiProperty({ example: 'Budi Santoso' })
  customerName: string;

  @ApiProperty({ example: '6281234567890' })
  customerWhatsapp: string;
}

/** A payment in the verification queue: the payment, and the order it is for. */
export class StaffPaymentDto extends PaymentDto {
  @ApiProperty({ type: PaymentOrderDto })
  order: PaymentOrderDto;

  static forStaff(
    payment: Payment & { order: Order & { location: Location } },
  ): StaffPaymentDto {
    const dto = new StaffPaymentDto();
    Object.assign(dto, PaymentDto.from(payment, { forStaff: true }));
    const { order } = payment;
    dto.order = {
      id: order.id,
      code: order.code,
      status: order.status,
      total: order.total,
      amountPaid: order.amountPaid,
      dpRequired: order.dpRequired,
      dateLocked: order.holdsDate,
      eventDate: order.eventDate,
      city: order.location.name,
      customerName: order.customerName,
      customerWhatsapp: order.customerWhatsapp,
    };
    return dto;
  }
}
