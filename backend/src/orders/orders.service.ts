import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  type EntityManager,
  In,
  MoreThan,
  Repository,
  type SelectQueryBuilder,
} from 'typeorm';
import { AvailabilityService } from '../availability/availability.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { forbidden } from '../auth/auth.errors';
import { CatalogueService } from '../catalogue/catalogue.service';
import { Clock } from '../common/clock/clock';
import {
  offsetOf,
  paginated,
  type Paginated,
} from '../common/pagination/paginated';
import { escapeLike } from '../common/utils/like';
import { todayWib } from '../common/utils/wib-time';
import type { EnvironmentVariables } from '../config/env.validation';
import { InvoicesService } from '../invoices/invoices.service';
import type { Location } from '../locations/location.entity';
import { OutboxService } from '../mail/outbox.service';
import { Payment, PaymentStatus } from '../payments/payment.entity';
import {
  type PaymentChoice,
  type PricingPolicy,
  quote,
  type Quote,
} from '../pricing/quote';
import type {
  CancelOrderDto,
  CreateOrderDto,
  QuoteRequestDto,
} from './dto/order-requests.dto';
import type {
  MyOrdersQueryDto,
  StaffOrdersQueryDto,
} from './dto/order-queries.dto';
import {
  OrderDetailDto,
  OrderSummaryDto,
  StaffOrderSummaryDto,
} from './dto/order-responses.dto';
import { UserRole } from '../users/user.entity';
import { assertCanSee } from './order-access';
import { formatOrderCode } from './order-code';
import { OrderItem } from './order-item.entity';
import { Order, OrderStatus } from './order.entity';
import { phoneFragments, searchWords } from './order-search';
import {
  invalidDateRange,
  orderNotCancellable,
  orderNotFound,
  tooManyOrders,
} from './orders.errors';

const HOUR_MS = 60 * 60 * 1000;
/** The most orders one customer may place in an hour (design §6.5). */
const MAX_ORDERS_PER_HOUR = 10;

/** The orders that are still waiting for money. */
const UNPAID: OrderStatus[] = [
  OrderStatus.AwaitingPayment,
  OrderStatus.PartiallyPaid,
];

/** What a quote and an order share: what was picked, and (optionally, for a quote) where and when. */
interface Selection {
  serviceSlug: string;
  packageCode: string;
  addons: { code: string; qty: number }[];
  paymentChoice: PaymentChoice;
  locationId?: string;
  eventDate?: string;
}

/**
 * Quotes and orders. The one rule that matters most here: a price is never taken from the client.
 * A quote and an order both go through `price`, which reads the catalogue and calls the pure
 * `quote()`, so what the customer was shown is what the server charges.
 */
@Injectable()
export class OrdersService {
  private readonly policy: PricingPolicy;
  private readonly orderValidHours: number;
  private readonly appUrl: string;

  constructor(
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(OrderItem) private readonly items: Repository<OrderItem>,
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly catalogue: CatalogueService,
    private readonly availability: AvailabilityService,
    private readonly invoices: InvoicesService,
    private readonly outbox: OutboxService,
    private readonly clock: Clock,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.policy = {
      dpMinimum: config.get('DP_MINIMUM', { infer: true }),
      balanceDueDays: config.get('BALANCE_DUE_DAYS', { infer: true }),
    };
    this.orderValidHours = config.get('ORDER_VALID_HOURS', { infer: true });
    this.appUrl = config.get('APP_URL', { infer: true });
  }

  /**
   * A priced preview. It changes nothing. Given a city and a date, it also checks that the date
   * can be booked, so a customer is told before filling in the rest of the form.
   */
  async quote(request: QuoteRequestDto): Promise<Quote> {
    if (request.locationId !== undefined && request.eventDate !== undefined) {
      await this.availability.assertBookable(
        request.locationId,
        request.eventDate,
      );
    }
    return this.price(request);
  }

  /**
   * Places an order. In one transaction it writes the order, its lines (copied from the catalogue
   * with their prices), the opening invoice and the "order created" email. If any of them fails,
   * none of them exists afterwards: no order without an invoice, and no email for an order that
   * was never saved.
   *
   * It claims no date. An unpaid order holds nothing (design §5.4): the date locks later, when
   * payments are verified.
   */
  async create(
    user: AuthenticatedUser,
    request: CreateOrderDto,
  ): Promise<OrderDetailDto> {
    const now = this.clock.now();
    await this.assertUnderOrderLimit(user.id, now);
    const city = await this.availability.assertBookable(
      request.locationId,
      request.eventDate,
    );
    const priced = await this.price(request);

    const orderId = await this.dataSource.transaction(async (manager) => {
      const order = await manager.save(
        manager.create(Order, {
          code: await this.nextCode(manager, now),
          userId: user.id,
          customerName: request.customerName,
          customerWhatsapp: request.customerWhatsapp,
          billingName: request.billingName ?? null,
          billingAddress: request.billingAddress ?? null,
          locationId: city.id,
          eventDate: request.eventDate,
          eventStartTime: request.eventStartTime,
          eventAddress: request.eventAddress,
          status: OrderStatus.AwaitingPayment,
          total: priced.total,
          paymentChoice: priced.paymentChoice,
          dpRequired: priced.dpRequired,
          amountPaid: 0,
          balanceDueBy: priced.balanceDueBy,
          expiresAt: new Date(now.getTime() + this.orderValidHours * HOUR_MS),
          holdsDate: false,
          createdAt: now,
        }),
      );
      await manager.save(
        priced.lines.map((line, position) =>
          manager.create(OrderItem, {
            orderId: order.id,
            position,
            kind: line.kind,
            refCode: line.code,
            label: line.label,
            qty: line.qty,
            unitPrice: line.unitPrice,
            lineTotal: line.lineTotal,
          }),
        ),
      );
      const invoice = await this.invoices.issueOpening(manager, {
        order,
        cityName: city.name,
        priced,
      });
      await this.outbox.enqueue(manager, {
        to: user.email,
        template: 'order-created',
        dedupeKey: `order-created:${order.id}`,
        payload: {
          orderUrl: `${this.appUrl}/pesanan/${order.id}`,
          invoice: invoice.snapshot,
        },
      });
      return order.id;
    });

    return this.get(user, orderId);
  }

  /** One order in full. The owner and staff may open it; another customer is refused (`403`). */
  async get(
    user: Pick<AuthenticatedUser, 'id' | 'role'>,
    id: string,
  ): Promise<OrderDetailDto> {
    const order = await this.orders.findOne({
      where: { id },
      relations: { location: true, items: true, user: true },
    });
    if (!order) throw orderNotFound();
    assertCanSee(user, order);
    // Read after the check, so nothing about an order's money leaks to someone who may not see it.
    // An order has a handful of payments at most (a few proofs may wait at once), so no paging.
    const payments = await this.payments.find({
      where: { orderId: order.id },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    return OrderDetailDto.from(
      order,
      await this.invoices.forOrder(order.id),
      payments,
      { isStaff: user.role !== UserRole.Customer },
    );
  }

  /** A customer's own orders, newest first. */
  async listMine(
    user: AuthenticatedUser,
    query: MyOrdersQueryDto,
  ): Promise<Paginated<OrderSummaryDto>> {
    const search = this.orders
      .createQueryBuilder('o')
      .innerJoinAndSelect('o.location', 'location')
      .where('o.userId = :userId', { userId: user.id });

    if (query.status !== undefined) {
      search.andWhere('o.status = :status', { status: query.status });
    }
    this.filterEventDates(search, query.from, query.to);
    if (query.q !== undefined && query.q !== '') {
      search.andWhere(`o.code ILIKE :code ESCAPE '\\'`, {
        code: `%${escapeLike(query.q)}%`,
      });
    }
    // Every ordering ends with the id, or two orders placed in the same instant could swap pages.
    search.orderBy('o.createdAt', 'DESC').addOrderBy('o.id', 'DESC');

    const [orders, total] = await this.pageOf(search, query);
    const labels = await this.packageLabels(orders);
    return paginated(
      orders.map((order) =>
        OrderSummaryDto.from(order, labels.get(order.id) ?? ''),
      ),
      total,
      query,
    );
  }

  /** Every order, for staff, with the filters of design §7.2. */
  async listAll(
    query: StaffOrdersQueryDto,
  ): Promise<Paginated<StaffOrderSummaryDto>> {
    const search = this.orders
      .createQueryBuilder('o')
      .innerJoinAndSelect('o.location', 'location');

    // Every word must be found in the code, the name or the number. The text goes in as a bound
    // parameter, never into the SQL.
    searchWords(query.q).forEach((word, index) => {
      const like = `%${escapeLike(word)}%`;
      const numbers = phoneFragments(word);
      const phoneClauses = numbers.map(
        (_number, n) =>
          `o.customerWhatsapp LIKE :phone${index}_${n} ESCAPE '\\'`,
      );
      const parameters: Record<string, string> = { [`word${index}`]: like };
      numbers.forEach((number, n) => {
        parameters[`phone${index}_${n}`] = `%${escapeLike(number)}%`;
      });
      search.andWhere(
        `(${[
          `o.code ILIKE :word${index} ESCAPE '\\'`,
          `o.customerName ILIKE :word${index} ESCAPE '\\'`,
          ...phoneClauses,
        ].join(' OR ')})`,
        parameters,
      );
    });
    if (query.status !== undefined) {
      search.andWhere('o.status = :status', { status: query.status });
    }
    if (query.locationId !== undefined) {
      search.andWhere('o.locationId = :locationId', {
        locationId: query.locationId,
      });
    }
    this.filterEventDates(search, query.eventFrom, query.eventTo);
    if (query.unpaid === true) {
      search.andWhere('o.status IN (:...unpaid)', { unpaid: UNPAID });
    } else if (query.unpaid === false) {
      search.andWhere('o.status NOT IN (:...unpaid)', { unpaid: UNPAID });
    }
    this.orderBy(search, query.sort);

    const [orders, total] = await this.pageOf(search, query);
    const labels = await this.packageLabels(orders);
    return paginated(
      orders.map((order) =>
        StaffOrderSummaryDto.forStaff(order, labels.get(order.id) ?? ''),
      ),
      total,
      query,
    );
  }

  /**
   * A customer cancels their own order, as long as it is still waiting for its first payment: no
   * money received, and no proof waiting to be checked. The order row is locked first, so that a
   * payment being accepted (or a proof being uploaded) at the same moment, which take the same
   * lock, and this cancellation cannot both go through.
   */
  async cancel(
    user: AuthenticatedUser,
    id: string,
    request: CancelOrderDto,
  ): Promise<OrderDetailDto> {
    await this.dataSource.transaction(async (manager) => {
      const order = await manager.findOne(Order, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) throw orderNotFound();
      if (order.userId !== user.id) throw forbidden();
      // "Nothing paid" is judged by the money, as well as by the status.
      if (
        order.status !== OrderStatus.AwaitingPayment ||
        order.amountPaid > 0
      ) {
        throw orderNotCancellable();
      }
      // A proof that is waiting for staff is money on its way: approving it a moment after the
      // order was cancelled would take money for an order that no longer exists (design §5.3).
      // A rejected proof is not: nothing was received.
      const proofWaiting = await manager.existsBy(Payment, {
        orderId: id,
        status: PaymentStatus.Pending,
      });
      if (proofWaiting) throw orderNotCancellable();

      order.status = OrderStatus.Cancelled;
      order.cancelledAt = this.clock.now();
      order.cancelReason = request.reason || null;
      await manager.save(order);
    });
    return this.get(user, id);
  }

  // ---- shared pieces ----------------------------------------------------------------------------

  /**
   * Reads the catalogue and prices the selection with the pure function. The only door to a
   * price, for both a quote and an order.
   */
  private async price(selection: Selection): Promise<Quote> {
    const { pkg, offers } = await this.catalogue.loadForPricing(
      selection.serviceSlug,
      selection.packageCode,
    );
    return quote(
      {
        addons: selection.addons,
        paymentChoice: selection.paymentChoice,
        eventDate: selection.eventDate,
      },
      pkg,
      offers,
      this.policy,
      todayWib(this.clock.now()),
    );
  }

  /** The next order code, `FM-2026-0142`, from the database sequence (design §5.1). */
  private async nextCode(manager: EntityManager, now: Date): Promise<string> {
    const [row] = await manager.query<{ n: string }[]>(
      `SELECT nextval('order_code_seq') AS n`,
    );
    return formatOrderCode(todayWib(now).slice(0, 4), Number(row.n));
  }

  /**
   * One customer cannot place more than ten orders an hour: a bound on abuse, not on real use. It
   * counts orders in the database, not requests in the throttler, because the throttler runs
   * before the user is known (it would count per address, and an office shares one).
   */
  private async assertUnderOrderLimit(
    userId: string,
    now: Date,
  ): Promise<void> {
    const recent = await this.orders.countBy({
      userId,
      createdAt: MoreThan(new Date(now.getTime() - HOUR_MS)),
    });
    if (recent >= MAX_ORDERS_PER_HOUR) throw tooManyOrders();
  }

  private filterEventDates(
    search: SelectQueryBuilder<Order>,
    from: string | undefined,
    to: string | undefined,
  ): void {
    // Dates are text `YYYY-MM-DD`, which sorts the same as the dates themselves.
    if (from !== undefined && to !== undefined && from > to) {
      throw invalidDateRange();
    }
    if (from !== undefined) {
      search.andWhere('o.eventDate >= :from', { from });
    }
    if (to !== undefined) {
      search.andWhere('o.eventDate <= :to', { to });
    }
  }

  private orderBy(
    search: SelectQueryBuilder<Order>,
    sort: StaffOrdersQueryDto['sort'],
  ): void {
    switch (sort) {
      case 'oldest':
        search.orderBy('o.createdAt', 'ASC');
        break;
      case 'event':
        search
          .orderBy('o.eventDate', 'ASC')
          .addOrderBy('o.eventStartTime', 'ASC');
        break;
      case '-event':
        search
          .orderBy('o.eventDate', 'DESC')
          .addOrderBy('o.eventStartTime', 'DESC');
        break;
      default:
        search.orderBy('o.createdAt', 'DESC');
    }
    // Last, so equal keys always come out in the same order and paging never repeats or skips one.
    search.addOrderBy('o.id', 'ASC');
  }

  private pageOf(
    search: SelectQueryBuilder<Order>,
    query: { page: number; limit: number },
  ): Promise<[Order[], number]> {
    return search.offset(offsetOf(query)).limit(query.limit).getManyAndCount();
  }

  /** The package of each order, for the lists ("Photobooth Classic"). One query for the whole page. */
  private async packageLabels(orders: Order[]): Promise<Map<string, string>> {
    if (orders.length === 0) return new Map();
    const lines = await this.items.find({
      where: { orderId: In(orders.map((order) => order.id)), kind: 'package' },
    });
    return new Map(lines.map((line) => [line.orderId, line.label]));
  }
}
