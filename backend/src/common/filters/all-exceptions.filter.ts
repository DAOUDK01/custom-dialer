import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';

/** The one error shape every API response uses. */
export interface ApiErrorBody {
  statusCode: number;
  error: string;
  message: string | string[];
  path: string;
  timestamp: string;
  details?: unknown;
}

/**
 * Centralized exception handling: HttpExceptions keep their status and
 * message; anything else becomes a 500 whose internals are logged but never
 * leaked to the client.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.adapterHost;
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<unknown>();
    const path = String(httpAdapter.getRequestUrl(request));

    const body = this.toBody(exception, path);

    const line = `${httpAdapter.getRequestMethod(request)} ${path} -> ${body.statusCode}`;
    if (!(exception instanceof HttpException)) {
      // Unexpected: keep the stack for diagnosis (never sent to the client).
      this.logger.error(
        line,
        exception instanceof Error ? exception.stack : String(exception),
      );
    } else if (body.statusCode >= 500) {
      // Deliberate 5xx (e.g. readiness 503): no stack trace noise.
      this.logger.warn(line);
    }

    httpAdapter.reply(ctx.getResponse(), body, body.statusCode);
  }

  private toBody(exception: unknown, path: string): ApiErrorBody {
    const timestamp = new Date().toISOString();

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const res = exception.getResponse();
      let message: string | string[] = exception.message;
      let error = HttpStatus[statusCode] ?? 'Error';
      let details: unknown;

      if (typeof res === 'object' && res !== null) {
        const r = res as Record<string, unknown>;
        if (typeof r.message === 'string' || Array.isArray(r.message)) {
          message = r.message as string | string[];
        }
        if (typeof r.error === 'string') error = r.error;
        // Terminus puts the per-dependency report here on a 503.
        if ('details' in r) details = r.details;
        else if ('info' in r || 'error' in r) details = r;
      }

      return { statusCode, error, message, path, timestamp, details };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message: 'An unexpected error occurred',
      path,
      timestamp,
    };
  }
}
