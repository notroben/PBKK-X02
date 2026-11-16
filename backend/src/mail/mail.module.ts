import { Module } from '@nestjs/common';
import { MailTransport, SmtpMailTransport } from './mail-transport';
import { OutboxService } from './outbox.service';
import { TemplateRenderer } from './template-renderer';

/**
 * Email through an outbox. Other modules import this and call `OutboxService.enqueue`; the worker
 * that sends is in `TasksModule`. The transport is bound to SMTP here and replaced in tests.
 */
@Module({
  providers: [
    OutboxService,
    TemplateRenderer,
    { provide: MailTransport, useClass: SmtpMailTransport },
  ],
  exports: [OutboxService],
})
export class MailModule {}
