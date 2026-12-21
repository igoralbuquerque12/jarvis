import {
  createParamDecorator,
  ExecutionContext,
  InternalServerErrorException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { McpCaller } from '../types/mcp-caller.types';

/** Reads the caller resolved by `McpAuthGuard`. Use only on guarded routes. */
export const CurrentMcpCaller = createParamDecorator(
  (_data: unknown, context: ExecutionContext): McpCaller => {
    const request = context.switchToHttp().getRequest<Request>();

    if (!request.mcpCaller) {
      throw new InternalServerErrorException(
        'CurrentMcpCaller used on a route without McpAuthGuard.',
      );
    }

    return request.mcpCaller;
  },
);
