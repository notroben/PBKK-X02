import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AvailabilityModule } from '../availability/availability.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { InvoicesModule } from '../invoices/invoices.module';
import { MailModule } from '../mail/mail.module';
import { OrderItem } from './order-item.entity';
import { Order } from './order.entity';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { StaffOrdersController } from './staff-orders.controller';

/**
 * Quotes and orders. Pricing itself is not a module: `pricing/quote.ts` is a pure function with
 * nothing to inject, and this module hands it the rows it needs.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Order, OrderItem]),
    CatalogueModule,
    AvailabilityModule,
    InvoicesModule,
    MailModule,
  ],
  controllers: [OrdersController, StaffOrdersController],
  providers: [OrdersService],
})
export class OrdersModule {}
