import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  StreamableFile,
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
  ApiTooManyRequestsResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../users/user.entity';
import { SubmitProofDto } from './dto/payment-requests.dto';
import { PaymentDto } from './dto/payment-responses.dto';
import { PaymentsService } from './payments.service';
import { proofBodySchema, proofUpload, toUpload } from './proof-upload';

/** A customer pays an order: uploads the proof of a transfer. Staff decide it in `StaffPaymentsController`. */
@ApiTags('payments')
@ApiBearerAuth()
@Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Roles(UserRole.Customer)
  @Post('orders/:orderId/payments')
  @UseInterceptors(proofUpload())
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: proofBodySchema() })
  @ApiOperation({
    summary: 'Upload the proof of a payment',
    description:
      'Say how much you paid and on which day, and attach the proof (JPEG, PNG, WebP or PDF, up to 5 MB, checked by the file’s own first bytes, not its name). The payment is `pending` until staff approve it; nothing about the order changes before that.',
  })
  @ApiCreatedResponse({ type: PaymentDto })
  @ApiBadRequestResponse({
    description:
      'VALIDATION_FAILED, FILE_REQUIRED, or INVALID_FILE_TYPE (the file is not an image or a PDF).',
  })
  @ApiForbiddenResponse({ description: 'FORBIDDEN: it is not your order.' })
  @ApiNotFoundResponse({ description: 'ORDER_NOT_FOUND' })
  @ApiConflictResponse({
    description:
      'ORDER_NOT_PAYABLE (cancelled, expired or already paid) or TOO_MANY_PENDING_PROOFS.',
  })
  @ApiPayloadTooLargeResponse({ description: 'The file is over 5 MB.' })
  @ApiUnprocessableEntityResponse({
    description:
      'AMOUNT_EXCEEDS_BALANCE, PAID_ON_IN_FUTURE or PAID_ON_BEFORE_ORDER.',
  })
  @ApiTooManyRequestsResponse({
    description: 'More than 10 proofs an hour from one customer.',
  })
  submit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() request: SubmitProofDto,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<PaymentDto> {
    return this.payments.submitProof(user, orderId, request, toUpload(file));
  }

  /** No `@Roles`: the owner and staff both look at a proof, and the service decides whose. */
  @Get('payments/:id/proof')
  @ApiOperation({
    summary: 'The proof file of a payment',
    description:
      'Streamed after checking that you own the order or are staff. It is never served as a static file.',
  })
  @ApiOkResponse({ description: 'The file, with its detected type.' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN: it is not your order.' })
  @ApiNotFoundResponse({
    description: 'PAYMENT_NOT_FOUND, PROOF_NOT_FOUND or FILE_NOT_FOUND.',
  })
  async proof(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const proof = await this.payments.openProof(user, id);
    response.set({
      // The type we detected when it was uploaded, never one the client chose.
      'Content-Type': proof.mimeType,
      'Content-Length': String(proof.size),
      'Content-Disposition': `inline; filename="${proof.downloadName}"`,
      // The browser must not guess a different type, and must not run anything inside the file.
      // (Helmet already sends `nosniff` on every response; it is repeated here because this is the
      // response where it matters most, and it stays if Helmet is ever configured differently.)
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      // A person's payment document: not for a shared cache.
      'Cache-Control': 'private, no-store',
    });
    return new StreamableFile(proof.stream);
  }
}
