import type { McpConnection, OauthApplication } from '@prisma/client';
import {
  isMcpPermission,
  McpPermission,
} from '../constants/mcp-permissions.constant';

/** Shown when a client registered without a `client_name`. */
export const UNNAMED_MCP_CLIENT = 'Aplicativo sem nome';

export interface McpConnectionView {
  id: string;
  /** Name the client gave itself when it registered (not verified). */
  clientName: string;
  /** Where the client receives its codes, e.g. "claude.ai": the trustworthy part. */
  redirectHosts: string[];
  permissions: McpPermission[];
  createdAt: Date;
  lastUsedAt: Date | null;
}

export interface McpConsentRequestView {
  clientName: string;
  /** Host the browser returns to after the user decides. */
  redirectHost: string;
  /** Pre-checked permissions: the current ones on a reconnect, else the defaults. */
  permissions: McpPermission[];
  /** Whether this client is already connected (the screen says "reconnect"). */
  reconnecting: boolean;
}

export function toMcpConnectionView(
  connection: McpConnection & {
    client: Pick<OauthApplication, 'name' | 'redirectUrls'>;
  },
): McpConnectionView {
  return {
    id: connection.id,
    clientName: connection.client.name?.trim() || UNNAMED_MCP_CLIENT,
    redirectHosts: [
      ...new Set(
        connection.client.redirectUrls.split(',').map(toHost).filter(Boolean),
      ),
    ],
    permissions: connection.permissions.filter(isMcpPermission),
    createdAt: connection.createdAt,
    lastUsedAt: connection.lastUsedAt,
  };
}

export function toHost(url: string): string {
  try {
    return new URL(url.trim()).host;
  } catch {
    return '';
  }
}
