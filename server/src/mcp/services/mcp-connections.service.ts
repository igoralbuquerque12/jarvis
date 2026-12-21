import { Injectable, NotFoundException } from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';
import { BetterAuthService } from '../../auth/services/better-auth.service';
import type { McpConsentRequest } from '../../auth/types/mcp-oauth.types';
import { PrismaService } from '../../prisma/services/prisma.service';
import { MCP_UNUSED_CLIENT_TTL_MS } from '../constants/mcp.constant';
import {
  isMcpPermission,
  MCP_DEFAULT_PERMISSIONS,
  McpPermission,
} from '../constants/mcp-permissions.constant';
import { DecideMcpConsentDto } from '../dto/mcp-consent.dto';
import {
  McpConnectionView,
  McpConsentRequestView,
  toHost,
  toMcpConnectionView,
  UNNAMED_MCP_CLIENT,
} from '../entities/mcp-connection.view';
import { buildAccessDeniedRedirect } from '../utils/build-access-denied-redirect.util';

export interface McpConnectionOwner {
  profileId: string;
  userId: string;
}

/**
 * The user's side of the MCP connectors: the consent screen (who is asking,
 * what to grant) and the list of connected apps (change what they may use,
 * disconnect them).
 */
@Injectable()
export class McpConnectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: BetterAuthService,
  ) {}

  async findAllByProfile(profileId: string): Promise<McpConnectionView[]> {
    const connections = await this.prisma.mcpConnection.findMany({
      where: { profileId },
      include: { client: { select: { name: true, redirectUrls: true } } },
      orderBy: { createdAt: 'desc' },
    });

    return connections.map(toMcpConnectionView);
  }

  async updatePermissions(
    profileId: string,
    id: string,
    permissions: McpPermission[],
  ): Promise<McpConnectionView> {
    await this.findOwned(profileId, id);

    const connection = await this.prisma.mcpConnection.update({
      where: { id },
      data: { permissions },
      include: { client: { select: { name: true, redirectUrls: true } } },
    });

    return toMcpConnectionView(connection);
  }

  /**
   * Disconnects the client: its tokens stop working on the next call. The
   * consent history stays, which also keeps the client registration out of
   * the cleanup (the app may still hold its client id and come back).
   */
  async revoke(owner: McpConnectionOwner, id: string): Promise<void> {
    const { clientId } = await this.findOwned(owner.profileId, id);

    await this.prisma.$transaction([
      this.prisma.oauthAccessToken.deleteMany({
        where: { userId: owner.userId, clientId },
      }),
      this.prisma.mcpConnection.delete({ where: { id } }),
    ]);
  }

  /** What the consent screen shows for a pending authorization. */
  async getConsentRequest(
    owner: McpConnectionOwner,
    consentCode: string,
  ): Promise<McpConsentRequestView> {
    const request = await this.findPendingRequest(owner, consentCode);
    const client = await this.findActiveClient(request.clientId);
    const existing = await this.prisma.mcpConnection.findUnique({
      where: {
        profileId_clientId: {
          profileId: owner.profileId,
          clientId: request.clientId,
        },
      },
      select: { permissions: true },
    });

    return {
      clientName: client.name?.trim() || UNNAMED_MCP_CLIENT,
      redirectHost: toHost(request.redirectURI),
      permissions: existing
        ? existing.permissions.filter(isMcpPermission)
        : [...MCP_DEFAULT_PERMISSIONS],
      reconnecting: existing !== null,
    };
  }

  /**
   * Records the user's decision. On accept the permissions are saved for
   * (profile, client) only after better-auth issued the code, so a failed
   * consent never leaves a connection behind. On deny the plugin only clears
   * the pending request; the callback URL is ours (it keeps the `state`).
   */
  async decideConsent(
    owner: McpConnectionOwner,
    headers: IncomingHttpHeaders,
    { consentCode, accept, permissions }: DecideMcpConsentDto,
  ): Promise<{ redirectUri: string }> {
    const request = await this.findPendingRequest(owner, consentCode);

    if (!accept) {
      await this.authService.decideMcpConsent(headers, consentCode, false);

      return {
        redirectUri: buildAccessDeniedRedirect(
          request.redirectURI,
          request.state,
        ),
      };
    }

    await this.findActiveClient(request.clientId);

    const { redirectURI } = await this.authService.decideMcpConsent(
      headers,
      consentCode,
      true,
    );
    const granted = [...new Set(permissions ?? MCP_DEFAULT_PERMISSIONS)];

    await this.prisma.mcpConnection.upsert({
      where: {
        profileId_clientId: {
          profileId: owner.profileId,
          clientId: request.clientId,
        },
      },
      create: {
        profileId: owner.profileId,
        clientId: request.clientId,
        permissions: granted,
      },
      update: { permissions: granted },
    });

    return { redirectUri: redirectURI };
  }

  /**
   * Daily housekeeping: tokens past their refresh window, and clients that
   * registered (anyone can) but were never authorized by anybody.
   */
  async purgeExpired(now = new Date()) {
    const tokens = await this.prisma.oauthAccessToken.deleteMany({
      where: { refreshTokenExpiresAt: { lt: now } },
    });
    const clients = await this.prisma.oauthApplication.deleteMany({
      where: {
        createdAt: { lt: new Date(now.getTime() - MCP_UNUSED_CLIENT_TTL_MS) },
        mcpConnections: { none: {} },
        accessTokens: { none: {} },
        consents: { none: {} },
      },
    });

    return { tokens: tokens.count, clients: clients.count };
  }

  /**
   * A consent code is only usable by the user it was issued to and only
   * while it waits for a decision; anything else looks like "not found".
   */
  private async findPendingRequest(
    owner: McpConnectionOwner,
    consentCode: string,
  ): Promise<McpConsentRequest> {
    const request = await this.authService.findMcpConsentRequest(consentCode);

    if (!request?.requireConsent || request.userId !== owner.userId) {
      throw new NotFoundException(
        'Pedido de autorização não encontrado ou expirado. Volte ao aplicativo e conecte de novo.',
      );
    }

    return request;
  }

  private async findActiveClient(clientId: string) {
    const client = await this.prisma.oauthApplication.findUnique({
      where: { clientId },
      select: { name: true, disabled: true },
    });

    if (!client || client.disabled) {
      throw new NotFoundException('Aplicativo não encontrado.');
    }

    return client;
  }

  private async findOwned(profileId: string, id: string) {
    const connection = await this.prisma.mcpConnection.findFirst({
      where: { id, profileId },
      select: { id: true, clientId: true },
    });

    if (!connection) {
      throw new NotFoundException('Conexão não encontrada.');
    }

    return connection;
  }
}
