import { ConflictException, HttpException } from '@nestjs/common';
import { MessageType, type Profile } from '@prisma/client';
import { M2mValidationException } from '../../core/errors/m2m.errors';
import type { DatabaseInformationService } from '../../database-information/services/database-information.service';
import type { MessagesService } from '../../messages/services/messages.service';
import type { RateLimitService } from '../../redis/services/rate-limit.service';
import type { WhatsappSenderService } from '../../whatsapp/services/whatsapp-sender.service';
import { McpHelperToolsService } from '../services/mcp-helper-tools.service';
import type { McpCaller } from '../types/mcp-caller.types';

const baseProfile = {
  id: 'p1',
  name: ' Igor ',
  about: '',
  timezone: 'America/Sao_Paulo',
  jid: '5511999999999@s.whatsapp.net',
} as Profile;

function caller(profile: Partial<Profile> = {}): McpCaller {
  return {
    profile: { ...baseProfile, ...profile },
    plan: 1,
    permissions: ['events', 'whatsapp'],
    via: 'oauth',
    connectionId: 'c1',
  };
}

function makeService() {
  const bases = {
    findIndexByProfile: jest
      .fn()
      .mockResolvedValue([
        { id: 'b1', name: 'Casa', description: 'Dados da casa' },
      ]),
  };
  const sender = { sendMessage: jest.fn().mockResolvedValue({ sent: true }) };
  const messages = { create: jest.fn().mockResolvedValue({}) };
  const rateLimit = { consume: jest.fn().mockResolvedValue(undefined) };

  const service = new McpHelperToolsService(
    bases as unknown as DatabaseInformationService,
    sender as unknown as WhatsappSenderService,
    messages as unknown as MessagesService,
    rateLimit as unknown as RateLimitService,
  );

  return { service, bases, sender, messages, rateLimit };
}

describe('McpHelperToolsService', () => {
  describe('getContext', () => {
    it('returns the profile, the clock in its timezone and the permissions', () => {
      const { service } = makeService();

      const context = service.getContext(caller());

      expect(context).toMatchObject({
        name: 'Igor',
        about: null,
        whatsappLinked: true,
        permissions: ['events', 'whatsapp'],
        timezone: 'America/Sao_Paulo',
      });
      expect(context.now).toMatch(/-03:00$/);
    });

    it('falls back to the default zone for an invalid timezone', () => {
      const { service } = makeService();

      expect(
        service.getContext(caller({ timezone: 'Mars/Base' })).timezone,
      ).toBe('America/Sao_Paulo');
    });

    it('reports an unpaired WhatsApp', () => {
      const { service } = makeService();

      expect(service.getContext(caller({ jid: null })).whatsappLinked).toBe(
        false,
      );
    });
  });

  it('lists the knowledge bases of the profile', async () => {
    const { service, bases } = makeService();

    await expect(service.listKnowledgeBases(caller())).resolves.toEqual({
      bases: [{ id: 'b1', name: 'Casa', description: 'Dados da casa' }],
    });
    expect(bases.findIndexByProfile).toHaveBeenCalledWith('p1');
  });

  describe('sendWhatsappMessage', () => {
    it('sends to the profile own WhatsApp and records it as an AI message', async () => {
      const { service, sender, messages, rateLimit } = makeService();

      await expect(
        service.sendWhatsappMessage(caller(), { content: '  Resumo do dia  ' }),
      ).resolves.toMatchObject({ sent: true });

      expect(rateLimit.consume).toHaveBeenCalledWith(
        'mcp:whatsapp:rate-limit:p1',
        { maxRequests: 10, windowSeconds: 60 },
      );
      expect(sender.sendMessage).toHaveBeenCalledWith(
        baseProfile.jid,
        'Resumo do dia',
      );
      expect(messages.create).toHaveBeenCalledWith({
        userId: 'p1',
        content: 'Resumo do dia',
        type: MessageType.AI,
      });
    });

    it('validates the arguments', async () => {
      const { service, sender } = makeService();

      await expect(
        service.sendWhatsappMessage(caller(), { content: '   ' }),
      ).rejects.toBeInstanceOf(M2mValidationException);
      await expect(
        service.sendWhatsappMessage(caller(), { content: 'oi', to: '+5511' }),
      ).rejects.toBeInstanceOf(M2mValidationException);
      expect(sender.sendMessage).not.toHaveBeenCalled();
    });

    it('refuses when WhatsApp is not paired', async () => {
      const { service, sender } = makeService();

      await expect(
        service.sendWhatsappMessage(caller({ jid: null }), { content: 'oi' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(sender.sendMessage).not.toHaveBeenCalled();
    });

    it('stops when the WhatsApp quota is exhausted', async () => {
      const { service, sender, rateLimit } = makeService();
      rateLimit.consume.mockRejectedValue(new HttpException('limite', 429));

      await expect(
        service.sendWhatsappMessage(caller(), { content: 'oi' }),
      ).rejects.toBeInstanceOf(HttpException);
      expect(sender.sendMessage).not.toHaveBeenCalled();
    });
  });
});
