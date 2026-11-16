import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order } from '../orders/order.entity';
import { Invoice } from './invoice.entity';
import { InvoicesController } from './invoices.controller';
import { InvoicesService } from './invoices.service';

@Module({
  // `Order` is read, to find out whose an invoice is; the orders module owns writing it.
  imports: [TypeOrmModule.forFeature([Invoice, Order])],
  controllers: [InvoicesController],
  providers: [InvoicesService],
  // The orders module issues an order's opening invoice.
  exports: [InvoicesService],
})
export class InvoicesModule {}
