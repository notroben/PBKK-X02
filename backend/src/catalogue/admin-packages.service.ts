import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { onlyDefined } from '../common/utils/defined';
import {
  isForeignKeyViolation,
  isUniqueViolation,
} from '../database/pg-errors';
import {
  packageCodeTaken,
  packageNotFound,
  serviceNotFound,
} from './catalogue.errors';
import { AdminPackageDto } from './dto/admin-responses.dto';
import type { CreatePackageDto, UpdatePackageDto } from './dto/package.dto';
import {
  PACKAGE_CODE_UNIQUE,
  ServicePackage,
} from './entities/service-package.entity';

@Injectable()
export class AdminPackagesService {
  constructor(
    @InjectRepository(ServicePackage)
    private readonly packages: Repository<ServicePackage>,
  ) {}

  async create(dto: CreatePackageDto): Promise<AdminPackageDto> {
    try {
      const pkg = await this.packages.save(this.packages.create(dto));
      return AdminPackageDto.from(pkg);
    } catch (error) {
      if (isUniqueViolation(error, PACKAGE_CODE_UNIQUE)) {
        throw packageCodeTaken();
      }
      // The only foreign key an insert can break is the one to the service: it does not exist.
      if (isForeignKeyViolation(error)) throw serviceNotFound();
      throw error;
    }
  }

  async update(id: string, dto: UpdatePackageDto): Promise<AdminPackageDto> {
    const pkg = await this.packages.findOneBy({ id });
    if (!pkg) throw packageNotFound();

    Object.assign(pkg, onlyDefined(dto));
    try {
      await this.packages.save(pkg);
    } catch (error) {
      if (isUniqueViolation(error, PACKAGE_CODE_UNIQUE)) {
        throw packageCodeTaken();
      }
      throw error;
    }
    return AdminPackageDto.from(pkg);
  }

  /**
   * Nothing points at a package (an order copies its label and price instead), so it can always
   * be deleted. Past orders keep what they copied.
   */
  async remove(id: string): Promise<void> {
    const result = await this.packages.delete({ id });
    if (result.affected === 0) throw packageNotFound();
  }
}
