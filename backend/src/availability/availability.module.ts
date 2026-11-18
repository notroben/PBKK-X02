import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LocationsModule } from '../locations/locations.module';
import { Order } from '../orders/order.entity';
import { AvailabilitySlot } from './availability-slot.entity';
import { AvailabilityController } from './availability.controller';
import { AvailabilityService } from './availability.service';
import { DateClaims } from './date-claims';
import { DateHolds } from './date-holds';
import { OrderDateHolds } from './order-date-holds';

@Module({
  // `Order` is read, never written: the calendar only counts the orders that hold a day.
  imports: [
    TypeOrmModule.forFeature([AvailabilitySlot, Order]),
    LocationsModule,
  ],
  controllers: [AvailabilityController],
  providers: [
    AvailabilityService,
    DateClaims,
    { provide: DateHolds, useClass: OrderDateHolds },
  ],
  // Orders ask it which dates can be booked; payments take a place on a day.
  exports: [AvailabilityService, DateClaims],
})
export class AvailabilityModule {}
