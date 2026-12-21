// better-auth ships ESM only; these tests stub the service methods they use.
jest.mock('../../auth/services/better-auth.service', () => ({
  BetterAuthService: class {},
}));

import type { Profile } from '@prisma/client';
import type { ApiKeysService } from '../../api-keys/services/api-keys.service';
import type { BetterAuthService } from '../../auth/services/better-auth.service';
import type { PrismaService } from '../../prisma/services/prisma.service';
import { PlanRequiredException } from '../../subscription/errors/plan-required.exception';
import type { SubscriptionService } from '../../subscription/services/subscription.service';
import { MCP_PERMISSIONS } from '../constants/mcp-permissions.constant';
import { McpAuthService } from '../services/mcp-auth.service';

const profile = {
  id: 'p1',
  userId: 'u1',
  subscriptionId: 's1',
  active: true,
} as Profile;

const future = new Date(Date.now() + 60_000);
const past = new Date(Date.now() - 60_000);

function makeService() {
  const prisma = {
    oauthAccessToken: { findUnique: jest.fn() },
    profile: { findUnique: jest.fn().mockResolvedValue(profile) },
    mcpConnection: {
      findUnique: jest
        .fn()
        .mockResolvedValue({ id: 'c1', permissions: ['events', 'bogus'] }),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  const apiKeys = {
    verify: jest.fn().mockResolvedValue(null),
    touchLastUsed: jest.fn(),
  };
  const subscriptions = { findPlanNumber: jest.fn().mockResolvedValue(2) };
  const auth = { getAuthBaseURL: () => 'https://api.example.com' };

  const service = new McpAuthService(
    prisma as unknown as PrismaService,
    apiKeys as unknown as ApiKeysService,
    subscriptions as unknown as SubscriptionService,
    auth as unknown as BetterAuthService,
  );

  return { service, prisma, apiKeys };
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

describe('McpAuthService', () => {
  it('returns null without a token', async () => {
    const { service } = makeService();

    await expect(service.resolveCaller({})).resolves.toBeNull();
  });

  it('resolves a personal API key with every permission', async () => {
    const { service, apiKeys, prisma } = makeService();
    apiKeys.verify.mockResolvedValue({ id: 'k1', profile });

    await expect(
      service.resolveCaller(bearer('jrv_0123456789abcdefghij')),
    ).resolves.toEqual({
      profile,
      plan: 2,
      permissions: MCP_PERMISSIONS,
      via: 'api_key',
      connectionId: null,
    });
    expect(apiKeys.touchLastUsed).toHaveBeenCalledWith('k1');
    expect(prisma.oauthAccessToken.findUnique).not.toHaveBeenCalled();
  });

  it('resolves an OAuth token to the permissions of its connection', async () => {
    const { service, prisma } = makeService();
    prisma.oauthAccessToken.findUnique.mockResolvedValue({
      userId: 'u1',
      clientId: 'claude',
      accessTokenExpiresAt: future,
      client: { disabled: false },
    });

    await expect(service.resolveCaller(bearer('oauth-token'))).resolves.toEqual(
      {
        profile,
        plan: 2,
        permissions: ['events'],
        via: 'oauth',
        connectionId: 'c1',
      },
    );
    expect(prisma.mcpConnection.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { profileId_clientId: { profileId: 'p1', clientId: 'claude' } },
      }),
    );
    expect(prisma.mcpConnection.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'c1' } }),
    );
  });

  it.each([
    ['an unknown token', null],
    [
      'an expired token',
      {
        userId: 'u1',
        clientId: 'c',
        accessTokenExpiresAt: past,
        client: { disabled: false },
      },
    ],
    [
      'a disabled client',
      {
        userId: 'u1',
        clientId: 'c',
        accessTokenExpiresAt: future,
        client: { disabled: true },
      },
    ],
  ])('refuses %s', async (_label, token) => {
    const { service, prisma } = makeService();
    prisma.oauthAccessToken.findUnique.mockResolvedValue(token);

    await expect(service.resolveCaller(bearer('t'))).resolves.toBeNull();
  });

  it('refuses a token whose connection was never authorized or was revoked', async () => {
    const { service, prisma } = makeService();
    prisma.oauthAccessToken.findUnique.mockResolvedValue({
      userId: 'u1',
      clientId: 'claude',
      accessTokenExpiresAt: future,
      client: { disabled: false },
    });
    prisma.mcpConnection.findUnique.mockResolvedValue(null);

    await expect(service.resolveCaller(bearer('t'))).resolves.toBeNull();
  });

  it('refuses a token of an inactive profile', async () => {
    const { service, prisma } = makeService();
    prisma.oauthAccessToken.findUnique.mockResolvedValue({
      userId: 'u1',
      clientId: 'claude',
      accessTokenExpiresAt: future,
      client: { disabled: false },
    });
    prisma.profile.findUnique.mockResolvedValue({ ...profile, active: false });

    await expect(service.resolveCaller(bearer('t'))).resolves.toBeNull();
  });

  it('points 401 responses at the protected resource metadata', () => {
    const { service } = makeService();

    expect(service.challenge()).toBe(
      'Bearer resource_metadata="https://api.example.com/.well-known/oauth-protected-resource/mcp"',
    );
  });

  it('accepts every plan today', () => {
    const { service } = makeService();
    const caller = {
      profile,
      plan: 1,
      permissions: [],
      via: 'oauth' as const,
      connectionId: 'c1',
    };

    expect(() => service.assertPlan(caller)).not.toThrow();
    expect(() => service.assertPlan({ ...caller, plan: 0 })).toThrow(
      PlanRequiredException,
    );
  });
});
