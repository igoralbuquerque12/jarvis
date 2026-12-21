/**
 * Jarvis is the OAuth server of its own MCP endpoint (better-auth `mcp`
 * plugin). These values tie the plugin, the authorize gate and the web
 * connect page together.
 */

/** The MCP endpoint (the OAuth "protected resource"), relative to the API. */
export const MCP_RESOURCE_PATH = '/mcp';

/** Web page that logs the user in and shows the consent screen. */
export const MCP_CONNECT_PAGE_PATH = '/conectar';

/** Where better-auth is mounted in `main.ts`. */
export const AUTH_BASE_PATH = '/api/auth';

/** Plugin endpoints, relative to `AUTH_BASE_PATH` (better-auth `ctx.path`). */
export const MCP_AUTHORIZE_ENDPOINT = '/mcp/authorize';
export const MCP_TOKEN_ENDPOINT = '/mcp/token';

/** One hour; the client renews it silently with its refresh token. */
export const MCP_ACCESS_TOKEN_TTL_SECONDS = 60 * 60;

/**
 * 30 days without using a connector before the user has to connect again.
 * Every renewal issues a new refresh token with a fresh 30 days.
 */
export const MCP_REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

/**
 * After a refresh, the used pair keeps working this long instead of dying
 * at once: a client that refreshes twice in parallel, or loses the response
 * and retries, is not logged out. The window is never extended.
 */
export const MCP_REFRESH_REUSE_GRACE_SECONDS = 60;

/**
 * The plugin only accepts a refresh when the grant carries `offline_access`,
 * and clients rarely ask for it, so the authorize gate always adds it.
 */
export const MCP_REQUIRED_SCOPE = 'offline_access';
export const MCP_DEFAULT_SCOPES = 'openid profile email offline_access';
