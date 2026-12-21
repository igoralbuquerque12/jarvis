import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { McpAuthService } from '../services/mcp-auth.service';

/**
 * Protects `POST /mcp`. Without a valid token it answers 401 with the
 * `WWW-Authenticate` header MCP clients follow to start the OAuth flow.
 */
@Injectable()
export class McpAuthGuard implements CanActivate {
  constructor(private readonly mcpAuthService: McpAuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const caller = await this.mcpAuthService.resolveCaller(request.headers);

    if (!caller) {
      http
        .getResponse<Response>()
        .setHeader('WWW-Authenticate', this.mcpAuthService.challenge());
      throw new UnauthorizedException(
        'Conecte sua conta do Jarvis para usar estas ferramentas.',
      );
    }

    this.mcpAuthService.assertPlan(caller);
    request.mcpCaller = caller;

    return true;
  }
}
