import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { ApiPaginatedResponse } from '../common/pagination/api-paginated-response';
import { UserRole } from '../users/user.entity';
import { StaffPaymentsQueryDto } from './dto/payment-queries.dto';
import { RecordPaymentDto, RejectPaymentDto } from './dto/payment-requests.dto';
import { StaffPaymentDto } from './dto/payment-responses.dto';
import { PaymentsService } from './payments.service';
import { proofBodySchema, proofUpload, toUpload } from './proof-upload';

/** What operators and admins do with payments: work the verification queue, or record money themselves. */
@ApiTags('staff')
@ApiBearerAuth()
@Roles(UserRole.Operator, UserRole.Admin)
@Controller('staff')
export class StaffPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('payments')
  @ApiOperation({
    summary: 'The verification queue',
    description:
      'Payments waiting for a decision, oldest first. `status` shows the decided ones instead; `q` looks in the order code and the customer name.',
  })
  @ApiPaginatedResponse(StaffPaymentDto)
  @ApiForbiddenResponse({ description: 'FORBIDDEN: customers cannot.' })
  queue(@Query() query: StaffPaymentsQueryDto) {
    return this.payments.queue(query);
  }

  @HttpCode(HttpStatus.OK)
  @Post('payments/:id/approve')
  @ApiOperation({
    summary: 'Approve a proof',
    description:
      'The payment counts towards the order. If it reaches the deposit, the date is locked for the order, unless another order has taken the last place first (`DATE_TAKEN`) or the team closed the day (`DATE_CLOSED`): then nothing changes and the payment stays pending.',
  })
  @ApiOkResponse({ type: StaffPaymentDto })
  @ApiNotFoundResponse({ description: 'PAYMENT_NOT_FOUND' })
  @ApiConflictResponse({
    description:
      'PAYMENT_NOT_PENDING (already decided), ORDER_NOT_PAYABLE, DATE_TAKEN or DATE_CLOSED.',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'AMOUNT_EXCEEDS_BALANCE: other payments were approved first and this one is now more than what is owed.',
  })
  approve(
    @CurrentUser() staff: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<StaffPaymentDto> {
    return this.payments.approve(staff, id);
  }

  @HttpCode(HttpStatus.OK)
  @Post('payments/:id/reject')
  @ApiOperation({
    summary: 'Reject a proof',
    description:
      'A reason is required. The customer is emailed the reason and may send another proof.',
  })
  @ApiOkResponse({ type: StaffPaymentDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED: no reason.' })
  @ApiNotFoundResponse({ description: 'PAYMENT_NOT_FOUND' })
  @ApiConflictResponse({ description: 'PAYMENT_NOT_PENDING' })
  reject(
    @CurrentUser() staff: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() request: RejectPaymentDto,
  ): Promise<StaffPaymentDto> {
    return this.payments.reject(staff, id, request);
  }

  @Post('orders/:orderId/payments')
  @UseInterceptors(proofUpload())
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: proofBodySchema({
      method: {
        type: 'string',
        enum: ['bank_transfer', 'cash', 'other'],
        description: 'Without it, a bank transfer.',
      },
    }),
  })
  @ApiOperation({
    summary: 'Record a payment received directly',
    description:
      'For money staff saw themselves (cash, or a transfer on the statement). It is settled at once, by the same routine as an approval, so it locks the date the same way. The proof is optional.',
  })
  @ApiCreatedResponse({ type: StaffPaymentDto })
  @ApiBadRequestResponse({
    description: 'VALIDATION_FAILED or INVALID_FILE_TYPE.',
  })
  @ApiNotFoundResponse({ description: 'ORDER_NOT_FOUND' })
  @ApiConflictResponse({
    description: 'ORDER_NOT_PAYABLE, DATE_TAKEN or DATE_CLOSED.',
  })
  @ApiPayloadTooLargeResponse({ description: 'The file is over 5 MB.' })
  @ApiUnprocessableEntityResponse({
    description:
      'AMOUNT_EXCEEDS_BALANCE, PAID_ON_IN_FUTURE or PAID_ON_BEFORE_ORDER.',
  })
  record(
    @CurrentUser() staff: AuthenticatedUser,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() request: RecordPaymentDto,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<StaffPaymentDto> {
    return this.payments.record(staff, orderId, request, toUpload(file));
  }
}
