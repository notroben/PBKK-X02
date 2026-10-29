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
import { AdminAddonsService } from './admin-addons.service';
import { CreateAddonDto, UpdateAddonDto } from './dto/addon.dto';
import { AdminAddonDto } from './dto/admin-responses.dto';
import { AdminSearchDto } from './dto/catalogue-queries.dto';

@ApiTags('admin-catalogue')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'FORBIDDEN: only an admin may do this.' })
@Roles(UserRole.Admin)
@Controller('admin/addons')
export class AdminAddonsController {
  constructor(private readonly addons: AdminAddonsService) {}

  @Get()
  @ApiOperation({
    summary: 'List every add-on, switched on or off',
    description: 'Search `q` looks in the label and the code.',
  })
  @ApiPaginatedResponse(AdminAddonDto)
  list(@Query() query: AdminSearchDto) {
    return this.addons.list(query);
  }

  @Post()
  @ApiOperation({ summary: 'Create an add-on' })
  @ApiCreatedResponse({ type: AdminAddonDto })
  @ApiConflictResponse({ description: 'ADDON_CODE_TAKEN' })
  create(@Body() dto: CreateAddonDto) {
    return this.addons.create(dto);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Change the fields that are sent',
    description: 'Send `maxQty: null` to remove the cap.',
  })
  @ApiOkResponse({ type: AdminAddonDto })
  @ApiNotFoundResponse({ description: 'ADDON_NOT_FOUND' })
  @ApiConflictResponse({ description: 'ADDON_CODE_TAKEN' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAddonDto) {
    return this.addons.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete an add-on that no service offers',
    description:
      'An add-on that a service still offers answers 409 IN_USE: stop offering it first, or set `isActive` to false.',
  })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'ADDON_NOT_FOUND' })
  @ApiConflictResponse({ description: 'IN_USE' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.addons.remove(id);
  }
}
