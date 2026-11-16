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
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { ApiPaginatedResponse } from '../common/pagination/api-paginated-response';
import { UserRole } from '../users/user.entity';
import { MyOrdersQueryDto } from './dto/order-queries.dto';
import {
  CancelOrderDto,
  CreateOrderDto,
  QuoteRequestDto,
} from './dto/order-requests.dto';
import {
  OrderDetailDto,
  OrderSummaryDto,
  QuoteDto,
} from './dto/order-responses.dto';
import { OrdersService } from './orders.service';

const MINUTE = 60_000;

/** A customer's own orders: price a selection, place an order, follow it, cancel it. */
@ApiTags('orders')
@ApiBearerAuth()
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Roles(UserRole.Customer)
  @Throttle({ default: { limit: 60, ttl: MINUTE } })
  @HttpCode(HttpStatus.OK)
  @Post('quote')
  @ApiOperation({
    summary: 'Price a selection, without placing anything',
    description:
      'Send what was picked, never a price: the server prices it from the catalogue, the same way it will when the order is placed. Without a city and date the price is still given, but not whether a deposit is allowed.',
  })
  @ApiOkResponse({ type: QuoteDto })
  @ApiUnprocessableEntityResponse({
    description:
      'A rule was broken, with its own code: PACKAGE_NOT_AVAILABLE, ADDON_NOT_ALLOWED, ADDON_NEEDS_TOP_TIER, ADDON_QTY_EXCEEDED, ADDON_QTY_INVALID, ADDON_DUPLICATED, DP_NOT_ALLOWED or DATE_OUT_OF_RANGE.',
  })
  @ApiConflictResponse({
    description: 'DATE_UNAVAILABLE: the day is full or closed.',
  })
  @ApiNotFoundResponse({
    description: 'SERVICE_NOT_FOUND, PACKAGE_NOT_FOUND or LOCATION_NOT_FOUND.',
  })
  @ApiTooManyRequestsResponse({
    description: 'More than 60 quotes a minute from one address.',
  })
  quote(@Body() request: QuoteRequestDto): Promise<QuoteDto> {
    return this.orders.quote(request).then((quote) => QuoteDto.from(quote));
  }

  @Roles(UserRole.Customer)
  @Post()
  @ApiOperation({
    summary: 'Place an order',
    description:
      'Creates the order, its lines (with prices copied from the catalogue), the opening invoice /01 and the "order created" email, all or nothing. It does not claim the date: that happens when the deposit is verified.',
  })
  @ApiCreatedResponse({ type: OrderDetailDto })
  @ApiBadRequestResponse({
    description:
      'VALIDATION_FAILED, including UNKNOWN_FIELD for a field such as `price`.',
  })
  @ApiUnprocessableEntityResponse({
    description: 'The same rule codes as the quote.',
  })
  @ApiConflictResponse({
    description: 'DATE_UNAVAILABLE: the day is full or closed.',
  })
  @ApiTooManyRequestsResponse({
    description: 'More than 10 orders an hour from one customer.',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() request: CreateOrderDto,
  ): Promise<OrderDetailDto> {
    return this.orders.create(user, request);
  }

  @Roles(UserRole.Customer)
  @Get()
  @ApiOperation({
    summary: 'My orders, newest first',
    description:
      'Filter by status, by event date (`from`, `to`) and by part of the order code.',
  })
  @ApiPaginatedResponse(OrderSummaryDto)
  listMine(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: MyOrdersQueryDto,
  ) {
    return this.orders.listMine(user, query);
  }

  /** No `@Roles`: customers and staff both open orders, and the service decides whose. */
  @Get(':id')
  @ApiOperation({
    summary: 'One order in full',
    description: 'The owner and staff may open it.',
  })
  @ApiOkResponse({ type: OrderDetailDto })
  @ApiForbiddenResponse({ description: 'FORBIDDEN: it is not your order.' })
  @ApiNotFoundResponse({ description: 'ORDER_NOT_FOUND' })
  one(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<OrderDetailDto> {
    return this.orders.get(user, id);
  }

  @Roles(UserRole.Customer)
  @HttpCode(HttpStatus.OK)
  @Post(':id/cancel')
  @ApiOperation({
    summary: 'Cancel my order',
    description: 'Only while it is waiting for its first payment.',
  })
  @ApiOkResponse({ type: OrderDetailDto })
  @ApiForbiddenResponse({ description: 'FORBIDDEN: it is not your order.' })
  @ApiNotFoundResponse({ description: 'ORDER_NOT_FOUND' })
  @ApiConflictResponse({
    description:
      'ORDER_NOT_CANCELLABLE: it is already cancelled, or a payment was made.',
  })
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() request: CancelOrderDto,
  ): Promise<OrderDetailDto> {
    return this.orders.cancel(user, id, request);
  }
}
