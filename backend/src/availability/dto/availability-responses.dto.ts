import { ApiProperty } from '@nestjs/swagger';
import { DATE_STATES, type DateState } from '../date-state';

/**
 * One day of a city's calendar as a visitor sees it: the date and a label. There is deliberately
 * nothing else, no number of orders, no capacity, no reason a day is closed, so the response can
 * be read by anyone without telling them how busy the business is (design §5.5).
 */
export class DayStateDto {
  @ApiProperty({
    example: '2026-11-04',
    description: 'A calendar day in Jakarta.',
  })
  date: string;

  @ApiProperty({
    enum: DATE_STATES,
    description:
      '`available`: free. `half`: part of the day is taken. `full`: no room left, or closed. A closed day and a full day look the same.',
  })
  state: DateState;

  static of(date: string, state: DateState): DayStateDto {
    const dto = new DayStateDto();
    dto.date = date;
    dto.state = state;
    return dto;
  }
}
