import { ApiProperty } from '@nestjs/swagger';
import type { Addon } from '../entities/addon.entity';
import type { EventService } from '../entities/event-service.entity';
import type { ServiceAddon } from '../entities/service-addon.entity';
import type { ServicePackage } from '../entities/service-package.entity';

/**
 * What the admin sees: the same things a visitor sees, plus the switches and the order that
 * decide what a visitor sees. Still built field by field.
 */

export class AdminPackageDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  serviceId: string;

  @ApiProperty({ example: 'classic' })
  code: string;

  @ApiProperty({ example: 'Photobooth Classic' })
  label: string;

  @ApiProperty()
  durationHours: number;

  @ApiProperty({ description: 'Whole rupiah.' })
  price: number;

  @ApiProperty()
  isTopTier: boolean;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty()
  sortOrder: number;

  static from(pkg: ServicePackage): AdminPackageDto {
    const dto = new AdminPackageDto();
    dto.id = pkg.id;
    dto.serviceId = pkg.serviceId;
    dto.code = pkg.code;
    dto.label = pkg.label;
    dto.durationHours = pkg.durationHours;
    dto.price = pkg.price;
    dto.isTopTier = pkg.isTopTier;
    dto.isActive = pkg.isActive;
    dto.sortOrder = pkg.sortOrder;
    return dto;
  }
}

export class AdminAddonDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'extra-hour' })
  code: string;

  @ApiProperty({ example: 'Tambah durasi' })
  label: string;

  @ApiProperty({ description: 'Whole rupiah, for one unit.' })
  price: number;

  @ApiProperty({ example: 'jam' })
  unit: string;

  @ApiProperty({ type: Number, nullable: true })
  maxQty: number | null;

  @ApiProperty()
  capByDuration: boolean;

  @ApiProperty()
  isActive: boolean;

  static from(addon: Addon): AdminAddonDto {
    const dto = new AdminAddonDto();
    dto.id = addon.id;
    dto.code = addon.code;
    dto.label = addon.label;
    dto.price = addon.price;
    dto.unit = addon.unit;
    dto.maxQty = addon.maxQty;
    dto.capByDuration = addon.capByDuration;
    dto.isActive = addon.isActive;
    return dto;
  }
}

export class AdminServiceSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  tagline: string;

  @ApiProperty()
  sortOrder: number;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty({ description: 'All its packages, active or not.' })
  packageCount: number;

  static from(
    service: EventService,
    packageCount: number,
  ): AdminServiceSummaryDto {
    const dto = new AdminServiceSummaryDto();
    dto.id = service.id;
    dto.slug = service.slug;
    dto.name = service.name;
    dto.tagline = service.tagline;
    dto.sortOrder = service.sortOrder;
    dto.isActive = service.isActive;
    dto.packageCount = packageCount;
    return dto;
  }
}

/** One add-on as it stands for one service: every add-on appears, offered or not. */
export class AddonRuleViewDto {
  @ApiProperty({ format: 'uuid' })
  addonId: string;

  @ApiProperty({ example: 'extra-hour' })
  code: string;

  @ApiProperty({ example: 'Tambah durasi' })
  label: string;

  @ApiProperty({ description: 'Whole rupiah, for one unit.' })
  price: number;

  @ApiProperty({ example: 'jam' })
  unit: string;

  @ApiProperty({ description: 'Whether the add-on itself is switched on.' })
  isActive: boolean;

  @ApiProperty({ description: 'Whether this service offers it.' })
  isEnabled: boolean;

  @ApiProperty()
  requiresTopTier: boolean;

  static from(addon: Addon, rule: ServiceAddon | undefined): AddonRuleViewDto {
    const dto = new AddonRuleViewDto();
    dto.addonId = addon.id;
    dto.code = addon.code;
    dto.label = addon.label;
    dto.price = addon.price;
    dto.unit = addon.unit;
    dto.isActive = addon.isActive;
    dto.isEnabled = rule?.isEnabled ?? false;
    dto.requiresTopTier = rule?.requiresTopTier ?? false;
    return dto;
  }
}

export class AdminServiceDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  tagline: string;

  @ApiProperty()
  description: string;

  @ApiProperty()
  sortOrder: number;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty({ type: [AdminPackageDto], description: 'Active or not.' })
  packages: AdminPackageDto[];

  @ApiProperty({ type: [AddonRuleViewDto] })
  addonRules: AddonRuleViewDto[];

  static from(
    service: EventService,
    packages: ServicePackage[],
    addonRules: AddonRuleViewDto[],
  ): AdminServiceDto {
    const dto = new AdminServiceDto();
    dto.id = service.id;
    dto.slug = service.slug;
    dto.name = service.name;
    dto.tagline = service.tagline;
    dto.description = service.description;
    dto.sortOrder = service.sortOrder;
    dto.isActive = service.isActive;
    dto.packages = packages.map((pkg) => AdminPackageDto.from(pkg));
    dto.addonRules = addonRules;
    return dto;
  }
}
