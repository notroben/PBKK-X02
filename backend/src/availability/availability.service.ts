import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Repository } from 'typeorm';
import { Clock } from '../common/clock/clock';
import { datesOfMonth, todayWib } from '../common/utils/wib-time';
import type { EnvironmentVariables } from '../config/env.validation';
import { Location } from '../locations/location.entity';
import { LocationsService } from '../locations/locations.service';
import { AvailabilitySlot } from './availability-slot.entity';
import { dateOutOfRange, dateUnavailable } from './availability.errors';
import {
  type BookingWindow,
  bookingWindow,
  isInWindow,
} from './booking-window';
import { type DateState, dateState, effectiveCapacity } from './date-state';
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

    return dates.map((date) =>
      DayStateDto.of(
        date,
        stateOf(location, slotOf.get(date), held.get(date) ?? 0),
      ),
    );
  }

  /**
   * Checks that one date of one city can be booked right now, for a quote or an order that names
   * a date of its own. Returns the city, since the caller needs it next.
   *
   * It is the same judgement as the month view (same window, same state rule), so the calendar
   * and an order can never disagree about a date. It is also only advice: an order claims no
   * date, and the real check is the locked count when a payment is verified (design §5.4).
   *
   * @throws LOCATION_NOT_FOUND (404), DATE_OUT_OF_RANGE (422), DATE_UNAVAILABLE (409)
   */
  async assertBookable(locationId: string, date: string): Promise<Location> {
    const location = await this.locations.getActive(locationId);
    if (!isInWindow(date, this.currentWindow())) throw dateOutOfRange();

    const [slot, held] = await Promise.all([
      this.slots.findOneBy({ locationId: location.id, date }),
      this.holds.countByDate(location.id, date, date),
    ]);
    if (stateOf(location, slot ?? undefined, held.get(date) ?? 0) === 'full') {
      throw dateUnavailable();
    }
    return location;
  }
}

/** One day's label, from the city, what is special about the day (if anything) and how many orders hold it. */
function stateOf(
  location: Location,
  slot: AvailabilitySlot | undefined,
  held: number,
): DateState {
  return dateState({
    held,
    capacity: effectiveCapacity(location.dailyCapacity, slot?.capacityOverride),
    blocked: slot?.isBlocked ?? false,
  });
}
