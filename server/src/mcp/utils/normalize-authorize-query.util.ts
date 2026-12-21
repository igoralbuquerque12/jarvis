import {
  MCP_DEFAULT_SCOPES,
  MCP_REQUIRED_SCOPE,
} from '../../auth/constants/mcp-oauth.constant';

const SUPPORTED_SCOPES = MCP_DEFAULT_SCOPES.split(' ');

/**
 * Rewrites the query of an MCP authorize request so the better-auth plugin:
 * - always shows the consent screen (it only does with `prompt=consent`,
 *   and an open client registration means anyone can send the user here);
 * - grants `offline_access` (without it the refresh token is refused);
 * - never fails on scopes it does not know (Jarvis authorizes with the
 *   permissions chosen on the consent screen, not with OAuth scopes).
 *
 * Returns the new query string, or null when it is already normalized.
 */
export function normalizeAuthorizeQuery(search: string): string | null {
  const params = new URLSearchParams(search);
  let changed = false;

  if (params.get('prompt') !== 'consent') {
    params.set('prompt', 'consent');
    changed = true;
  }

  const scope = params.get('scope');
  if (scope !== null) {
    const requested = scope.split(' ').filter(Boolean);
    const normalized = [
      ...new Set([
        ...requested.filter((item) => SUPPORTED_SCOPES.includes(item)),
        MCP_REQUIRED_SCOPE,
      ]),
    ];

    if (normalized.join(' ') !== requested.join(' ')) {
      params.set('scope', normalized.join(' '));
      changed = true;
    }
  }

  return changed ? params.toString() : null;
}
