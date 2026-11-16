import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, type SelectQueryBuilder } from 'typeorm';
import {
  offsetOf,
  paginated,
  type Paginated,
} from '../common/pagination/paginated';
import type { PaginationQueryDto } from '../common/pagination/pagination-query.dto';
import { escapeLike } from '../common/utils/like';
import type { AddonOffer, PricedPackage } from '../pricing/quote';
import {
  invalidPriceRange,
  packageNotFound,
  serviceNotFound,
} from './catalogue.errors';
import {
  PackageResultDto,
  ServiceDetailDto,
  ServiceSummaryDto,
} from './dto/catalogue-responses.dto';
import type {
  PackageSearchDto,
  PackageSort,
} from './dto/catalogue-queries.dto';
import { EventService } from './entities/event-service.entity';
import { ServiceAddon } from './entities/service-addon.entity';
import { ServicePackage } from './entities/service-package.entity';

/** A search with more words than this ignores the rest. It bounds the work one request can ask for. */
const MAX_SEARCH_WORDS = 5;

/**
 * What a visitor can see of the catalogue. Everything here shows only what is switched on: an
 * inactive service, package or add-on is not hidden by the web app, it is never sent.
 */
@Injectable()
export class CatalogueService {
  constructor(
    @InjectRepository(EventService)
    private readonly services: Repository<EventService>,
    @InjectRepository(ServicePackage)
    private readonly packages: Repository<ServicePackage>,
    @InjectRepository(ServiceAddon)
    private readonly rules: Repository<ServiceAddon>,
  ) {}

  /** The active services in the order the admin chose, each with its cheapest price. */
  async listServices(
    query: PaginationQueryDto,
  ): Promise<Paginated<ServiceSummaryDto>> {
    const [services, total] = await this.services.findAndCount({
      where: { isActive: true },
      order: { sortOrder: 'ASC', name: 'ASC', id: 'ASC' },
      skip: offsetOf(query),
      take: query.limit,
    });
    const stats = await this.activePackageStats(services.map((s) => s.id));

    const data = services.map((service) =>
      ServiceSummaryDto.from(
        service,
        stats.get(service.id) ?? { startingPrice: null, packageCount: 0 },
      ),
    );
    return paginated(data, total, query);
  }

  /** One active service with its active packages and the add-ons it offers. */
  async getService(slug: string): Promise<ServiceDetailDto> {
    const service = await this.services.findOneBy({ slug, isActive: true });
    if (!service) throw serviceNotFound();

    const [packages, rules] = await Promise.all([
      this.packages.find({
        where: { serviceId: service.id, isActive: true },
        order: { sortOrder: 'ASC', price: 'ASC', id: 'ASC' },
      }),
      this.rules.find({
        where: {
          serviceId: service.id,
          isEnabled: true,
          addon: { isActive: true },
        },
        relations: { addon: true },
        order: { addon: { label: 'ASC', id: 'ASC' } },
      }),
    ]);
    return ServiceDetailDto.from(service, packages, rules);
  }

  /**
   * The rows an order is priced from: one package of an active service, and every rule that
   * service has for an add-on. It hands the rows over as they are and lets `quote()` judge them
   * (a package or add-on that is switched off is refused there, with its own code), so pricing
   * stays a pure function that never reads the database.
   *
   * @throws SERVICE_NOT_FOUND, PACKAGE_NOT_FOUND (both 404)
   */
  async loadForPricing(
    serviceSlug: string,
    packageCode: string,
  ): Promise<{ pkg: PricedPackage; offers: AddonOffer[] }> {
    const service = await this.services.findOneBy({
      slug: serviceSlug,
      isActive: true,
    });
    if (!service) throw serviceNotFound();
    const pkg = await this.packages.findOneBy({
      serviceId: service.id,
      code: packageCode,
    });
    if (!pkg) throw packageNotFound();

    const rules = await this.rules.find({
      where: { serviceId: service.id },
      relations: { addon: true },
    });
    const offers: AddonOffer[] = rules.map((rule) => ({
      code: rule.addon.code,
      label: rule.addon.label,
      price: rule.addon.price,
      unit: rule.addon.unit,
      maxQty: rule.addon.maxQty,
      capByDuration: rule.addon.capByDuration,
      isActive: rule.addon.isActive,
      isEnabled: rule.isEnabled,
      requiresTopTier: rule.requiresTopTier,
    }));
    return { pkg, offers };
  }

  /** Searches, filters, sorts and pages through every active package of every active service. */
  async searchPackages(
    query: PackageSearchDto,
  ): Promise<Paginated<PackageResultDto>> {
    const { q, service, priceMin, priceMax, hours, sort } = query;
    if (
      priceMin !== undefined &&
      priceMax !== undefined &&
      priceMin > priceMax
    ) {
      throw invalidPriceRange();
    }

    const search = this.packages
      .createQueryBuilder('pkg')
      .innerJoinAndSelect('pkg.service', 'service')
      .where('pkg.isActive = true')
      .andWhere('service.isActive = true');

    // Every word must be found somewhere. The text goes in as a bound parameter, never into the SQL.
    searchWords(q).forEach((word, index) => {
      search.andWhere(
        `(pkg.label ILIKE :word${index} ESCAPE '\\'
          OR service.name ILIKE :word${index} ESCAPE '\\'
          OR service.tagline ILIKE :word${index} ESCAPE '\\')`,
        { [`word${index}`]: `%${escapeLike(word)}%` },
      );
    });
    if (service !== undefined)
      search.andWhere('service.slug = :service', { service });
    if (priceMin !== undefined)
      search.andWhere('pkg.price >= :priceMin', { priceMin });
    if (priceMax !== undefined)
      search.andWhere('pkg.price <= :priceMax', { priceMax });
    if (hours !== undefined)
      search.andWhere('pkg.durationHours = :hours', { hours });

    orderBy(search, sort);
    const [packages, total] = await search
      .offset(offsetOf(query))
      .limit(query.limit)
      .getManyAndCount();

    return paginated(
      packages.map((pkg) => PackageResultDto.forSearch(pkg)),
      total,
      query,
    );
  }

  /** For each service: its cheapest active package and how many active packages it has. */
  private async activePackageStats(
    serviceIds: string[],
  ): Promise<
    Map<string, { startingPrice: number | null; packageCount: number }>
  > {
    const stats = new Map<
      string,
      { startingPrice: number | null; packageCount: number }
    >();
    if (serviceIds.length === 0) return stats;

    const rows = await this.packages
      .createQueryBuilder('pkg')
      .select('pkg.serviceId', 'serviceId')
      .addSelect('MIN(pkg.price)', 'startingPrice')
      .addSelect('COUNT(*)', 'packageCount')
      .where('pkg.isActive = true')
      .andWhere('pkg.serviceId IN (:...serviceIds)', { serviceIds })
      .groupBy('pkg.serviceId')
      .getRawMany<{
        serviceId: string;
        startingPrice: string;
        packageCount: string;
      }>();

    // PostgreSQL returns MIN(bigint) and COUNT(*) as text.
    for (const row of rows) {
      stats.set(row.serviceId, {
        startingPrice: Number(row.startingPrice),
        packageCount: Number(row.packageCount),
      });
    }
    return stats;
  }
}

/** The words of a search. `CleanText` has already reduced the gaps between them to single spaces. */
function searchWords(q: string | undefined): string[] {
  return (q ?? '').split(' ').filter(Boolean).slice(0, MAX_SEARCH_WORDS);
}

/**
 * Every ordering ends with the package's id. Without a last tie-breaker, two packages with the
 * same price could swap places between one request and the next, and a customer paging through
 * the results would see one twice and miss another.
 */
function orderBy(
  search: SelectQueryBuilder<ServicePackage>,
  sort: PackageSort | undefined,
): void {
  switch (sort) {
    case 'price':
      search.orderBy('pkg.price', 'ASC').addOrderBy('pkg.label', 'ASC');
      break;
    case '-price':
      search.orderBy('pkg.price', 'DESC').addOrderBy('pkg.label', 'ASC');
      break;
    case 'newest':
      search.orderBy('pkg.createdAt', 'DESC');
      break;
    case 'name':
      search.orderBy('pkg.label', 'ASC').addOrderBy('service.name', 'ASC');
      break;
    default:
      // The order the admin chose: services first, then each service's packages.
      search
        .orderBy('service.sortOrder', 'ASC')
        .addOrderBy('service.name', 'ASC')
        .addOrderBy('pkg.sortOrder', 'ASC')
        .addOrderBy('pkg.price', 'ASC');
  }
  search.addOrderBy('pkg.id', 'ASC');
}
