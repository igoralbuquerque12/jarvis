// better-auth ships ESM only: stand-ins with the same contract (an error
// class and its type guard) are enough for the hook logic.
jest.mock('better-auth/api', () => {
  class APIError extends Error {
    constructor(
      readonly status: string,
      readonly body?: unknown,
    ) {
      super(status);
    }
  }

  return {
    APIError,
    isAPIError: (error: unknown) => error instanceof APIError,
  };
});

import { APIError } from 'better-auth/api';
import {
  enforceMcpConsent,
  McpTokenHookContext,
  readTokenRequest,
  rotateMcpRefreshToken,
} from './mcp-oauth-hooks.util';

function makeContext(
  overrides: Partial<McpTokenHookContext> & {
    verification?: string | null;
  } = {},
) {
  const findVerificationValue = jest
    .fn()
    .mockResolvedValue(
      overrides.verification === undefined
        ? null
        : overrides.verification === null
          ? null
          : { value: overrides.verification },
    );
  const findOne = jest.fn().mockResolvedValue(null);
  const update = jest.fn().mockResolvedValue({});
  const ctx: McpTokenHookContext = {
    path: overrides.path ?? '/mcp/token',
    body: overrides.body,
    context: {
      returned: overrides.context?.returned,
      internalAdapter: { findVerificationValue },
      adapter: { findOne, update },
    },
  };

  return { ctx, findVerificationValue, findOne, update };
}

describe('enforceMcpConsent', () => {
  it('refuses to exchange a code still waiting for consent', async () => {
    const { ctx } = makeContext({
      body: { grant_type: 'authorization_code', code: 'c1' },
      verification: JSON.stringify({ requireConsent: true }),
    });

    await expect(enforceMcpConsent(ctx)).rejects.toBeInstanceOf(APIError);
  });

  it('lets a consented code through', async () => {
    const { ctx, findVerificationValue } = makeContext({
      body: { grant_type: 'authorization_code', code: 'c2' },
      verification: JSON.stringify({ requireConsent: false }),
    });

    await expect(enforceMcpConsent(ctx)).resolves.toBeUndefined();
    expect(findVerificationValue).toHaveBeenCalledWith('c2');
  });

  it('leaves unknown codes to the plugin', async () => {
    const { ctx } = makeContext({
      body: { grant_type: 'authorization_code', code: 'nope' },
      verification: null,
    });

    await expect(enforceMcpConsent(ctx)).resolves.toBeUndefined();
  });

  it('ignores other endpoints and grants', async () => {
    const other = makeContext({ path: '/sign-in/email', body: { code: 'x' } });
    const refresh = makeContext({ body: { grant_type: 'refresh_token' } });

    await enforceMcpConsent(other.ctx);
    await enforceMcpConsent(refresh.ctx);

    expect(other.findVerificationValue).not.toHaveBeenCalled();
    expect(refresh.findVerificationValue).not.toHaveBeenCalled();
  });
});

describe('rotateMcpRefreshToken', () => {
  const now = new Date('2026-12-20T12:00:00Z');
  const graceEnd = new Date('2026-12-20T12:01:00Z');
  const refreshBody = { grant_type: 'refresh_token', refresh_token: 'old-rt' };
  const success = { returned: { access_token: 'new' } } as never;

  it('shortens the used pair to the grace window after a successful refresh', async () => {
    const { ctx, findOne, update } = makeContext({
      body: refreshBody,
      context: success,
    });
    findOne.mockResolvedValue({
      accessTokenExpiresAt: new Date('2026-12-20T12:30:00Z'),
      refreshTokenExpiresAt: new Date('2027-01-19T12:00:00Z'),
    });

    await rotateMcpRefreshToken(ctx, now);

    expect(update).toHaveBeenCalledWith({
      model: 'oauthAccessToken',
      where: [{ field: 'refreshToken', value: 'old-rt' }],
      update: {
        refreshTokenExpiresAt: graceEnd,
        accessTokenExpiresAt: graceEnd,
      },
    });
  });

  it('keeps an access token that already expires sooner', async () => {
    const { ctx, findOne, update } = makeContext({
      body: refreshBody,
      context: success,
    });
    const soon = new Date('2026-12-20T12:00:10Z');
    findOne.mockResolvedValue({
      accessTokenExpiresAt: soon,
      refreshTokenExpiresAt: '2027-01-19T12:00:00.000Z',
    });

    await rotateMcpRefreshToken(ctx, now);

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        update: { refreshTokenExpiresAt: graceEnd, accessTokenExpiresAt: soon },
      }),
    );
  });

  it('never extends a pair that is already retiring (reuse inside the window)', async () => {
    const { ctx, findOne, update } = makeContext({
      body: refreshBody,
      context: success,
    });
    findOne.mockResolvedValue({
      accessTokenExpiresAt: new Date('2026-12-20T12:00:30Z'),
      refreshTokenExpiresAt: new Date('2026-12-20T12:00:30Z'),
    });

    await rotateMcpRefreshToken(ctx, now);

    expect(update).not.toHaveBeenCalled();
  });

  it('changes nothing when the refresh failed', async () => {
    const { ctx, findOne, update } = makeContext({
      body: refreshBody,
      context: {
        returned: new APIError('UNAUTHORIZED', { error: 'invalid_grant' }),
      } as never,
    });

    await rotateMcpRefreshToken(ctx, now);

    expect(findOne).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('does nothing on a code exchange', async () => {
    const { ctx, findOne } = makeContext({
      body: { grant_type: 'authorization_code', code: 'c' },
      context: success,
    });

    await rotateMcpRefreshToken(ctx, now);

    expect(findOne).not.toHaveBeenCalled();
  });
});

describe('readTokenRequest', () => {
  it('reads JSON, form data and URL-encoded bodies', () => {
    const form = new FormData();
    form.set('grant_type', 'refresh_token');

    expect(readTokenRequest({ grant_type: 'a', n: 1 })).toEqual({
      grant_type: 'a',
    });
    expect(readTokenRequest(form)).toEqual({ grant_type: 'refresh_token' });
    expect(readTokenRequest(new URLSearchParams('code=x'))).toEqual({
      code: 'x',
    });
    expect(readTokenRequest(undefined)).toEqual({});
  });
});
