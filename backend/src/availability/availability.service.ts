import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Repository } from 'typeorm';
import { Clock } from '../common/clock/clock';
import { datesOfMonth, todayWib } from '../common/utils/wib-time';
import type { EnvironmentVariables } from '../config/env.validation';
import { LocationsService } from '../locations/locations.service';
import { AvailabilitySlot } from './availability-slot.entity';
import {
  type BookingWindow,
  bookingWindow,
  isInWindow,
} from './booking-window';
import { dateState, effectiveCapacity } from './date-state';
import { DateHolds } from './date-holds';
import { DayStateDto } from './dto/availability-responses.dto';

/**
 * What a visitor may know about a city's calendar. It combines three things: the city's usual
 * capacity, what is special about a day (`AvailabilitySlot`), and how many orders hold the day
 * (`DateHolds`); `dateState` turns them into one label.
 */
@Injectable()
export class AvailabilityService {
  private readonly minLeadDays: number;
  private readonly maxHorizonDays: number;

  constructor(
    private readonly locations: LocationsService,
    @InjectRepository(AvailabilitySlot)
    private readonly slots: Repository<AvailabilitySlot>,
    private readonly holds: DateHolds,
    private readonly clock: Clock,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.minLeadDays = config.get('MIN_LEAD_DAYS', { infer: true });
    this.maxHorizonDays = config.get('MAX_HORIZON_DAYS', { infer: true });
  }

  /** The dates that can be booked right now, judged from today in Jakarta. */
  currentWindow(): BookingWindow {
    return bookingWindow(
      todayWib(this.clock.now()),
      this.minLeadDays,
      this.maxHorizonDays,
    );
  }

  /**
   * The state of every date in `month` (`2026-11`) that a customer could still book. Dates
   * outside the booking window are left out, so the web app never has to guess what "today"
   * is from its own clock, and a month with nothing to book is an empty list.
   *
   * The slots and the held counts are two reads and not one transaction. That is fine for a
   * view that only advises: the guarantee is the lock taken when a day is actually claimed
   * (design §5.4), which checks again.
   */
  async monthView(locationId: string, month: string): Promise<DayStateDto[]> {
    const location = await this.locations.getActive(locationId);
    const window = this.currentWindow();
    const dates = datesOfMonth(month).filter((date) =>
      isInWindow(date, window),
    );
    if (dates.length === 0) return [];

    const first = dates[0];
    const last = dates[dates.length - 1];
    const [slots, held] = await Promise.all([
      this.slots.find({
        where: { locationId: location.id, date: Between(first, last) },
      }),
      this.holds.countByDate(location.id, first, last),
    ]);
    const slotOf = new Map(slots.map((slot) => [slot.date, slot]));

    return dates.map((date) => {
      const slot = slotOf.get(date);
      return DayStateDto.of(
        date,
        dateState({
          held: held.get(date) ?? 0,
          capacity: effectiveCapacity(
            location.dailyCapacity,
            slot?.capacityOverride,
          ),
          blocked: slot?.isBlocked ?? false,
        }),
      );
    });
  }
}
