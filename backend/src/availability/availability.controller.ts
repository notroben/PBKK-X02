import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { AvailabilityService } from './availability.service';
import { AvailabilityQueryDto } from './dto/availability-query.dto';
import { DayStateDto } from './dto/availability-responses.dto';

/** Which dates a city can still take. Public: the calendar is shown before anyone signs in. */
@ApiTags('availability')
@Public()
@Controller('locations/:id/availability')
export class AvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  @Get()
  @ApiOperation({
    summary: "The state of each bookable date in a city's month",
    description:
      'Each date is `available`, `half` or `full`, and never a count. Dates that cannot be booked (too soon, too far ahead, already past) are not listed. A closed day and a full day look the same.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'From `GET /locations`.',
  })
  @ApiOkResponse({ type: [DayStateDto] })
  @ApiBadRequestResponse({
    description:
      'VALIDATION_FAILED: the id is not a UUID, or the month is missing or not written like 2026-11.',
  })
  @ApiNotFoundResponse({
    description:
      'LOCATION_NOT_FOUND: no such city, or it is switched off. The two look the same.',
  })
  month(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: AvailabilityQueryDto,
  ) {
    return this.availability.monthView(id, query.month);
  }
}
