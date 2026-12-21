// better-auth ships ESM only; these tests stub the service methods they use.
jest.mock('../../auth/services/better-auth.service', () => ({
  BetterAuthService: class {},
}));

import { NotFoundException } from '@nestjs/common';
import type { BetterAuthService } from '../../auth/services/better-auth.service';
import type { PrismaService } from '../../prisma/services/prisma.service';
import { McpConnectionsService } from '../services/mcp-connections.service';

const owner = { profileId: 'p1', userId: 'u1' };
const pending = {
  clientId: 'claude',
  userId: 'u1',
  redirectURI: 'https://claude.ai/api/mcp/auth_callback',
  scope: ['openid', 'offline_access'],
  requireConsent: true,
};
const headers = { cookie: 'session=1' };

function makeService() {
  const prisma = {
    mcpConnection: {
      findMany: jest.fn(),
      findFirst: jest.fn().mockResolvedValue({ id: 'c1', clientId: 'claude' }),
      findUnique: jest.fn().mockResolvedValue(null),
      update: jest.fn(),
      upsert: jest.fn().mockResolvedValue({}),
      delete: jest.fn().mockReturnValue('delete-connection'),
    },
    oauthApplication: {
      findUnique: jest
        .fn()
        .mockResolvedValue({ name: 'Claude', disabled: false }),
      deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
    },
    oauthAccessToken: {
      deleteMany: jest.fn().mockReturnValue('delete-tokens'),
    },
    $transaction: jest.fn().mockResolvedValue([]),
  };
  const auth = {
    findMcpConsentRequest: jest.fn().mockResolvedValue(pending),
    decideMcpConsent: jest
      .fn()
      .mockResolvedValue({ redirectURI: 'https://claude.ai/cb?code=new' }),
  };

  const service = new McpConnectionsService(
    prisma as unknown as PrismaService,
    auth as unknown as BetterAuthService,
  );

  return { service, prisma, auth };
}

describe('McpConnectionsService', () => {
  describe('getConsentRequest', () => {
    it('shows who is asking, where it returns to and the default permissions', async () => {
      const { service } = makeService();

      await expect(service.getConsentRequest(owner, 'code')).resolves.toEqual({
        clientName: 'Claude',
        redirectHost: 'claude.ai',
        permissions: ['events', 'finance', 'whatsapp'],
        reconnecting: false,
      });
    });

    it('pre-checks the current permissions on a reconnect', async () => {
      const { service, prisma } = makeService();
      prisma.mcpConnection.findUnique.mockResolvedValue({
        permissions: ['knowledge'],
      });

      await expect(
        service.getConsentRequest(owner, 'code'),
      ).resolves.toMatchObject({
        permissions: ['knowledge'],
        reconnecting: true,
      });
    });

    it.each([
      ['an unknown code', null],
      ['a code of another user', { ...pending, userId: 'u2' }],
      ['a code already decided', { ...pending, requireConsent: false }],
    ])('answers 404 for %s', async (_label, request) => {
      const { service, auth } = makeService();
      auth.findMcpConsentRequest.mockResolvedValue(request);

      await expect(
        service.getConsentRequest(owner, 'code'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('answers 404 for a disabled client', async () => {
      const { service, prisma } = makeService();
      prisma.oauthApplication.findUnique.mockResolvedValue({
        name: 'X',
        disabled: true,
      });

      await expect(
        service.getConsentRequest(owner, 'code'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('decideConsent', () => {
    it('saves the chosen permissions after better-auth issues the code', async () => {
      const { service, prisma, auth } = makeService();

      await expect(
        service.decideConsent(owner, headers, {
          consentCode: 'code',
          accept: true,
          permissions: ['events', 'knowledge'],
        }),
      ).resolves.toEqual({ redirectUri: 'https://claude.ai/cb?code=new' });

      expect(auth.decideMcpConsent).toHaveBeenCalledWith(headers, 'code', true);
      expect(prisma.mcpConnection.upsert).toHaveBeenCalledWith({
        where: { profileId_clientId: { profileId: 'p1', clientId: 'claude' } },
        create: {
          profileId: 'p1',
          clientId: 'claude',
          permissions: ['events', 'knowledge'],
        },
        update: { permissions: ['events', 'knowledge'] },
      });
      expect(auth.decideMcpConsent.mock.invocationCallOrder[0]).toBeLessThan(
        prisma.mcpConnection.upsert.mock.invocationCallOrder[0],
      );
    });

    it('uses the default permissions when none are sent', async () => {
      const { service, prisma } = makeService();

      await service.decideConsent(owner, headers, {
        consentCode: 'code',
        accept: true,
      });

      const [[upsert]] = prisma.mcpConnection.upsert.mock.calls as [
        [{ create: { permissions: string[] } }],
      ];
      expect(upsert.create.permissions).toEqual([
        'events',
        'finance',
        'whatsapp',
      ]);
    });

    it('denies without creating a connection and returns the state to the client', async () => {
      const { service, prisma, auth } = makeService();
      auth.findMcpConsentRequest.mockResolvedValue({
        ...pending,
        redirectURI: 'https://claude.ai/cb?tenant=1',
        state: 'st-9',
      });

      const { redirectUri } = await service.decideConsent(owner, headers, {
        consentCode: 'code',
        accept: false,
      });

      const url = new URL(redirectUri);
      expect(url.origin + url.pathname).toBe('https://claude.ai/cb');
      expect(url.searchParams.get('tenant')).toBe('1');
      expect(url.searchParams.get('error')).toBe('access_denied');
      expect(url.searchParams.get('state')).toBe('st-9');
      expect(auth.decideMcpConsent).toHaveBeenCalledWith(
        headers,
        'code',
        false,
      );
      expect(prisma.mcpConnection.upsert).not.toHaveBeenCalled();
    });

    it('does not save anything when better-auth refuses the consent', async () => {
      const { service, prisma, auth } = makeService();
      auth.decideMcpConsent.mockRejectedValue(new Error('Code expired'));

      await expect(
        service.decideConsent(owner, headers, {
          consentCode: 'code',
          accept: true,
        }),
      ).rejects.toThrow('Code expired');
      expect(prisma.mcpConnection.upsert).not.toHaveBeenCalled();
    });

    it('refuses a code of another user before calling better-auth', async () => {
      const { service, auth } = makeService();
      auth.findMcpConsentRequest.mockResolvedValue({
        ...pending,
        userId: 'u2',
      });

      await expect(
        service.decideConsent(owner, headers, {
          consentCode: 'code',
          accept: true,
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(auth.decideMcpConsent).not.toHaveBeenCalled();
    });
  });

  it('revokes by deleting the client tokens of the user and the connection', async () => {
    const { service, prisma } = makeService();

    await service.revoke(owner, 'c1');

    expect(prisma.mcpConnection.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'c1', profileId: 'p1' } }),
    );
    expect(prisma.oauthAccessToken.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'u1', clientId: 'claude' },
    });
    expect(prisma.$transaction).toHaveBeenCalledWith([
      'delete-tokens',
      'delete-connection',
    ]);
  });

  it('answers 404 when revoking a connection of another profile', async () => {
    const { service, prisma } = makeService();
    prisma.mcpConnection.findFirst.mockResolvedValue(null);

    await expect(service.revoke(owner, 'c9')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('maps connections for the connected apps page', async () => {
    const { service, prisma } = makeService();
    const createdAt = new Date('2026-12-01T00:00:00Z');
    prisma.mcpConnection.findMany.mockResolvedValue([
      {
        id: 'c1',
        profileId: 'p1',
        clientId: 'claude',
        permissions: ['events', 'legacy'],
        lastUsedAt: null,
        createdAt,
        updatedAt: createdAt,
        client: {
          name: null,
          redirectUrls:
            'https://claude.ai/api/mcp/auth_callback,https://claude.ai/other,not a url',
        },
      },
    ]);

    await expect(service.findAllByProfile('p1')).resolves.toEqual([
      {
        id: 'c1',
        clientName: 'Aplicativo sem nome',
        redirectHosts: ['claude.ai'],
        permissions: ['events'],
        createdAt,
        lastUsedAt: null,
      },
    ]);
  });

  it('purges expired tokens and clients nobody ever authorized', async () => {
    const { service, prisma } = makeService();
    prisma.oauthAccessToken.deleteMany.mockResolvedValue({ count: 3 });
    const now = new Date('2026-12-20T04:00:00Z');

    await expect(service.purgeExpired(now)).resolves.toEqual({
      tokens: 3,
      clients: 2,
    });
    expect(prisma.oauthAccessToken.deleteMany).toHaveBeenCalledWith({
      where: { refreshTokenExpiresAt: { lt: now } },
    });
    expect(prisma.oauthApplication.deleteMany).toHaveBeenCalledWith({
      where: {
        createdAt: { lt: new Date('2026-12-19T04:00:00Z') },
        mcpConnections: { none: {} },
        accessTokens: { none: {} },
        consents: { none: {} },
      },
    });
  });
});
