import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, MoreThan, Repository } from 'typeorm';
import type { AuthenticatedUser } from '../auth/auth.types';
import { Clock } from '../common/clock/clock';
import { AppException } from '../common/exceptions/app.exception';
import type { EnvironmentVariables } from '../config/env.validation';
import { assertCanSee } from '../orders/order-access';
import { Order } from '../orders/order.entity';
import { orderNotFound } from '../orders/orders.errors';
import type { OrderItem } from '../orders/order-item.entity';
import type { Payment } from '../payments/payment.entity';
import type { Quote } from '../pricing/quote';
import { invoiceNumber } from './invoice-number';
import type { InvoicedPayment, InvoiceSnapshot } from './invoice-snapshot';
import { Invoice, InvoiceStatus } from './invoice.entity';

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

/** What is needed to write the invoice of a payment that was just accepted. */
export interface PaymentInvoiceInput {
  /** The order as it is *after* the payment: `amountPaid` and `status` already updated. */
  order: Order;
  /** The payment this invoice is for, already saved (it needs its id). */
  payment: Payment;
  cityName: string;
  /** The order's lines, as they were bought. */
  items: Pick<
    OrderItem,
    'kind' | 'label' | 'qty' | 'unitPrice' | 'lineTotal'
  >[];
  /** Every settled payment of the order up to and including `payment`, oldest first. */
  settledPayments: Payment[];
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

    const snapshot = this.snapshotOf({
      order,
      cityName,
      seq,
      issuedAt,
      items: priced.lines,
      amountDueNow: priced.amountDueNow,
    });

    return manager.save(
      manager.create(Invoice, {
        orderId: order.id,
        seq,
        number: snapshot.number,
        snapshot,
        issuedAt,
      }),
    );
  }

  /**
   * Issues the invoice of one accepted payment: the next number (`/02`, `/03` …), saying what was
   * paid, everything received so far and what is left. The payment that clears the balance carries
   * `paidInFull`, which the web app prints as LUNAS.
   *
   * Call it inside the transaction that settles the payment, with the order **already locked and
   * updated** (`amountPaid`, `status`): the invoice is then saved, or not, together with the
   * payment. The next number is "highest so far plus one", which is safe because the order's row
   * lock means nobody else is issuing one for this order; the unique `(order_id, seq)` is the
   * backstop if that were ever not true.
   */
  async issueForPayment(
    manager: EntityManager,
    { order, payment, cityName, items, settledPayments }: PaymentInvoiceInput,
  ): Promise<Invoice> {
    const seq = await this.nextSeq(manager, order.id);
    const issuedAt = this.clock.now();
    const listed: InvoicedPayment[] = settledPayments.map((settled) => ({
      amount: settled.amount,
      method: settled.method,
      paidOn: settled.paidOn,
    }));
    const balance = order.total - order.amountPaid;

    const snapshot = this.snapshotOf({
      order,
      cityName,
      seq,
      issuedAt,
      items,
      amountDueNow: balance,
    });
    snapshot.settlement = {
      payment: {
        amount: payment.amount,
        method: payment.method,
        paidOn: payment.paidOn,
      },
      payments: listed,
      totalPaid: order.amountPaid,
      balance,
      paidInFull: balance === 0,
    };

    return manager.save(
      manager.create(Invoice, {
        orderId: order.id,
        paymentId: payment.id,
        seq,
        number: snapshot.number,
        snapshot,
        issuedAt,
      }),
    );
  }

  /**
   * Whether the order has a newer invoice, still valid, than the one of this payment. Call it with
   * the order locked, as everything that issues or voids an invoice of that order does.
   */
  async hasNewerValidInvoice(
    manager: EntityManager,
    paymentId: string,
  ): Promise<boolean> {
    const invoice = await manager.findOneByOrFail(Invoice, { paymentId });
    return manager.existsBy(Invoice, {
      orderId: invoice.orderId,
      status: InvoiceStatus.Issued,
      seq: MoreThan(invoice.seq),
    });
  }

  /**
   * Marks the invoice of a voided payment `void`, in the transaction that voids the payment. What
   * the invoice says is not touched, and its number is never given to another one.
   */
  async voidForPayment(
    manager: EntityManager,
    paymentId: string,
    reason: string,
  ): Promise<void> {
    await manager.update(
      Invoice,
      { paymentId },
      { status: InvoiceStatus.Void, voidReason: reason },
    );
  }

  /** What every invoice of an order says, whichever payment it is for. Written once, then frozen. */
  private snapshotOf(input: {
    order: Order;
    cityName: string;
    seq: number;
    issuedAt: Date;
    items: InvoiceSnapshot['items'];
    amountDueNow: number;
  }): InvoiceSnapshot {
    const { order } = input;
    return {
      number: invoiceNumber(order.code, input.seq),
      orderCode: order.code,
      issuedAt: input.issuedAt.toISOString(),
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
        city: input.cityName,
        address: order.eventAddress,
      },
      items: input.items.map((item) => ({
        kind: item.kind,
        label: item.label,
        qty: item.qty,
        unitPrice: item.unitPrice,
        lineTotal: item.lineTotal,
      })),
      total: order.total,
      payment: {
        choice: order.paymentChoice,
        dpRequired: order.dpRequired,
        amountDueNow: input.amountDueNow,
        balanceDueBy: order.balanceDueBy,
        expiresAt: order.expiresAt.toISOString(),
      },
    };
  }

  private async nextSeq(
    manager: EntityManager,
    orderId: string,
  ): Promise<number> {
    const row = await manager
      .createQueryBuilder(Invoice, 'i')
      .select('COALESCE(MAX(i.seq), 0)', 'highest')
      .where('i.orderId = :orderId', { orderId })
      .getRawOne<{ highest: string | number }>();
    return Number(row?.highest ?? 0) + 1;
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
