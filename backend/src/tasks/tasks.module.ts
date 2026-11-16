import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { TasksService } from './tasks.service';

/** The jobs that run on a timer. Today there is one: sending the outbox. */
@Module({
  imports: [MailModule],
  providers: [TasksService],
})
export class TasksModule {}
