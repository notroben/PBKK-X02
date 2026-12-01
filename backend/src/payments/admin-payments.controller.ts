import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../users/user.entity';
import { VoidPaymentDto } from './dto/payment-requests.dto';
import { StaffPaymentDto } from './dto/payment-responses.dto';
import { PaymentsService } from './payments.service';

/** What only an admin may do with a payment: take it back. Operators get `403` (design §6.2). */
@ApiTags('admin-payments')
@ApiBearerAuth()
@Roles(UserRole.Admin)
@Controller('admin/payments')
export class AdminPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @HttpCode(HttpStatus.OK)
  @Post(':id/void')
  @ApiOperation({
    summary: 'Void a payment that was recorded in error',
    description:
      'The payment stays as a record but no longer counts: its invoice is marked void, the amount paid and the status of the order are worked out again, and the date is released if less than the deposit is left. Payments are voided newest first. Nothing is refunded and no email is sent.',
  })
  @ApiOkResponse({ type: StaffPaymentDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED: no reason.' })
  @ApiForbiddenResponse({
    description: 'FORBIDDEN: operators and customers cannot.',
  })
  @ApiNotFoundResponse({ description: 'PAYMENT_NOT_FOUND' })
  @ApiConflictResponse({
    description:
      'PAYMENT_NOT_SETTLED (pending, rejected or already voided) or PAYMENT_NOT_LATEST (a newer payment must be voided first).',
  })
  voidPayment(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() request: VoidPaymentDto,
  ): Promise<StaffPaymentDto> {
    return this.payments.voidPayment(admin, id, request);
  }
}
