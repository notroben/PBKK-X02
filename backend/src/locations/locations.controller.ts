import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { LocationDto } from './dto/location.dto';
import { LocationsService } from './locations.service';

/** The cities where events can be booked. Public: a visitor picks a city before signing in. */
@ApiTags('locations')
@Public()
@Controller('locations')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  @Get()
  @ApiOperation({
    summary: 'List the cities where events can be booked',
    description:
      'Only cities that are switched on, in the order the admin chose. There are a handful, so this is the whole list and not a page. Their capacity is not shown.',
  })
  @ApiOkResponse({ type: [LocationDto] })
  async list(): Promise<LocationDto[]> {
    const locations = await this.locations.listActive();
    return locations.map((location) => LocationDto.from(location));
  }
}
