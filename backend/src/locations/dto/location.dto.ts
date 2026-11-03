import { ApiProperty } from '@nestjs/swagger';
import type { Location } from '../location.entity';

/**
 * A city as a visitor sees it. Built field by field, so a column added to the entity stays private
 * until someone decides to show it. In particular there is no capacity here: how many events a
 * city can run in a day would tell a competitor how big the business is (design §5.5).
 */
export class LocationDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'surabaya' })
  slug: string;

  @ApiProperty({ example: 'Surabaya' })
  name: string;

  static from(location: Location): LocationDto {
    const dto = new LocationDto();
    dto.id = location.id;
    dto.slug = location.slug;
    dto.name = location.name;
    return dto;
  }
}
