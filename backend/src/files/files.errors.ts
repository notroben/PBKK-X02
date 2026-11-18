import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/exceptions/app.exception';

/** What an upload can be refused for. A file that is too large is `413` and is answered by the upload pipeline itself. */

export const invalidFileType = () =>
  new AppException(
    'INVALID_FILE_TYPE',
    'The file must be a JPEG, PNG or WebP image, or a PDF',
    HttpStatus.BAD_REQUEST,
  );

export const fileRequired = () =>
  new AppException(
    'FILE_REQUIRED',
    'A file is required in the "proof" field',
    HttpStatus.BAD_REQUEST,
  );

/** The row exists but the bytes are not where they should be, or the name is not one we ever wrote. */
export const fileNotFound = () =>
  new AppException('FILE_NOT_FOUND', 'File not found', HttpStatus.NOT_FOUND);
