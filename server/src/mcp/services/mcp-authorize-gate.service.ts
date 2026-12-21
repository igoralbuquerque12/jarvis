import { Injectable } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import {
  AUTH_BASE_PATH,
  MCP_AUTHORIZE_ENDPOINT,
  MCP_CONNECT_PAGE_PATH,
} from '../../auth/constants/mcp-oauth.constant';
import { BetterAuthService } from '../../auth/services/better-auth.service';
import { normalizeAuthorizeQuery } from '../utils/normalize-authorize-query.util';

/**
 * Sits in front of the better-auth authorize endpoint (mounted in `main.ts`
 * before `/api/auth`). The plugin on its own would:
 * - try to resume the flow inside the web's background login call, which
 *   breaks because the web and the API are different origins;
 * - skip the consent screen for a logged-in user unless the client asked.
 *
 * So: no session → the web connect page (it logs in and comes back);
 * session but query not normalized → the same URL with `prompt=consent`;
 * otherwise → the plugin.
 */
@Injectable()
export class McpAuthorizeGateService {
  constructor(private readonly authService: BetterAuthService) {}

  readonly middleware = (
    request: Request,
    response: Response,
    next: NextFunction,
  ): void => {
    if (request.method !== 'GET') {
      next();
      return;
    }

    this.resolveRedirect(request).then((location) => {
      if (location) {
        response.redirect(302, location);
        return;
      }

      next();
    }, next);
  };

  async resolveRedirect(request: Request): Promise<string | null> {
    const search = request.originalUrl.split('?')[1] ?? '';
    const session = await this.authService.getSession(request.headers);

    if (!session) {
      return `${this.authService.getWebOrigin()}${MCP_CONNECT_PAGE_PATH}?${search}`;
    }

    const normalized = normalizeAuthorizeQuery(search);

    return normalized === null
      ? null
      : `${AUTH_BASE_PATH}${MCP_AUTHORIZE_ENDPOINT}?${normalized}`;
  }
}
