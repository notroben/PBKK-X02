import { randomUUID } from 'node:crypto';
import { createReadStream, type ReadStream } from 'node:fs';
import { mkdir, stat, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EntityManager } from 'typeorm';
import { Clock } from '../common/clock/clock';
import type { EnvironmentVariables } from '../config/env.validation';
import { detectFileType } from './detect-file-type';
import { fileNotFound, invalidFileType } from './files.errors';
import { StoredFile } from './stored-file.entity';

/** What the upload pipeline hands over: the bytes, and the name the client gave. */
export interface Upload {
  buffer: Buffer;
  originalName: string;
}

/** The only names we ever write: a UUID and a known extension. Anything else on a row is refused. */
const STORED_NAME =
  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:jpg|png|webp|pdf)$/;

/**
 * Keeps uploaded files, and nothing else. It is the one place that touches the disk for uploads:
 * the checks (is this really an image or a PDF?), the name it is stored under, and how it is read
 * back. Files live under `<STORAGE_DIR>/private/`, which no route serves as static content: a
 * file leaves the server only through a route that has checked who is asking (design §6.4).
 */
@Injectable()
export class FilesService {
  private readonly privateDir: string;

  constructor(
    private readonly clock: Clock,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.privateDir = join(
      resolve(config.get('STORAGE_DIR', { infer: true })),
      'private',
    );
  }

  /**
   * Refuses an upload that is not a JPEG, PNG, WebP or PDF, without touching the disk or the
   * database. A route calls it first, so a wrong file is turned away before any row is locked.
   *
   * @throws INVALID_FILE_TYPE (400)
   */
  assertAcceptable(upload: Pick<Upload, 'buffer'>): void {
    if (!detectFileType(upload.buffer)) throw invalidFileType();
  }

  /**
   * Checks an upload by its first bytes, writes it to disk under a name of our own making, and
   * records it. Pass the `manager` of the transaction that will point a row at the file.
   *
   * If recording it fails the file is removed again. If the caller's transaction fails *later*
   * (after this returned), the caller must call `discard`, or the file is left on disk with no
   * row: harmless, but untidy.
   *
   * @throws INVALID_FILE_TYPE (400) when the file is not a JPEG, PNG, WebP or PDF.
   */
  async savePrivate(
    manager: EntityManager,
    upload: Upload,
    uploadedBy: string,
  ): Promise<StoredFile> {
    const type = detectFileType(upload.buffer);
    if (!type) throw invalidFileType();

    const storedName = `${randomUUID()}.${type.extension}`;
    await mkdir(this.privateDir, { recursive: true });
    // `wx`: never overwrite; `0o600`: only the server's own user may read it.
    await writeFile(join(this.privateDir, storedName), upload.buffer, {
      flag: 'wx',
      mode: 0o600,
    });

    try {
      return await manager.save(
        manager.create(StoredFile, {
          storedName,
          originalName: cleanName(upload.originalName),
          mimeType: type.mime,
          sizeBytes: upload.buffer.length,
          uploadedBy,
          createdAt: this.clock.now(),
        }),
      );
    } catch (error) {
      await this.removeFromDisk(storedName);
      throw error;
    }
  }

  /** Removes the bytes of a file whose row was rolled back. Never throws: it runs while an error is already on its way. */
  async discard(file: Pick<StoredFile, 'storedName'>): Promise<void> {
    await this.removeFromDisk(file.storedName);
  }

  /**
   * Opens a stored file for reading. The path is built from the stored name alone, and a name that
   * is not one of ours (a row edited by hand) is treated as missing, so no path can be steered
   * outside the folder.
   *
   * @throws FILE_NOT_FOUND (404) when the bytes are not there.
   */
  async openPrivate(
    file: Pick<StoredFile, 'storedName'>,
  ): Promise<{ stream: ReadStream; size: number }> {
    if (!STORED_NAME.test(file.storedName)) throw fileNotFound();
    const path = join(this.privateDir, file.storedName);
    try {
      const { size } = await stat(path);
      return { stream: createReadStream(path), size };
    } catch {
      throw fileNotFound();
    }
  }

  private async removeFromDisk(storedName: string): Promise<void> {
    if (!STORED_NAME.test(storedName)) return;
    try {
      await unlink(join(this.privateDir, storedName));
    } catch {
      // Already gone, or never written: nothing to undo.
    }
  }
}

/** The client's file name, for display only: no control characters, at most 200 characters. */
function cleanName(name: string): string {
  const cleaned = name
    .replace(/\p{Cc}+/gu, ' ')
    .trim()
    .slice(0, 200);
  return cleaned === '' ? 'bukti' : cleaned;
}
