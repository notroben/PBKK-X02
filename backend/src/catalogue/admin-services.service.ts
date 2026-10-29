import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import {
  offsetOf,
  paginated,
  type Paginated,
} from '../common/pagination/paginated';
import { onlyDefined } from '../common/utils/defined';
import { escapeLike } from '../common/utils/like';
import {
  isForeignKeyViolation,
  isUniqueViolation,
} from '../database/pg-errors';
import {
  addonNotFound,
  inUse,
  serviceNotFound,
  slugTaken,
} from './catalogue.errors';
import type { ReplaceAddonRulesDto } from './dto/addon-rules.dto';
import {
  AddonRuleViewDto,
  AdminServiceDto,
  AdminServiceSummaryDto,
} from './dto/admin-responses.dto';
import type { AdminSearchDto } from './dto/catalogue-queries.dto';
import type { CreateServiceDto, UpdateServiceDto } from './dto/service.dto';
import { Addon } from './entities/addon.entity';
import {
  EventService,
  SERVICE_SLUG_UNIQUE,
} from './entities/event-service.entity';
import { ServiceAddon } from './entities/service-addon.entity';
import { ServicePackage } from './entities/service-package.entity';

/** The admin's side of services: everything, switched on or off, and the changes. */
@Injectable()
export class AdminServicesService {
  constructor(
    @InjectRepository(EventService)
    private readonly services: Repository<EventService>,
    @InjectRepository(ServicePackage)
    private readonly packages: Repository<ServicePackage>,
    @InjectRepository(Addon) private readonly addons: Repository<Addon>,
    @InjectRepository(ServiceAddon)
    private readonly rules: Repository<ServiceAddon>,
    private readonly dataSource: DataSource,
  ) {}

  async list(
    query: AdminSearchDto,
  ): Promise<Paginated<AdminServiceSummaryDto>> {
    const search = this.services.createQueryBuilder('service');
    if (query.q) {
      search.where(
        `(service.name ILIKE :pattern ESCAPE '\\' OR service.slug ILIKE :pattern ESCAPE '\\')`,
        { pattern: `%${escapeLike(query.q)}%` },
      );
    }
    const [services, total] = await search
      .orderBy('service.sortOrder', 'ASC')
      .addOrderBy('service.name', 'ASC')
      .addOrderBy('service.id', 'ASC')
      .offset(offsetOf(query))
      .limit(query.limit)
      .getManyAndCount();

    const counts = await this.packageCounts(services.map((s) => s.id));
    const data = services.map((service) =>
      AdminServiceSummaryDto.from(service, counts.get(service.id) ?? 0),
    );
    return paginated(data, total, query);
  }

  async get(id: string): Promise<AdminServiceDto> {
    const service = await this.services.findOneBy({ id });
    if (!service) throw serviceNotFound();
    return this.detailOf(service);
  }

  async create(dto: CreateServiceDto): Promise<AdminServiceDto> {
    try {
      const service = await this.services.save(this.services.create(dto));
      return await this.detailOf(service);
    } catch (error) {
      // The unique index, not a look-before-you-leap query, decides who gets a slug.
      if (isUniqueViolation(error, SERVICE_SLUG_UNIQUE)) throw slugTaken();
      throw error;
    }
  }

  async update(id: string, dto: UpdateServiceDto): Promise<AdminServiceDto> {
    const service = await this.services.findOneBy({ id });
    if (!service) throw serviceNotFound();

    Object.assign(service, onlyDefined(dto));
    try {
      await this.services.save(service);
    } catch (error) {
      if (isUniqueViolation(error, SERVICE_SLUG_UNIQUE)) throw slugTaken();
      throw error;
    }
    return this.detailOf(service);
  }

  /**
   * Deleting is allowed only when nothing depends on the service. The database knows: a service
   * with packages is protected by a foreign key (RESTRICT), and the refusal becomes `IN_USE`.
   * The admin's other option is to deactivate it.
   */
  async remove(id: string): Promise<void> {
    try {
      const result = await this.services.delete({ id });
      if (result.affected === 0) throw serviceNotFound();
    } catch (error) {
      if (isForeignKeyViolation(error)) throw inUse('service');
      throw error;
    }
  }

  /**
   * Replaces the whole set of add-on rules for a service. The service row is locked first, so two
   * admins saving at once take turns instead of mixing their deletes and inserts. An add-on that
   * does not exist is caught by the foreign key and reported as `ADDON_NOT_FOUND`.
   */
  async replaceAddonRules(
    id: string,
    dto: ReplaceAddonRulesDto,
  ): Promise<AdminServiceDto> {
    try {
      await this.dataSource.transaction(async (manager) => {
        const service = await manager.findOne(EventService, {
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!service) throw serviceNotFound();

        await manager.delete(ServiceAddon, { serviceId: id });
        if (dto.rules.length > 0) {
          await manager.insert(
            ServiceAddon,
            dto.rules.map((rule) => ({
              serviceId: id,
              addonId: rule.addonId,
              isEnabled: rule.isEnabled,
              requiresTopTier: rule.requiresTopTier,
            })),
          );
        }
      });
    } catch (error) {
      if (isForeignKeyViolation(error)) throw addonNotFound();
      throw error;
    }
    return this.get(id);
  }

  /** The service with all its packages and, for every add-on there is, how this service treats it. */
  private async detailOf(service: EventService): Promise<AdminServiceDto> {
    const [packages, addons, rules] = await Promise.all([
      this.packages.find({
        where: { serviceId: service.id },
        order: { sortOrder: 'ASC', price: 'ASC', id: 'ASC' },
      }),
      this.addons.find({ order: { label: 'ASC', id: 'ASC' } }),
      this.rules.findBy({ serviceId: service.id }),
    ]);
    const ruleOf = new Map(rules.map((rule) => [rule.addonId, rule]));
    return AdminServiceDto.from(
      service,
      packages,
      addons.map((addon) => AddonRuleViewDto.from(addon, ruleOf.get(addon.id))),
    );
  }

  private async packageCounts(
    serviceIds: string[],
  ): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (serviceIds.length === 0) return counts;

    const rows = await this.packages
      .createQueryBuilder('pkg')
      .select('pkg.serviceId', 'serviceId')
      .addSelect('COUNT(*)', 'packageCount')
      .where('pkg.serviceId IN (:...serviceIds)', { serviceIds })
      .groupBy('pkg.serviceId')
      .getRawMany<{ serviceId: string; packageCount: string }>();

    for (const row of rows) counts.set(row.serviceId, Number(row.packageCount));
    return counts;
  }
}
