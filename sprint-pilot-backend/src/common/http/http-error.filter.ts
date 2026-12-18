import { Catch, HttpException, Logger } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { STATUS_CODES } from 'node:http';
import { PlanningDraftException } from '../../modules/planning/planning-draft.exception.js';
import { ImageUploadsUnavailableException } from './image-uploads-unavailable.exception.js';
import { ImageUploadProviderException } from './image-upload-provider.exception.js';

@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) {
      response.end();
      return;
    }

    const requestId: unknown = response.getHeader('X-Request-Id');
    const status =
      exception instanceof HttpException ? exception.getStatus() : 500;
    const reason = STATUS_CODES[status] ?? 'Request failed';

    // Only expose public messages. Parser errors can include body text.
    const payload =
      status < 500 &&
      status !== 404 &&
      exception instanceof HttpException &&
      !exception.cause
        ? exception.getResponse()
        : undefined;
    const message =
      exception instanceof ImageUploadsUnavailableException
        ? ImageUploadsUnavailableException.publicMessage
        : exception instanceof ImageUploadProviderException ||
            exception instanceof PlanningDraftException
          ? exception.publicMessage
          : typeof payload === 'string'
            ? payload
            : typeof payload === 'object' && 'message' in payload
              ? payload.message
              : undefined;

    if (status >= 500) {
      this.logger.error({ status, requestId });
    }

    response.status(status).json({
      statusCode: status,
      message:
        typeof message === 'string' ||
        (Array.isArray(message) &&
          message.every((item: unknown) => typeof item === 'string'))
          ? message
          : reason,
      error: reason,
    });
  }
}
