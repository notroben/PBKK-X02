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
import { addonCodeTaken, addonNotFound, inUse } from './catalogue.errors';
import type { CreateAddonDto, UpdateAddonDto } from './dto/addon.dto';
import { AdminAddonDto } from './dto/admin-responses.dto';
import type { AdminSearchDto } from './dto/catalogue-queries.dto';
import { ADDON_CODE_UNIQUE, Addon } from './entities/addon.entity';
import { ServiceAddon } from './entities/service-addon.entity';

@Injectable()
export class AdminAddonsService {
  constructor(
    @InjectRepository(Addon) private readonly addons: Repository<Addon>,
    private readonly dataSource: DataSource,
  ) {}

  async list(query: AdminSearchDto): Promise<Paginated<AdminAddonDto>> {
    const search = this.addons.createQueryBuilder('addon');
    if (query.q) {
      search.where(
        `(addon.label ILIKE :pattern ESCAPE '\\' OR addon.code ILIKE :pattern ESCAPE '\\')`,
        { pattern: `%${escapeLike(query.q)}%` },
      );
    }
    const [addons, total] = await search
      .orderBy('addon.label', 'ASC')
      .addOrderBy('addon.id', 'ASC')
      .offset(offsetOf(query))
      .limit(query.limit)
      .getManyAndCount();

    return paginated(
      addons.map((addon) => AdminAddonDto.from(addon)),
      total,
      query,
    );
  }

  async create(dto: CreateAddonDto): Promise<AdminAddonDto> {
    try {
      const addon = await this.addons.save(this.addons.create(dto));
      return AdminAddonDto.from(addon);
    } catch (error) {
      if (isUniqueViolation(error, ADDON_CODE_UNIQUE)) throw addonCodeTaken();
      throw error;
    }
  }

  async update(id: string, dto: UpdateAddonDto): Promise<AdminAddonDto> {
    const addon = await this.addons.findOneBy({ id });
    if (!addon) throw addonNotFound();

    Object.assign(addon, onlyDefined(dto));
    try {
      await this.addons.save(addon);
    } catch (error) {
      if (isUniqueViolation(error, ADDON_CODE_UNIQUE)) throw addonCodeTaken();
      throw error;
    }
    return AdminAddonDto.from(addon);
  }

  /**
   * An add-on that a service still offers cannot be deleted (`IN_USE`); the database enforces it
   * with a foreign key. A rule that only records "this service does not offer it" is not a use,
   * so those are removed in the same transaction. If the delete is refused, the transaction rolls
   * back and nothing has changed.
   */
  async remove(id: string): Promise<void> {
    try {
      await this.dataSource.transaction(async (manager) => {
        await manager.delete(ServiceAddon, { addonId: id, isEnabled: false });
        const result = await manager.delete(Addon, { id });
        if (result.affected === 0) throw addonNotFound();
      });
    } catch (error) {
      if (isForeignKeyViolation(error)) throw inUse('addon');
      throw error;
    }
  }
}
