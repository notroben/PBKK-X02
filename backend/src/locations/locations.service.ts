import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Location } from './location.entity';
import { locationNotFound } from './locations.errors';

/** The cities a customer can choose. Admin editing of cities comes later (story U-17). */
@Injectable()
export class LocationsService {
  constructor(
    @InjectRepository(Location)
    private readonly locations: Repository<Location>,
  ) {}

  /** Every city that is switched on, in the order the admin chose. */
  listActive(): Promise<Location[]> {
    return this.locations.find({
      where: { isActive: true },
      order: { sortOrder: 'ASC', name: 'ASC', id: 'ASC' },
    });
  }

  /** One city that is switched on. A city that is switched off answers like one that does not exist. */
  async getActive(id: string): Promise<Location> {
    const location = await this.locations.findOneBy({ id, isActive: true });
    if (!location) throw locationNotFound();
    return location;
  }
}
