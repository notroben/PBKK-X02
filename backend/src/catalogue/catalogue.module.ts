import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminAddonsController } from './admin-addons.controller';
import { AdminAddonsService } from './admin-addons.service';
import { AdminPackagesController } from './admin-packages.controller';
import { AdminPackagesService } from './admin-packages.service';
import { AdminServicesController } from './admin-services.controller';
import { AdminServicesService } from './admin-services.service';
import { CatalogueController } from './catalogue.controller';
import { CatalogueService } from './catalogue.service';
import { Addon } from './entities/addon.entity';
import { EventService } from './entities/event-service.entity';
import { ServiceAddon } from './entities/service-addon.entity';
import { ServicePackage } from './entities/service-package.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      EventService,
      ServicePackage,
      Addon,
      ServiceAddon,
    ]),
  ],
  controllers: [
    CatalogueController,
    AdminServicesController,
    AdminPackagesController,
    AdminAddonsController,
  ],
  providers: [
    CatalogueService,
    AdminServicesService,
    AdminPackagesService,
    AdminAddonsService,
  ],
  // Orders price a package from the catalogue's rows.
  exports: [CatalogueService],
})
export class CatalogueModule {}
