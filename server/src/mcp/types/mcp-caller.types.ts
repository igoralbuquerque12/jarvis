import type { Profile } from '@prisma/client';
import type { McpPermission } from '../constants/mcp-permissions.constant';

/** Who is calling `/mcp`, resolved by `McpAuthGuard` from the bearer token. */
export interface McpCaller {
  profile: Profile;
  plan: number;
  /** Tool groups this caller may use (all of them for a personal API key). */
  permissions: readonly McpPermission[];
  /** An OAuth connector (Claude, ChatGPT, Gemini) or a personal API key. */
  via: 'oauth' | 'api_key';
  /** The `mcp_connections` row behind an OAuth token; null for API keys. */
  connectionId: string | null;
}
