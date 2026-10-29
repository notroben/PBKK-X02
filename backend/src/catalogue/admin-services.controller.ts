import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../auth/decorators/roles.decorator';
import { ApiPaginatedResponse } from '../common/pagination/api-paginated-response';
import { UserRole } from '../users/user.entity';
import { AdminServicesService } from './admin-services.service';
import { ReplaceAddonRulesDto } from './dto/addon-rules.dto';
import {
  AdminServiceDto,
  AdminServiceSummaryDto,
} from './dto/admin-responses.dto';
import { AdminSearchDto } from './dto/catalogue-queries.dto';
import { CreateServiceDto, UpdateServiceDto } from './dto/service.dto';

@ApiTags('admin-catalogue')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'FORBIDDEN: only an admin may do this.' })
@Roles(UserRole.Admin)
@Controller('admin/services')
export class AdminServicesController {
  constructor(private readonly services: AdminServicesService) {}

  @Get()
  @ApiOperation({
    summary: 'List every service, switched on or off',
    description: 'Search `q` looks in the name and the slug.',
  })
  @ApiPaginatedResponse(AdminServiceSummaryDto)
  list(@Query() query: AdminSearchDto) {
    return this.services.list(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'One service with all its packages and its add-on rules',
    description:
      'Every add-on there is appears in `addonRules`, offered by this service or not.',
  })
  @ApiOkResponse({ type: AdminServiceDto })
  @ApiNotFoundResponse({ description: 'SERVICE_NOT_FOUND' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.services.get(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a service' })
  @ApiCreatedResponse({ type: AdminServiceDto })
  @ApiConflictResponse({ description: 'SLUG_TAKEN' })
  create(@Body() dto: CreateServiceDto) {
    return this.services.create(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change the fields that are sent' })
  @ApiOkResponse({ type: AdminServiceDto })
  @ApiNotFoundResponse({ description: 'SERVICE_NOT_FOUND' })
  @ApiConflictResponse({ description: 'SLUG_TAKEN' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateServiceDto,
  ) {
    return this.services.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a service that nothing depends on',
    description:
      'A service that still has packages answers 409 IN_USE: delete the packages first, or set `isActive` to false.',
  })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'SERVICE_NOT_FOUND' })
  @ApiConflictResponse({ description: 'IN_USE' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.services.remove(id);
  }

  @Put(':id/addons')
  @ApiOperation({
    summary: 'Set which add-ons this service offers',
    description:
      'Replaces the whole set: an add-on that is not in the list stops being offered.',
  })
  @ApiOkResponse({ type: AdminServiceDto })
  @ApiNotFoundResponse({ description: 'SERVICE_NOT_FOUND or ADDON_NOT_FOUND' })
  replaceAddonRules(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplaceAddonRulesDto,
  ) {
    return this.services.replaceAddonRules(id, dto);
  }
}
