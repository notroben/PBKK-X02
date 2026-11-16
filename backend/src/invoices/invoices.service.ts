import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, Repository } from 'typeorm';
import type { AuthenticatedUser } from '../auth/auth.types';
import { Clock } from '../common/clock/clock';
import { AppException } from '../common/exceptions/app.exception';
import type { EnvironmentVariables } from '../config/env.validation';
import { assertCanSee } from '../orders/order-access';
import { Order } from '../orders/order.entity';
import { orderNotFound } from '../orders/orders.errors';
import type { Quote } from '../pricing/quote';
import { invoiceNumber } from './invoice-number';
import type { InvoiceSnapshot } from './invoice-snapshot';
import { Invoice } from './invoice.entity';

const invoiceNotFound = () =>
  new AppException(
    'INVOICE_NOT_FOUND',
    'Invoice not found',
    HttpStatus.NOT_FOUND,
  );

/** What is needed to write the first invoice of a new order. */
export interface OpeningInvoiceInput {
  order: Order;
  /** The city's name, copied in so the invoice never depends on the city's current name. */
  cityName: string;
  /** What the order was priced as: the lines and what is due now. */
  priced: Quote;
}

@Injectable()
export class InvoicesService {
  private readonly company: InvoiceSnapshot['company'];

  constructor(
    @InjectRepository(Invoice) private readonly invoices: Repository<Invoice>,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    private readonly clock: Clock,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.company = {
      name: config.get('COMPANY_NAME', { infer: true }),
      address: config.get('COMPANY_ADDRESS', { infer: true }),
      bankName: config.get('COMPANY_BANK_NAME', { infer: true }),
      bankAccount: config.get('COMPANY_BANK_ACCOUNT', { infer: true }),
      bankHolder: config.get('COMPANY_BANK_HOLDER', { infer: true }),
    };
  }

  /**
   * Issues the opening bill, number `/01`, which says what the order is and how to pay it. Pass the
   * `manager` of the transaction that creates the order: the invoice is then saved, or not,
   * together with the order.
   *
   * What it says is copied into the invoice's `snapshot` here, once. Nothing reads the live order,
   * the catalogue or the company settings when the invoice is shown, so a later price change or a
   * new bank account cannot alter a document the customer already has.
   */
  async issueOpening(
    manager: EntityManager,
    { order, cityName, priced }: OpeningInvoiceInput,
  ): Promise<Invoice> {
    const seq = 1;
    const issuedAt = this.clock.now();
    const number = invoiceNumber(order.code, seq);

    const snapshot: InvoiceSnapshot = {
      number,
      orderCode: order.code,
      issuedAt: issuedAt.toISOString(),
      company: this.company,
      customer: {
        name: order.customerName,
        whatsapp: order.customerWhatsapp,
        billingName: order.billingName,
        billingAddress: order.billingAddress,
      },
      event: {
        date: order.eventDate,
        startTime: order.eventStartTime.slice(0, 5),
        city: cityName,
        address: order.eventAddress,
      },
      items: priced.lines.map((line) => ({
        kind: line.kind,
        label: line.label,
        qty: line.qty,
        unitPrice: line.unitPrice,
        lineTotal: line.lineTotal,
      })),
      total: order.total,
      payment: {
        choice: order.paymentChoice,
        dpRequired: order.dpRequired,
        amountDueNow: priced.amountDueNow,
        balanceDueBy: order.balanceDueBy,
        expiresAt: order.expiresAt.toISOString(),
      },
    };

    return manager.save(
      manager.create(Invoice, {
        orderId: order.id,
        seq,
        number,
        snapshot,
        issuedAt,
      }),
    );
  }

  /** The invoices of one order, oldest first. Nobody but the order's owner and staff may ask. */
  async listForOrder(
    user: Pick<AuthenticatedUser, 'id' | 'role'>,
    orderId: string,
  ): Promise<Invoice[]> {
    const order = await this.orders.findOneBy({ id: orderId });
    if (!order) throw orderNotFound();
    assertCanSee(user, order);
    return this.invoices.find({
      where: { orderId },
      order: { seq: 'ASC', id: 'ASC' },
    });
  }

  /** One invoice, with the order it belongs to. */
  async get(
    user: Pick<AuthenticatedUser, 'id' | 'role'>,
    id: string,
  ): Promise<Invoice> {
    const invoice = await this.invoices.findOne({
      where: { id },
      relations: { order: true },
    });
    if (!invoice) throw invoiceNotFound();
    assertCanSee(user, invoice.order);
    return invoice;
  }

  /**
   * The invoices of one order, **without** checking who is asking. For the orders module, which
   * has already checked that the caller may see the order; a route must use `listForOrder`.
   */
  forOrder(orderId: string): Promise<Invoice[]> {
    return this.invoices.find({
      where: { orderId },
      order: { seq: 'ASC', id: 'ASC' },
    });
  }
}
