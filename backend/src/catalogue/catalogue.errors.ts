import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/exceptions/app.exception';

/**
 * The catalogue's failures. Each has a stable `code`; the web app turns it into a Bahasa sentence
 * (frontend/src/i18n/id.ts), so the English `message` is only for developers.
 */

export const serviceNotFound = () =>
  new AppException(
    'SERVICE_NOT_FOUND',
    'Service not found',
    HttpStatus.NOT_FOUND,
  );

export const packageNotFound = () =>
  new AppException(
    'PACKAGE_NOT_FOUND',
    'Package not found',
    HttpStatus.NOT_FOUND,
  );

export const addonNotFound = () =>
  new AppException('ADDON_NOT_FOUND', 'Add-on not found', HttpStatus.NOT_FOUND);

export const slugTaken = () =>
  new AppException(
    'SLUG_TAKEN',
    'Another service already uses this slug',
    HttpStatus.CONFLICT,
  );

export const packageCodeTaken = () =>
  new AppException(
    'PACKAGE_CODE_TAKEN',
    'This service already has a package with this code',
    HttpStatus.CONFLICT,
  );

export const addonCodeTaken = () =>
  new AppException(
    'ADDON_CODE_TAKEN',
    'Another add-on already uses this code',
    HttpStatus.CONFLICT,
  );

/**
 * Something still depends on the row, so deleting it would break that. The fix is to switch it
 * off (`isActive: false`) instead. `resource` lets the UI say which kind of thing refused.
 */
export const inUse = (resource: 'service' | 'addon') =>
  new AppException(
    'IN_USE',
    `This ${resource} is still in use and cannot be deleted. Deactivate it instead.`,
    HttpStatus.CONFLICT,
    { resource },
  );

export const invalidPriceRange = () =>
  new AppException(
    'INVALID_PRICE_RANGE',
    'priceMin must not be greater than priceMax',
    HttpStatus.BAD_REQUEST,
  );
