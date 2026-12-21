import { Controller, Get, Header } from '@nestjs/common';
import { BetterAuthService } from '../../auth/services/better-auth.service';

/**
 * Discovery documents MCP clients read before the OAuth flow. They must sit
 * at the root of the API domain (the plugin serves them under `/api/auth`,
 * where clients do not look). Public data, so any origin may read it.
 */
@Controller('.well-known')
export class McpWellKnownController {
  constructor(private readonly authService: BetterAuthService) {}

  /** RFC 9728. The `/mcp` suffix is the form derived from the resource URL. */
  @Get(['oauth-protected-resource', 'oauth-protected-resource/mcp'])
  @Header('Access-Control-Allow-Origin', '*')
  getProtectedResource() {
    return this.authService.getMcpProtectedResourceMetadata();
  }

  /** RFC 8414. */
  @Get('oauth-authorization-server')
  @Header('Access-Control-Allow-Origin', '*')
  getAuthorizationServer() {
    return this.authService.getMcpAuthorizationServerMetadata();
  }
}
