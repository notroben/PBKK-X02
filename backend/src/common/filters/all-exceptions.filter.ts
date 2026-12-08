import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { isUnreadableText } from '../../database/pg-errors';
import { AppException, malformedInput } from '../exceptions/app.exception';

/** The JSON body of every error the API returns. */
export interface ErrorResponseBody {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
  path: string;
  timestamp: string;
}

interface DescribedError {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
}

/** Fallback codes for errors that did not choose their own (Nest's built-in exceptions, for example). */
const CODE_BY_STATUS: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.METHOD_NOT_ALLOWED]: 'METHOD_NOT_ALLOWED',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'PAYLOAD_TOO_LARGE',
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: 'UNSUPPORTED_MEDIA_TYPE',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'UNPROCESSABLE',
  [HttpStatus.TOO_MANY_REQUESTS]: 'TOO_MANY_REQUESTS',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
};

function codeForStatus(status: number): string {
  return CODE_BY_STATUS[status] ?? 'HTTP_ERROR';
}

/** Nest's exceptions answer with a string or `{ message: string | string[] }`. */
function messageOf(response: string | object, fallback: string): string {
  if (typeof response === 'string') return response;
  const message = (response as { message?: unknown }).message;
  if (typeof message === 'string') return message;
  if (Array.isArray(message)) return message.join('; ');
  return fallback;
}

/**
 * Errors thrown by Express middleware (a body that is too large, for instance) are plain
 * objects with a 4xx `status`, not Nest exceptions.
 */
function asMiddlewareError(
  exception: unknown,
): { status: number; type?: string } | undefined {
  if (typeof exception !== 'object' || exception === null) return undefined;
  const { status, type } = exception as { status?: unknown; type?: unknown };
  if (typeof status !== 'number' || status < 400 || status >= 500) {
    return undefined;
  }
  return { status, type: typeof type === 'string' ? type : undefined };
}

/**
 * The single place where an error becomes an HTTP response. Every failure, expected or not,
 * leaves the API in the same shape: { statusCode, code, message, details?, path, timestamp }.
 * Unexpected errors are logged in full but never shown to the client.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly httpAdapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.httpAdapterHost;
    const context = host.switchToHttp();
    const request = context.getRequest<unknown>();
    // The adapter is typed loosely (`any`); pin the value down before using it.
    const url = httpAdapter.getRequestUrl(request) as unknown;
    const path = typeof url === 'string' ? url.split('?')[0] : '';

    const error = this.describe(exception);
    if (error.statusCode >= 500) {
      this.logger.error(
        `${String(httpAdapter.getRequestMethod(request))} ${path} failed with ${error.statusCode}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const body: ErrorResponseBody = {
      ...error,
      path,
      timestamp: new Date().toISOString(),
    };
    httpAdapter.reply(context.getResponse(), body, error.statusCode);
  }

  private describe(exception: unknown): DescribedError {
    // The database refused a value the client sent: their mistake, not a failure of ours.
    if (isUnreadableText(exception)) return this.describe(malformedInput());
    if (exception instanceof AppException) {
      return {
        statusCode: exception.getStatus(),
        code: exception.code,
        message: exception.message,
        ...(exception.details !== undefined && { details: exception.details }),
      };
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      return {
        statusCode: status,
        code: codeForStatus(status),
        message: messageOf(exception.getResponse(), exception.message),
      };
    }
    const middlewareError = asMiddlewareError(exception);
    if (middlewareError) {
      return {
        statusCode: middlewareError.status,
        code:
          middlewareError.type === 'entity.too.large'
            ? 'PAYLOAD_TOO_LARGE'
            : codeForStatus(middlewareError.status),
        message: 'The request could not be processed',
      };
    }
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    };
  }
}
