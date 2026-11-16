import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { InvoiceDto, InvoiceSummaryDto } from './dto/invoice-responses.dto';
import { InvoicesService } from './invoices.service';

/**
 * Invoices are read by the order's owner and by staff, and by nobody else. There is no `@Roles`
 * here, since customers and staff both come; `InvoicesService` decides who owns what.
 */
@ApiTags('invoices')
@ApiBearerAuth()
@Controller()
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get('orders/:id/invoices')
  @ApiOperation({ summary: 'The invoices of an order, oldest first' })
  @ApiOkResponse({ type: [InvoiceSummaryDto] })
  @ApiForbiddenResponse({ description: 'FORBIDDEN: it is not your order.' })
  @ApiNotFoundResponse({ description: 'ORDER_NOT_FOUND' })
  async forOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) orderId: string,
  ): Promise<InvoiceSummaryDto[]> {
    const invoices = await this.invoices.listForOrder(user, orderId);
    return invoices.map((invoice) => InvoiceSummaryDto.from(invoice));
  }

  @Get('invoices/:id')
  @ApiOperation({
    summary: 'One invoice, exactly as it was issued',
    description:
      'The content is frozen when the invoice is issued: a later price or bank-account change does not alter it.',
  })
  @ApiOkResponse({ type: InvoiceDto })
  @ApiForbiddenResponse({ description: 'FORBIDDEN: it is not your invoice.' })
  @ApiNotFoundResponse({ description: 'INVOICE_NOT_FOUND' })
  async one(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<InvoiceDto> {
    return InvoiceDto.fromInvoice(await this.invoices.get(user, id));
  }
}
