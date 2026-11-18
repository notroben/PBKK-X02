import {
  Check,
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { User } from '../users/user.entity';

export const STORED_FILE_NAME_UNIQUE = 'files_stored_name_uq';

/**
 * One uploaded file. The row is the record of it; the bytes are on disk under `storedName`. What
 * the file *is* (`mimeType`) was decided by reading its first bytes, never by what the client said.
 *
 * Rows that use a file point at it (`payments.proof_file_id`), so a file nobody points at can be
 * found and removed. The table is called `files`; the class is `StoredFile` so it never gets
 * mixed up with the browser's `File`.
 */
@Entity('files')
@Unique(STORED_FILE_NAME_UNIQUE, ['storedName'])
@Check('files_size_chk', '"size_bytes" > 0')
export class StoredFile {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /**
   * What the file is called on disk: a random UUID and an extension taken from the detected type.
   * No string the client sent is ever part of a path, so a name like `../../etc/passwd` cannot
   * point anywhere (design §6.4).
   */
  @Column({ type: 'varchar', length: 60 })
  storedName: string;

  /** The name the client gave it: kept for display and never used as a path. */
  @Column({ type: 'varchar', length: 200 })
  originalName: string;

  /** The detected type, for example `image/png`. */
  @Column({ type: 'varchar', length: 60 })
  mimeType: string;

  @Column({ type: 'int' })
  sizeBytes: number;

  /** Who uploaded it. RESTRICT: an account that uploaded files is history and cannot be deleted. */
  @Column({ type: 'uuid' })
  uploadedBy: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'uploaded_by' })
  uploader: User;

  /** Written from the `Clock`, like the other timestamps the application decides. */
  @Column({ type: 'timestamptz', default: () => 'now()' })
  createdAt: Date;
}
