import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
import { UserRole } from '../users/user.entity';
import { AdminPackagesService } from './admin-packages.service';
import { AdminPackageDto } from './dto/admin-responses.dto';
import { CreatePackageDto, UpdatePackageDto } from './dto/package.dto';

@ApiTags('admin-catalogue')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'FORBIDDEN: only an admin may do this.' })
@Roles(UserRole.Admin)
@Controller('admin/packages')
export class AdminPackagesController {
  constructor(private readonly packages: AdminPackagesService) {}

  @Post()
  @ApiOperation({ summary: 'Create a package under a service' })
  @ApiCreatedResponse({ type: AdminPackageDto })
  @ApiNotFoundResponse({ description: 'SERVICE_NOT_FOUND' })
  @ApiConflictResponse({
    description: 'PACKAGE_CODE_TAKEN: the service already has this code.',
  })
  create(@Body() dto: CreatePackageDto) {
    return this.packages.create(dto);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Change the fields that are sent',
    description: 'A package cannot move to another service.',
  })
  @ApiOkResponse({ type: AdminPackageDto })
  @ApiNotFoundResponse({ description: 'PACKAGE_NOT_FOUND' })
  @ApiConflictResponse({ description: 'PACKAGE_CODE_TAKEN' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePackageDto,
  ) {
    return this.packages.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a package' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'PACKAGE_NOT_FOUND' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.packages.remove(id);
  }
}
