// better-auth ships ESM only; these tests stub the service methods they use.
jest.mock('../../auth/services/better-auth.service', () => ({
  BetterAuthService: class {},
}));

import type { Request, Response } from 'express';
import type { BetterAuthService } from '../../auth/services/better-auth.service';
import { McpAuthorizeGateService } from '../services/mcp-authorize-gate.service';

const query =
  'response_type=code&client_id=abc&redirect_uri=https%3A%2F%2Fclaude.ai%2Fcb&code_challenge=x&code_challenge_method=S256&state=s1';

function makeGate(session: unknown) {
  const auth = {
    getSession: jest.fn().mockResolvedValue(session),
    getWebOrigin: () => 'https://app.example.com',
  };

  return {
    gate: new McpAuthorizeGateService(auth as unknown as BetterAuthService),
    auth,
  };
}

const flushPromises = () =>
  new Promise<void>((resolve) => setImmediate(resolve));

const request = (search: string, method = 'GET') =>
  ({
    method,
    originalUrl: `/api/auth/mcp/authorize?${search}`,
    headers: {},
  }) as unknown as Request;

describe('McpAuthorizeGateService', () => {
  it('sends a visitor without session to the web connect page with the same query', async () => {
    const { gate } = makeGate(null);

    await expect(gate.resolveRedirect(request(query))).resolves.toBe(
      `https://app.example.com/conectar?${query}`,
    );
  });

  it('sends a logged-in user back with the consent screen forced', async () => {
    const { gate } = makeGate({ user: { id: 'u1' } });

    const location = await gate.resolveRedirect(request(query));

    expect(location).toMatch(/^\/api\/auth\/mcp\/authorize\?/);
    expect(new URLSearchParams(location?.split('?')[1]).get('prompt')).toBe(
      'consent',
    );
  });

  it('lets a normalized request through to better-auth', async () => {
    const { gate } = makeGate({ user: { id: 'u1' } });

    await expect(
      gate.resolveRedirect(request(`${query}&prompt=consent`)),
    ).resolves.toBeNull();
  });

  describe('middleware', () => {
    it('redirects when the gate says so', async () => {
      const { gate } = makeGate(null);
      const redirect = jest.fn();
      const next = jest.fn();

      gate.middleware(
        request(query),
        { redirect } as unknown as Response,
        next,
      );
      await flushPromises();

      expect(redirect).toHaveBeenCalledWith(
        302,
        `https://app.example.com/conectar?${query}`,
      );
      expect(next).not.toHaveBeenCalled();
    });

    it('passes non-GET requests straight through', () => {
      const { gate, auth } = makeGate(null);
      const next = jest.fn();

      gate.middleware(request(query, 'POST'), {} as Response, next);

      expect(next).toHaveBeenCalledWith();
      expect(auth.getSession).not.toHaveBeenCalled();
    });

    it('forwards session lookup failures to express', async () => {
      const { gate, auth } = makeGate(null);
      const failure = new Error('db down');
      auth.getSession.mockRejectedValue(failure);
      const next = jest.fn();

      gate.middleware(request(query), {} as Response, next);
      await flushPromises();

      expect(next).toHaveBeenCalledWith(failure);
    });
  });
});
