import { ArgumentsHost, Catch, ExceptionFilter, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { translateM2mError } from '../utils/translate-m2m-error.util';

/**
 * Applied with `@UseFilters` on the M2M controllers. Whatever is thrown
 * (DTO validation, Prisma, Securo, WhatsApp, plain Error) leaves the
 * endpoint as `{ error: { code, message, fields? } }` with the matching
 * HTTP status. The model only ever sees this shape.
 */
@Catch()
export class M2mExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(M2mExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const { status, body } = translateM2mError(exception);

    if (status >= 500) {
      this.logger.error(
        'Unhandled M2M error',
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    response.status(status).json(body);
  }
}
