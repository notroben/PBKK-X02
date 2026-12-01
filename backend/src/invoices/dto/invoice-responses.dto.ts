import { ApiProperty } from '@nestjs/swagger';
import type { InvoiceSnapshot } from '../invoice-snapshot';
import { type Invoice, InvoiceStatus } from '../invoice.entity';

/** An invoice in a list: enough to show a link. */
export class InvoiceSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 1, description: '1 is the opening bill.' })
  seq: number;

  @ApiProperty({ example: 'FM/2026/0142/01' })
  number: string;

  @ApiProperty({ format: 'date-time' })
  issuedAt: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The payment this invoice records. `null` for the opening bill.',
  })
  paymentId: string | null;

  @ApiProperty({
    enum: InvoiceStatus,
    description:
      '`void` once the payment it records was voided. The document is unchanged, but no longer counts.',
  })
  status: InvoiceStatus;

  @ApiProperty({
    description:
      'True when this invoice is marked LUNAS: its payment cleared the balance. Never true for a void one.',
  })
  paidInFull: boolean;

  static from(invoice: Invoice): InvoiceSummaryDto {
    const dto = new InvoiceSummaryDto();
    dto.id = invoice.id;
    dto.seq = invoice.seq;
    dto.number = invoice.number;
    dto.issuedAt = invoice.issuedAt.toISOString();
    dto.paymentId = invoice.paymentId;
    dto.status = invoice.status;
    dto.paidInFull =
      invoice.status === InvoiceStatus.Issued &&
      (invoice.snapshot.settlement?.paidInFull ?? false);
    return dto;
  }
}

/**
 * One invoice, as it was issued. Everything the document says is in `snapshot`, frozen when it
 * was issued (design §5.6); the web app draws the invoice from that alone.
 */
export class InvoiceDto extends InvoiceSummaryDto {
  @ApiProperty({ format: 'uuid' })
  orderId: string;

  @ApiProperty({ example: 'FM-2026-0142' })
  orderCode: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'The frozen content: company and bank details, customer, event, items, total and how to pay.',
  })
  snapshot: InvoiceSnapshot;

  static fromInvoice(
    invoice: Invoice & { order: { code: string } },
  ): InvoiceDto {
    const dto = new InvoiceDto();
    Object.assign(dto, InvoiceSummaryDto.from(invoice));
    dto.orderId = invoice.orderId;
    dto.orderCode = invoice.order.code;
    dto.snapshot = invoice.snapshot;
    return dto;
  }
}
