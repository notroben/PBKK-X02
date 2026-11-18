import { FileInterceptor } from '@nestjs/platform-express';
import type { Upload } from '../files/files.service';
import { MAX_PROOF_BYTES } from './payments.service';

/**
 * The part of a multipart request that carries the proof, and the limits it is read under.
 *
 * The file is held in memory (multer's default) and checked *before* anything is written: its type
 * by reading its first bytes (`FilesService`), its size by the limit here, which makes the upload
 * stop with `413 PAYLOAD_TOO_LARGE` as soon as it is over. One file, in the field named `proof`;
 * a second file, or a file under another name, is a `400`. The fields are the amount and the date,
 * so a handful of short ones is the most a real request has.
 */
export const proofUpload = () =>
  FileInterceptor('proof', {
    limits: {
      fileSize: MAX_PROOF_BYTES,
      files: 1,
      fields: 8,
      fieldSize: 1024,
    },
  });

/** The multer file, as the plain `{ buffer, originalName }` the services understand. */
export function toUpload(
  file: Express.Multer.File | undefined,
): Upload | undefined {
  if (!file) return undefined;
  return { buffer: file.buffer, originalName: file.originalname };
}

/** The OpenAPI description of the multipart body, so Swagger UI shows a file picker. */
export const proofBodySchema = (extra: Record<string, unknown> = {}) => ({
  type: 'object',
  required: ['amount', 'paidOn'],
  properties: {
    amount: { type: 'integer', example: 500_000, description: 'Whole rupiah.' },
    paidOn: { type: 'string', example: '2026-12-03' },
    ...extra,
    proof: {
      type: 'string',
      format: 'binary',
      description: 'A JPEG, PNG or WebP image, or a PDF, up to 5 MB.',
    },
  },
});
