import { APIError, isAPIError } from 'better-auth/api';
import {
  MCP_REFRESH_REUSE_GRACE_SECONDS,
  MCP_TOKEN_ENDPOINT,
} from '../constants/mcp-oauth.constant';

/**
 * The slice of a better-auth hook context these hooks read. Kept minimal so
 * the hooks are plain functions, testable without booting better-auth.
 */
export interface McpTokenHookContext {
  path?: string;
  body?: unknown;
  context: {
    returned?: unknown;
    internalAdapter: {
      findVerificationValue(
        identifier: string,
      ): Promise<{ value: string } | null>;
    };
    adapter: {
      findOne<T>(data: {
        model: string;
        where: { field: string; value: string }[];
      }): Promise<T | null>;
      update<T>(data: {
        model: string;
        where: { field: string; value: string }[];
        update: Record<string, unknown>;
      }): Promise<T | null>;
    };
  };
}

/**
 * Before `/mcp/token`: an authorization code that is still waiting for the
 * user's consent cannot be exchanged. The plugin only checks this on its
 * consent endpoint, not on the token endpoint.
 */
export async function enforceMcpConsent(
  ctx: McpTokenHookContext,
): Promise<void> {
  if (ctx.path !== MCP_TOKEN_ENDPOINT) {
    return;
  }

  const { grant_type, code } = readTokenRequest(ctx.body);
  if (grant_type !== 'authorization_code' || !code) {
    return;
  }

  const verification =
    await ctx.context.internalAdapter.findVerificationValue(code);

  if (verification && isAwaitingConsent(verification.value)) {
    throw new APIError('UNAUTHORIZED', {
      error: 'invalid_grant',
      error_description: 'The authorization code is waiting for consent.',
    });
  }
}

/**
 * After `/mcp/token`: retire the refresh token that was just used. The plugin
 * issues a new pair but keeps the old one valid for its whole 30 days, so
 * every renewal would leave one more live refresh token behind. The used
 * pair now expires after a short grace window (parallel or retried refresh)
 * and is never extended by reusing it inside that window.
 */
export async function rotateMcpRefreshToken(
  ctx: McpTokenHookContext,
  now = new Date(),
): Promise<void> {
  if (ctx.path !== MCP_TOKEN_ENDPOINT || isAPIError(ctx.context.returned)) {
    return;
  }

  const { grant_type, refresh_token } = readTokenRequest(ctx.body);
  if (grant_type !== 'refresh_token' || !refresh_token) {
    return;
  }

  const where = [{ field: 'refreshToken', value: refresh_token }];
  const used = await ctx.context.adapter.findOne<{
    accessTokenExpiresAt: Date | string;
    refreshTokenExpiresAt: Date | string;
  }>({ model: 'oauthAccessToken', where });

  const graceEnd = new Date(
    now.getTime() + MCP_REFRESH_REUSE_GRACE_SECONDS * 1000,
  );

  if (!used || new Date(used.refreshTokenExpiresAt) <= graceEnd) {
    return;
  }

  const accessExpiresAt = new Date(used.accessTokenExpiresAt);

  await ctx.context.adapter.update({
    model: 'oauthAccessToken',
    where,
    update: {
      refreshTokenExpiresAt: graceEnd,
      accessTokenExpiresAt:
        accessExpiresAt < graceEnd ? accessExpiresAt : graceEnd,
    },
  });
}

/** Token requests arrive as JSON or form-encoded; read both. */
export function readTokenRequest(body: unknown): Record<string, string> {
  if (body instanceof FormData || body instanceof URLSearchParams) {
    return Object.fromEntries(
      [...body.entries()].filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string',
      ),
    );
  }

  if (typeof body !== 'object' || body === null) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(body).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  );
}

function isAwaitingConsent(value: string): boolean {
  try {
    const parsed = JSON.parse(value) as { requireConsent?: unknown };
    return parsed.requireConsent === true;
  } catch {
    return false;
  }
}
