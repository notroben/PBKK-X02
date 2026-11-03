import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LocationsModule } from '../locations/locations.module';
import { AvailabilitySlot } from './availability-slot.entity';
import { AvailabilityController } from './availability.controller';
import { AvailabilityService } from './availability.service';
import { DateHolds, NoDateHolds } from './date-holds';

@Module({
  imports: [TypeOrmModule.forFeature([AvailabilitySlot]), LocationsModule],
  controllers: [AvailabilityController],
  providers: [
    AvailabilityService,
    // Phase 4 swaps this for a class that counts the orders holding each day.
    { provide: DateHolds, useClass: NoDateHolds },
  ],
})
export class AvailabilityModule {}
