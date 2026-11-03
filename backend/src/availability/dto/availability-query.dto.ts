import { ApiProperty } from '@nestjs/swagger';
import { IsMonth } from '../../common/validation/decorators';

/** The query string of `GET /locations/:id/availability`. */
export class AvailabilityQueryDto {
  @ApiProperty({
    example: '2026-11',
    description:
      'The month to show, written year-month. A month with no bookable date answers an empty list.',
  })
  @IsMonth()
  month: string;
}
