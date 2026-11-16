import { ApiProperty } from '@nestjs/swagger';
import type { Addon } from '../entities/addon.entity';
import type { EventService } from '../entities/event-service.entity';
import type { ServiceAddon } from '../entities/service-addon.entity';
import type { ServicePackage } from '../entities/service-package.entity';

/**
 * What a visitor may see. Each class is built field by field, so a column added to an entity
 * stays private until someone decides to expose it. In particular nothing here says whether
 * something is active (everything shown is) or what order the admin gave it.
 */

export class PackageDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'classic' })
  code: string;

  @ApiProperty({ example: 'Photobooth Classic' })
  label: string;

  @ApiProperty({ example: 2 })
  durationHours: number;

  @ApiProperty({ example: 1_500_000, description: 'Whole rupiah.' })
  price: number;

  @ApiProperty()
  isTopTier: boolean;

  static from(pkg: ServicePackage): PackageDto {
    const dto = new PackageDto();
    dto.id = pkg.id;
    dto.code = pkg.code;
    dto.label = pkg.label;
    dto.durationHours = pkg.durationHours;
    dto.price = pkg.price;
    dto.isTopTier = pkg.isTopTier;
    return dto;
  }
}

export class ServiceRefDto {
  @ApiProperty({ example: 'photobooth-event' })
  slug: string;

  @ApiProperty({ example: 'Photobooth Event' })
  name: string;
}

/** A package in the search results: the package, and which service it belongs to. */
export class PackageResultDto extends PackageDto {
  @ApiProperty({ type: ServiceRefDto })
  service: ServiceRefDto;

  static forSearch(pkg: ServicePackage & { service: EventService }) {
    const dto = new PackageResultDto();
    Object.assign(dto, PackageDto.from(pkg));
    dto.service = { slug: pkg.service.slug, name: pkg.service.name };
    return dto;
  }
}

/** An add-on as a visitor sees it offered with a service. */
export class AddonOfferDto {
  @ApiProperty({ example: 'extra-hour' })
  code: string;

  @ApiProperty({ example: 'Tambah durasi' })
  label: string;

  @ApiProperty({ example: 350_000, description: 'Whole rupiah, for one unit.' })
  price: number;

  @ApiProperty({ example: 'jam' })
  unit: string;

  @ApiProperty({ type: Number, nullable: true })
  maxQty: number | null;

  @ApiProperty({
    description: "The units cannot exceed the package's hours.",
  })
  capByDuration: boolean;

  @ApiProperty({ description: 'Only offered with a top-tier package.' })
  requiresTopTier: boolean;

  static from(rule: ServiceAddon & { addon: Addon }): AddonOfferDto {
    const dto = new AddonOfferDto();
    dto.code = rule.addon.code;
    dto.label = rule.addon.label;
    dto.price = rule.addon.price;
    dto.unit = rule.addon.unit;
    dto.maxQty = rule.addon.maxQty;
    dto.capByDuration = rule.addon.capByDuration;
    dto.requiresTopTier = rule.requiresTopTier;
    return dto;
  }
}

/** A service in a list: enough to draw a card. */
export class ServiceSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'photobooth-event' })
  slug: string;

  @ApiProperty({ example: 'Photobooth Event' })
  name: string;

  @ApiProperty({ example: 'Cetak foto instan dengan frame pilihanmu' })
  tagline: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'The cheapest package, in rupiah; null while it has none.',
  })
  startingPrice: number | null;

  @ApiProperty({ description: 'How many packages it offers.' })
  packageCount: number;

  static from(
    service: EventService,
    stats: { startingPrice: number | null; packageCount: number },
  ): ServiceSummaryDto {
    const dto = new ServiceSummaryDto();
    dto.id = service.id;
    dto.slug = service.slug;
    dto.name = service.name;
    dto.tagline = service.tagline;
    dto.startingPrice = stats.startingPrice;
    dto.packageCount = stats.packageCount;
    return dto;
  }
}

/** One service with everything a customer chooses from. */
export class ServiceDetailDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'photobooth-event' })
  slug: string;

  @ApiProperty({ example: 'Photobooth Event' })
  name: string;

  @ApiProperty()
  tagline: string;

  @ApiProperty({ description: 'Plain text; line breaks separate paragraphs.' })
  description: string;

  @ApiProperty({ type: [PackageDto] })
  packages: PackageDto[];

  @ApiProperty({ type: [AddonOfferDto] })
  addons: AddonOfferDto[];

  static from(
    service: EventService,
    packages: ServicePackage[],
    rules: (ServiceAddon & { addon: Addon })[],
  ): ServiceDetailDto {
    const dto = new ServiceDetailDto();
    dto.id = service.id;
    dto.slug = service.slug;
    dto.name = service.name;
    dto.tagline = service.tagline;
    dto.description = service.description;
    dto.packages = packages.map((pkg) => PackageDto.from(pkg));
    dto.addons = rules.map((rule) => AddonOfferDto.from(rule));
    return dto;
  }
}
