import { Injectable } from '@nestjs/common';
import type { Profile } from '@prisma/client';
import type { IncomingHttpHeaders } from 'node:http';
import { ApiKeysService } from '../../api-keys/services/api-keys.service';
import { extractApiKey } from '../../api-keys/utils/extract-api-key';
import { looksLikeApiKey } from '../../api-keys/utils/generate-api-key';
import { MCP_RESOURCE_PATH } from '../../auth/constants/mcp-oauth.constant';
import { BetterAuthService } from '../../auth/services/better-auth.service';
import { PrismaService } from '../../prisma/services/prisma.service';
import { hasPlanAccess } from '../../subscription/constants/subscription-plans.constant';
import { PlanRequiredException } from '../../subscription/errors/plan-required.exception';
import { SubscriptionService } from '../../subscription/services/subscription.service';
import { MCP_MIN_PLAN } from '../constants/mcp.constant';
import {
  isMcpPermission,
  MCP_PERMISSIONS,
  McpPermission,
} from '../constants/mcp-permissions.constant';
import type { McpCaller } from '../types/mcp-caller.types';

/**
 * Turns the bearer token of an MCP request into a caller. Two kinds of token
 * reach `/mcp`:
 * - a personal API key (`jrv_...`), for CLIs and SDKs that accept headers;
 *   it grants every tool group;
 * - an OAuth access token issued by the better-auth `mcp` plugin, for the
 *   chat apps (Claude, ChatGPT, Gemini); it grants what the user chose on
 *   the consent screen for that client (`mcp_connections`).
 */
@Injectable()
export class McpAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly apiKeysService: ApiKeysService,
    private readonly subscriptionService: SubscriptionService,
    private readonly authService: BetterAuthService,
  ) {}

  async resolveCaller(headers: IncomingHttpHeaders): Promise<McpCaller | null> {
    const token = extractApiKey(headers);

    if (!token) {
      return null;
    }

    return looksLikeApiKey(token)
      ? this.fromApiKey(token)
      : this.fromOAuthToken(token);
  }

  assertPlan(caller: McpCaller): void {
    if (!hasPlanAccess(caller.plan, MCP_MIN_PLAN)) {
      throw new PlanRequiredException(MCP_MIN_PLAN, caller.plan);
    }
  }

  /**
   * `WWW-Authenticate` of a 401: points MCP clients at the metadata that
   * starts the OAuth flow (RFC 9728).
   */
  challenge(): string {
    const metadataUrl = `${this.authService.getAuthBaseURL()}/.well-known/oauth-protected-resource${MCP_RESOURCE_PATH}`;

    return `Bearer resource_metadata="${metadataUrl}"`;
  }

  private async fromApiKey(secret: string): Promise<McpCaller | null> {
    const apiKey = await this.apiKeysService.verify(secret);

    if (!apiKey) {
      return null;
    }

    this.apiKeysService.touchLastUsed(apiKey.id);

    return this.toCaller(apiKey.profile, MCP_PERMISSIONS, 'api_key', null);
  }

  private async fromOAuthToken(accessToken: string): Promise<McpCaller | null> {
    const token = await this.prisma.oauthAccessToken.findUnique({
      where: { accessToken },
      select: {
        userId: true,
        clientId: true,
        accessTokenExpiresAt: true,
        client: { select: { disabled: true } },
      },
    });

    if (
      !token?.userId ||
      token.client.disabled ||
      token.accessTokenExpiresAt <= new Date()
    ) {
      return null;
    }

    const profile = await this.prisma.profile.findUnique({
      where: { userId: token.userId },
    });

    if (!profile?.active) {
      return null;
    }

    // A token without a connection row was never authorized on our consent
    // screen (or was revoked): refuse it.
    const connection = await this.prisma.mcpConnection.findUnique({
      where: {
        profileId_clientId: { profileId: profile.id, clientId: token.clientId },
      },
      select: { id: true, permissions: true },
    });

    if (!connection) {
      return null;
    }

    this.touchConnection(connection.id);

    return this.toCaller(
      profile,
      connection.permissions.filter(isMcpPermission),
      'oauth',
      connection.id,
    );
  }

  private async toCaller(
    profile: Profile,
    permissions: readonly McpPermission[],
    via: McpCaller['via'],
    connectionId: string | null,
  ): Promise<McpCaller> {
    const plan = await this.subscriptionService.findPlanNumber(
      profile.subscriptionId,
    );

    return { profile, plan, permissions, via, connectionId };
  }

  private touchConnection(id: string): void {
    void this.prisma.mcpConnection
      .update({ where: { id }, data: { lastUsedAt: new Date() } })
      .catch(() => undefined);
  }
}
