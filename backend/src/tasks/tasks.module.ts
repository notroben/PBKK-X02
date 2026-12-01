import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { OrdersModule } from '../orders/orders.module';
import { TasksService } from './tasks.service';

/** The jobs that run on a timer: sending the outbox, and expiring unpaid orders. */
@Module({
  imports: [MailModule, OrdersModule],
  providers: [TasksService],
})
export class TasksModule {}
