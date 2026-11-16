import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../auth/decorators/roles.decorator';
import { ApiPaginatedResponse } from '../common/pagination/api-paginated-response';
import { UserRole } from '../users/user.entity';
import { StaffOrdersQueryDto } from './dto/order-queries.dto';
import { StaffOrderSummaryDto } from './dto/order-responses.dto';
import { OrdersService } from './orders.service';

/** Every order, for the operators and admins who run the events. One order is opened with `GET /orders/:id`. */
@ApiTags('staff')
@ApiBearerAuth()
@Roles(UserRole.Operator, UserRole.Admin)
@Controller('staff/orders')
export class StaffOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @ApiOperation({
    summary: 'Search and filter every order',
    description:
      '`q` looks in the order code, the customer name and the WhatsApp number; every word must be found. Filter by status, city, event dates, and `unpaid`.',
  })
  @ApiPaginatedResponse(StaffOrderSummaryDto)
  @ApiForbiddenResponse({ description: 'FORBIDDEN: customers cannot.' })
  list(@Query() query: StaffOrdersQueryDto) {
    return this.orders.listAll(query);
  }
}
