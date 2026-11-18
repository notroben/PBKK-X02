import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FilesService } from './files.service';
import { StoredFile } from './stored-file.entity';

/**
 * Uploaded files: checking them, keeping them, reading them back. It has no routes of its own: a
 * file is served by the route of whatever owns it (a payment's proof), after that route has checked
 * who is asking.
 */
@Module({
  imports: [TypeOrmModule.forFeature([StoredFile])],
  providers: [FilesService],
  exports: [FilesService],
})
export class FilesModule {}
