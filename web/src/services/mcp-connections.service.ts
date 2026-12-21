import { apiFetch } from '../lib/api';
import { apiBaseUrl } from '../lib/config';
import type {
  McpConnection,
  McpConsentDecision,
  McpConsentRequest,
  McpPermission,
} from '../types/api';

/** The URL users paste into Claude, ChatGPT or Gemini. */
export const mcpServerUrl = `${apiBaseUrl}/mcp`;

/** The OAuth authorize endpoint the connect page sends the browser back to. */
export function mcpAuthorizeUrl(search: string): string {
  return `${apiBaseUrl}/api/auth/mcp/authorize?${search}`;
}

export function getMyMcpConnections(): Promise<McpConnection[]> {
  return apiFetch<McpConnection[]>('/mcp-connections/me');
}

export function updateMyMcpConnection(
  id: string,
  permissions: McpPermission[],
): Promise<McpConnection> {
  return apiFetch<McpConnection>(`/mcp-connections/me/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ permissions }),
  });
}

export function revokeMyMcpConnection(id: string): Promise<null> {
  return apiFetch<null>(`/mcp-connections/me/${id}`, { method: 'DELETE' });
}

export function getMcpConsentRequest(
  consentCode: string,
): Promise<McpConsentRequest> {
  const query = new URLSearchParams({ consentCode });
  return apiFetch<McpConsentRequest>(`/mcp-connections/me/consent?${query}`);
}

export function decideMcpConsent(payload: {
  consentCode: string;
  accept: boolean;
  permissions?: McpPermission[];
}): Promise<McpConsentDecision> {
  return apiFetch<McpConsentDecision>('/mcp-connections/me/consent', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
