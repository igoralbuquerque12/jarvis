import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { M2mValidationException } from '../errors/m2m.errors';
import { translateM2mError } from './translate-m2m-error.util';

describe('translateM2mError', () => {
  it('keeps the field errors of a validation failure', () => {
    expect(
      translateM2mError(new M2mValidationException({ content: 'obrigatório' })),
    ).toEqual({
      status: 400,
      body: {
        error: {
          code: 'validation_error',
          message: 'Alguns campos são inválidos.',
          fields: { content: 'obrigatório' },
        },
      },
    });
  });

  it('uses an explicit code from the exception body', () => {
    expect(
      translateM2mError(
        new BadRequestException({
          code: 'unsupported_operation',
          message: 'x',
        }),
      ).body.error,
    ).toEqual({ code: 'unsupported_operation', message: 'x' });
  });

  it('derives the code from the status', () => {
    expect(
      translateM2mError(new ConflictException('sem WhatsApp')).body.error,
    ).toEqual({
      code: 'conflict',
      message: 'sem WhatsApp',
    });
    expect(
      translateM2mError(new ServiceUnavailableException('fora')).body.error
        .code,
    ).toBe('unavailable');
  });

  it('hides unexpected errors behind internal_error', () => {
    expect(translateM2mError(new Error('stack trace'))).toEqual({
      status: 500,
      body: {
        error: {
          code: 'internal_error',
          message: 'Falha interna ao executar a operação.',
        },
      },
    });
  });
});
