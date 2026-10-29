import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { ApiPaginatedResponse } from '../common/pagination/api-paginated-response';
import { PaginationQueryDto } from '../common/pagination/pagination-query.dto';
import { CatalogueService } from './catalogue.service';
import { PackageSearchDto } from './dto/catalogue-queries.dto';
import {
  PackageResultDto,
  ServiceDetailDto,
  ServiceSummaryDto,
} from './dto/catalogue-responses.dto';

/** What a visitor can browse. Public: anyone may read the catalogue without an account. */
@ApiTags('catalogue')
@Public()
@Controller()
export class CatalogueController {
  constructor(private readonly catalogue: CatalogueService) {}

  @Get('services')
  @ApiOperation({
    summary: 'List the services on offer',
    description:
      'Active services in the order the admin chose, each with its cheapest price.',
  })
  @ApiPaginatedResponse(ServiceSummaryDto)
  listServices(@Query() query: PaginationQueryDto) {
    return this.catalogue.listServices(query);
  }

  @Get('services/:slug')
  @ApiOperation({
    summary: 'One service with its packages and the add-ons it offers',
  })
  @ApiParam({ name: 'slug', example: 'photobooth-klasik' })
  @ApiOkResponse({ type: ServiceDetailDto })
  @ApiNotFoundResponse({
    description:
      'SERVICE_NOT_FOUND: no such service, or it is switched off. The two look the same.',
  })
  getService(@Param('slug') slug: string) {
    return this.catalogue.getService(slug);
  }

  @Get('packages')
  @ApiOperation({
    summary: 'Search the packages',
    description:
      'Search, filter, sort and page through the packages of every active service.',
  })
  @ApiPaginatedResponse(PackageResultDto)
  @ApiBadRequestResponse({
    description:
      'VALIDATION_FAILED for a bad parameter; INVALID_PRICE_RANGE when priceMin is above priceMax.',
  })
  searchPackages(@Query() query: PackageSearchDto) {
    return this.catalogue.searchPackages(query);
  }
}
