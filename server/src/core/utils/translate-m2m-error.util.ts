import { HttpException, HttpStatus } from '@nestjs/common';
import {
  M2mErrorBody,
  M2mErrorCode,
  M2mValidationException,
} from '../errors/m2m.errors';

export interface TranslatedM2mError {
  status: number;
  body: M2mErrorBody;
}

/**
 * Turns anything a tool call can throw (DTO validation, Prisma, Securo,
 * WhatsApp, plain Error) into the `{ error: { code, message, fields? } }`
 * shape the models are taught to read. Shared by the n8n endpoints
 * (`M2mExceptionFilter`) and the MCP tool results.
 */
export function translateM2mError(exception: unknown): TranslatedM2mError {
  if (exception instanceof M2mValidationException) {
    return {
      status: HttpStatus.BAD_REQUEST,
      body: {
        error: {
          code: 'validation_error',
          message: 'Alguns campos são inválidos.',
          fields: exception.fields,
        },
      },
    };
  }

  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const payload = exception.getResponse();

    return {
      status,
      body: {
        error: {
          code: readCode(payload) ?? codeForStatus(status),
          message: readMessage(payload, exception.message),
        },
      },
    };
  }

  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    body: {
      error: {
        code: 'internal_error',
        message: 'Falha interna ao executar a operação.',
      },
    },
  };
}

const CODE_BY_STATUS: Readonly<Record<number, M2mErrorCode>> = {
  [HttpStatus.BAD_REQUEST]: 'validation_error',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'validation_error',
  [HttpStatus.NOT_FOUND]: 'not_found',
  [HttpStatus.CONFLICT]: 'conflict',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'unavailable',
  [HttpStatus.GATEWAY_TIMEOUT]: 'unavailable',
};

function codeForStatus(status: number): M2mErrorCode {
  return CODE_BY_STATUS[status] ?? 'internal_error';
}

function readCode(payload: unknown): M2mErrorCode | null {
  if (
    typeof payload === 'object' &&
    payload !== null &&
    'code' in payload &&
    typeof payload.code === 'string'
  ) {
    return payload.code as M2mErrorCode;
  }

  return null;
}

function readMessage(payload: unknown, fallback: string): string {
  if (typeof payload === 'string') {
    return payload;
  }

  if (typeof payload === 'object' && payload !== null && 'message' in payload) {
    const message = payload.message;

    if (Array.isArray(message)) {
      return message.map(String).join('; ');
    }

    if (typeof message === 'string') {
      return message;
    }
  }

  return fallback;
}
