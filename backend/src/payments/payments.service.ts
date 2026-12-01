import type { ReadStream } from 'node:fs';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  type EntityManager,
  In,
  MoreThan,
  Repository,
} from 'typeorm';
import { forbidden } from '../auth/auth.errors';
import type { AuthenticatedUser } from '../auth/auth.types';
import { Clock } from '../common/clock/clock';
import {
  offsetOf,
  paginated,
  type Paginated,
} from '../common/pagination/paginated';
import { escapeLike } from '../common/utils/like';
import { todayWib } from '../common/utils/wib-time';
import type { EnvironmentVariables } from '../config/env.validation';
import { fileRequired } from '../files/files.errors';
import { FilesService, type Upload } from '../files/files.service';
import type { StoredFile } from '../files/stored-file.entity';
import { Location } from '../locations/location.entity';
import { OutboxService } from '../mail/outbox.service';
import { assertCanSee } from '../orders/order-access';
import { extendedDeadline } from '../orders/order-deadline';
import { searchWords } from '../orders/order-search';
import { Order, OrderStatus } from '../orders/order.entity';
import { invalidDateRange, orderNotFound } from '../orders/orders.errors';
import { User, UserRole, UserStatus } from '../users/user.entity';
import type {
  RecordPaymentDto,
  RejectPaymentDto,
  SubmitProofDto,
  VoidPaymentDto,
} from './dto/payment-requests.dto';
import type { StaffPaymentsQueryDto } from './dto/payment-queries.dto';
import { PaymentDto, StaffPaymentDto } from './dto/payment-responses.dto';
import { PaymentSettlement } from './payment-settlement';
import { Payment, PaymentMethod, PaymentStatus } from './payment.entity';
import {
  amountExceedsBalance,
  orderNotPayable,
  paidOnBeforeOrder,
  paidOnInFuture,
  paymentNotFound,
  paymentNotPending,
  proofNotFound,
  tooManyPendingProofs,
  tooManyUploads,
} from './payments.errors';

/** The largest proof file: 5 MB (design §6.4). The upload pipeline refuses more with `413`. */
export const MAX_PROOF_BYTES = 5 * 1024 * 1024;

const HOUR_MS = 60 * 60 * 1000;
/** The most proofs one customer may upload in an hour (design §6.5). */
const MAX_UPLOADS_PER_HOUR = 10;

/** A proof ready to be sent to the person who asked for it. */
export interface ProofFile {
  stream: ReadStream;
  size: number;
  mimeType: string;
  /** A name made on the server (the order code and the extension), never the client's. */
  downloadName: string;
}

/**
 * Payments: a customer's proof, and what staff do with it. Everything that changes an order's
 * money or a payment's state happens inside one transaction that first **locks the order's row**
 * (`SELECT … FOR UPDATE`), so submitting, approving, rejecting, voiding, cancelling and expiring
 * take turns. The date lock itself, and the rules that make a payment count (or stop counting),
 * live in `PaymentSettlement`.
 */
@Injectable()
export class PaymentsService {
  private readonly maxPendingProofs: number;
  private readonly orderValidHours: number;
  private readonly appUrl: string;

  constructor(
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly files: FilesService,
    private readonly settlement: PaymentSettlement,
    private readonly outbox: OutboxService,
    private readonly clock: Clock,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.maxPendingProofs = config.get('MAX_PENDING_PROOFS_PER_ORDER', {
      infer: true,
    });
    this.orderValidHours = config.get('ORDER_VALID_HOURS', { infer: true });
    this.appUrl = config.get('APP_URL', { infer: true });
  }

  // ---- the customer ---------------------------------------------------------------------------

  /**
   * A customer says "I paid this much, on this day" and attaches the proof. The payment is
   * `pending`: nothing about the order changes until staff approve it. Staff are emailed.
   *
   * Refused in this order, cheapest first: no file, a file that is not an image or a PDF, too many
   * uploads this hour; then, with the order locked: someone else's order, an order that cannot
   * take a payment, a date that makes no sense, more than is owed, too many proofs already waiting.
   */
  async submitProof(
    user: AuthenticatedUser,
    orderId: string,
    request: SubmitProofDto,
    upload: Upload | undefined,
  ): Promise<PaymentDto> {
    if (!upload) throw fileRequired();
    this.files.assertAcceptable(upload);
    const now = this.clock.now();
    await this.assertUnderUploadLimit(user.id, now);

    const written: StoredFile[] = [];
    try {
      const payment = await this.dataSource.transaction(async (manager) => {
        const order = await this.lockOrder(manager, orderId);
        if (order.userId !== user.id) throw forbidden();
        this.assertPayable(order);
        this.assertPaidOnPossible(request.paidOn, order, now);
        this.assertWithinBalance(order, request.amount);
        await this.assertRoomForAnotherProof(manager, order);

        const proof = await this.files.savePrivate(manager, upload, user.id);
        written.push(proof);
        const saved = await manager.save(
          manager.create(Payment, {
            orderId: order.id,
            method: PaymentMethod.BankTransfer,
            amount: request.amount,
            status: PaymentStatus.Pending,
            paidOn: request.paidOn,
            proofFileId: proof.id,
            submittedBy: user.id,
            createdAt: now,
          }),
        );
        await this.alertStaff(manager, order, saved);
        return saved;
      });
      return PaymentDto.from(payment);
    } catch (error) {
      // The transaction rolled back, so no row points at the file: do not leave it behind.
      await Promise.all(written.map((file) => this.files.discard(file)));
      throw error;
    }
  }

  // ---- staff ----------------------------------------------------------------------------------

  /** Staff record money they received themselves. It is settled at once (same routine as an approval). */
  async record(
    staff: AuthenticatedUser,
    orderId: string,
    request: RecordPaymentDto,
    upload: Upload | undefined,
  ): Promise<StaffPaymentDto> {
    if (upload) this.files.assertAcceptable(upload);
    const now = this.clock.now();

    const written: StoredFile[] = [];
    try {
      const paymentId = await this.dataSource.transaction(async (manager) => {
        const order = await this.lockOrder(manager, orderId);
        this.assertPaidOnPossible(request.paidOn, order, now);

        const proof = upload
          ? await this.files.savePrivate(manager, upload, staff.id)
          : null;
        if (proof) written.push(proof);

        const payment = manager.create(Payment, {
          orderId: order.id,
          method: request.method,
          amount: request.amount,
          status: PaymentStatus.Pending,
          paidOn: request.paidOn,
          proofFileId: proof?.id ?? null,
          submittedBy: staff.id,
          createdAt: now,
        });
        await this.settlement.settle(manager, order, payment, staff);
        return payment.id;
      });
      return await this.staffView(paymentId);
    } catch (error) {
      await Promise.all(written.map((file) => this.files.discard(file)));
      throw error;
    }
  }

  /**
   * Staff accept a customer's proof: the payment counts, the order's status follows, and if this
   * payment reaches the deposit the date is locked for the order. If the date has meanwhile been
   * taken (`DATE_TAKEN`) or closed (`DATE_CLOSED`) nothing changes at all and the payment stays
   * pending, for staff to reject with a reason or sort out with the customer.
   */
  async approve(
    staff: AuthenticatedUser,
    paymentId: string,
  ): Promise<StaffPaymentDto> {
    await this.dataSource.transaction(async (manager) => {
      const { order, payment } = await this.lockPending(manager, paymentId);
      await this.settlement.settle(manager, order, payment, staff);
    });
    return this.staffView(paymentId);
  }

  /** Staff turn a proof down, with a reason the customer reads and an email that says so. The customer may send another. */
  async reject(
    staff: AuthenticatedUser,
    paymentId: string,
    request: RejectPaymentDto,
  ): Promise<StaffPaymentDto> {
    await this.dataSource.transaction(async (manager) => {
      const { order, payment } = await this.lockPending(manager, paymentId);

      payment.status = PaymentStatus.Rejected;
      payment.reviewedBy = staff.id;
      payment.reviewedAt = this.clock.now();
      payment.rejectReason = request.reason;
      await manager.save(payment);

      // The customer is invited to send another proof, so an unpaid order must not lapse under them.
      if (order.status === OrderStatus.AwaitingPayment) {
        order.expiresAt = extendedDeadline(
          order.expiresAt,
          this.clock.now(),
          this.orderValidHours,
        );
        await manager.save(order);
      }

      const customer = await manager.findOneByOrFail(User, {
        id: order.userId,
      });
      await this.outbox.enqueue(manager, {
        to: customer.email,
        template: 'payment-rejected',
        dedupeKey: `payment-rejected:${payment.id}`,
        payload: {
          orderUrl: `${this.appUrl}/pesanan/${order.id}`,
          orderCode: order.code,
          customerName: order.customerName,
          amount: payment.amount,
          paidOn: payment.paidOn,
          reason: request.reason,
        },
      });
    });
    return this.staffView(paymentId);
  }

  // ---- the admin --------------------------------------------------------------------------------

  /** An admin takes back an accepted payment that was recorded in error (`PaymentSettlement.reverse`). */
  async voidPayment(
    admin: AuthenticatedUser,
    paymentId: string,
    request: VoidPaymentDto,
  ): Promise<StaffPaymentDto> {
    await this.dataSource.transaction(async (manager) => {
      const { order, payment } = await this.lockPayment(manager, paymentId);
      await this.settlement.reverse(
        manager,
        order,
        payment,
        admin,
        request.reason,
      );
    });
    return this.staffView(paymentId);
  }

  // ---- the lists --------------------------------------------------------------------------------

  /** The verification queue: payments waiting for a decision (or, with `status`, the ones already decided). */
  async queue(
    query: StaffPaymentsQueryDto,
  ): Promise<Paginated<StaffPaymentDto>> {
    const search = this.payments
      .createQueryBuilder('p')
      .innerJoinAndSelect('p.order', 'o')
      .innerJoinAndSelect('o.location', 'location')
      .where('p.status = :status', {
        status: query.status ?? PaymentStatus.Pending,
      });

    // Every word must be found in the order code or the customer's name; the text is a bound
    // parameter, never part of the SQL, and `%` and `_` in it are the characters themselves.
    searchWords(query.q).forEach((word, index) => {
      search.andWhere(
        `(o.code ILIKE :word${index} ESCAPE '\\' OR o.customerName ILIKE :word${index} ESCAPE '\\')`,
        { [`word${index}`]: `%${escapeLike(word)}%` },
      );
    });
    if (
      query.from !== undefined &&
      query.to !== undefined &&
      query.from > query.to
    ) {
      throw invalidDateRange();
    }
    if (query.from !== undefined) {
      search.andWhere('p.paidOn >= :from', { from: query.from });
    }
    if (query.to !== undefined) {
      search.andWhere('p.paidOn <= :to', { to: query.to });
    }
    // A queue is first come, first served. Ending with the id keeps paging stable.
    const direction = query.sort === 'newest' ? 'DESC' : 'ASC';
    search.orderBy('p.createdAt', direction).addOrderBy('p.id', direction);

    const [payments, total] = await search
      .offset(offsetOf(query))
      .limit(query.limit)
      .getManyAndCount();
    return paginated(
      payments.map((payment) =>
        StaffPaymentDto.forStaff(
          payment as Payment & { order: Order & { location: Location } },
        ),
      ),
      total,
      query,
    );
  }

  // ---- the proof file ---------------------------------------------------------------------------

  /**
   * Opens the proof of a payment for the order's owner or for staff. Anyone else is `403`, and the
   * file is never reachable by any other route: it lives outside every static folder.
   */
  async openProof(
    user: Pick<AuthenticatedUser, 'id' | 'role'>,
    paymentId: string,
  ): Promise<ProofFile> {
    const payment = await this.payments.findOne({
      where: { id: paymentId },
      relations: { order: true, proofFile: true },
    });
    if (!payment) throw paymentNotFound();
    assertCanSee(user, payment.order);
    if (!payment.proofFile) throw proofNotFound();

    const { stream, size } = await this.files.openPrivate(payment.proofFile);
    const extension = payment.proofFile.storedName.split('.').pop() ?? 'bin';
    return {
      stream,
      size,
      mimeType: payment.proofFile.mimeType,
      downloadName: `bukti-${payment.order.code}.${extension}`,
    };
  }

  // ---- shared pieces ----------------------------------------------------------------------------

  /** Reads the order and locks its row until the transaction ends. Everything on this order now takes turns. */
  private async lockOrder(
    manager: EntityManager,
    orderId: string,
  ): Promise<Order> {
    const order = await manager.findOne(Order, {
      where: { id: orderId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!order) throw orderNotFound();
    return order;
  }

  /**
   * Finds a payment, locks its order, and reads the payment *again* under the lock, so that what is
   * returned is how things are now: nobody can change them until this transaction ends.
   */
  private async lockPayment(
    manager: EntityManager,
    paymentId: string,
  ): Promise<{ order: Order; payment: Payment }> {
    const found = await manager.findOneBy(Payment, { id: paymentId });
    if (!found) throw paymentNotFound();
    const order = await this.lockOrder(manager, found.orderId);
    const payment = await manager.findOneByOrFail(Payment, { id: paymentId });
    return { order, payment };
  }

  /**
   * The same, for a payment that still has to be decided. Two staff pressing "approve" at once
   * cannot both act on it: the second waits for the first to finish, sees it decided, and is refused.
   */
  private async lockPending(
    manager: EntityManager,
    paymentId: string,
  ): Promise<{ order: Order; payment: Payment }> {
    const locked = await this.lockPayment(manager, paymentId);
    if (locked.payment.status !== PaymentStatus.Pending) {
      throw paymentNotPending();
    }
    return locked;
  }

  private assertPayable(order: Order): void {
    if (
      order.status !== OrderStatus.AwaitingPayment &&
      order.status !== OrderStatus.PartiallyPaid
    ) {
      throw orderNotPayable();
    }
  }

  /** Not more than is still owed. (Checked again when the payment is approved: other payments may land first.) */
  private assertWithinBalance(order: Order, amount: number): void {
    const balance = order.total - order.amountPaid;
    if (amount > balance) throw amountExceedsBalance(balance);
  }

  /** Money cannot be sent tomorrow, nor before the order existed. Days are Jakarta days. */
  private assertPaidOnPossible(paidOn: string, order: Order, now: Date): void {
    if (paidOn > todayWib(now)) throw paidOnInFuture();
    if (paidOn < todayWib(order.createdAt)) throw paidOnBeforeOrder();
  }

  /** At most `MAX_PENDING_PROOFS_PER_ORDER` proofs of one order wait at the same time. Counted under the order's lock. */
  private async assertRoomForAnotherProof(
    manager: EntityManager,
    order: Order,
  ): Promise<void> {
    const waiting = await manager.countBy(Payment, {
      orderId: order.id,
      status: PaymentStatus.Pending,
    });
    if (waiting >= this.maxPendingProofs) {
      throw tooManyPendingProofs(this.maxPendingProofs);
    }
  }

  /**
   * One customer cannot upload more than ten proofs an hour. Counted in the database, not by the
   * rate limiter: the limiter runs before anyone is identified, so it would count per address,
   * and an office shares one (design §6.5).
   */
  private async assertUnderUploadLimit(
    userId: string,
    now: Date,
  ): Promise<void> {
    const recent = await this.payments.countBy({
      submittedBy: userId,
      createdAt: MoreThan(new Date(now.getTime() - HOUR_MS)),
    });
    if (recent >= MAX_UPLOADS_PER_HOUR) throw tooManyUploads();
  }

  /** Tells every active operator and admin that there is a proof to check. Part of the same transaction as the upload. */
  private async alertStaff(
    manager: EntityManager,
    order: Order,
    payment: Payment,
  ): Promise<void> {
    const staff = await manager.find(User, {
      where: {
        role: In([UserRole.Operator, UserRole.Admin]),
        status: UserStatus.Active,
      },
    });
    if (staff.length === 0) return;
    const city = await manager.findOneByOrFail(Location, {
      id: order.locationId,
    });
    for (const member of staff) {
      await this.outbox.enqueue(manager, {
        to: member.email,
        template: 'proof-submitted',
        dedupeKey: `proof-submitted:${payment.id}:${member.id}`,
        payload: {
          queueUrl: `${this.appUrl}/staf/pembayaran`,
          orderCode: order.code,
          customerName: order.customerName,
          amount: payment.amount,
          paidOn: payment.paidOn,
          eventDate: order.eventDate,
          city: city.name,
        },
      });
    }
  }

  private async staffView(paymentId: string): Promise<StaffPaymentDto> {
    const payment = await this.payments.findOneOrFail({
      where: { id: paymentId },
      relations: { order: { location: true } },
    });
    return StaffPaymentDto.forStaff(payment);
  }
}
