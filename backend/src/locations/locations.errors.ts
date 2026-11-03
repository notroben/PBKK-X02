import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/exceptions/app.exception';

/**
 * The cities' failures. The `code` is stable; the web app turns it into a Bahasa sentence
 * (frontend/src/i18n/id.ts), so the English `message` is only for developers.
 */

/** No such city, or it is switched off. A visitor cannot tell the two apart. */
export const locationNotFound = () =>
  new AppException(
    'LOCATION_NOT_FOUND',
    'City not found',
    HttpStatus.NOT_FOUND,
  );
