import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AvailabilityModule } from '../availability/availability.module';
import { FilesModule } from '../files/files.module';
import { InvoicesModule } from '../invoices/invoices.module';
import { MailModule } from '../mail/mail.module';
import { AdminPaymentsController } from './admin-payments.controller';
import { Payment } from './payment.entity';
import { PaymentSettlement } from './payment-settlement';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { StaffPaymentsController } from './staff-payments.controller';

/**
 * Payments: a customer's proof, the staff's decision, and the one routine (`PaymentSettlement`)
 * that turns an accepted payment into money on an order and, when the deposit is reached, a place
 * on the day. Orders, invoices and the calendar are touched only through their own services.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Payment]),
    AvailabilityModule,
    FilesModule,
    InvoicesModule,
    MailModule,
  ],
  controllers: [
    PaymentsController,
    StaffPaymentsController,
    AdminPaymentsController,
  ],
  providers: [PaymentsService, PaymentSettlement],
})
export class PaymentsModule {}
