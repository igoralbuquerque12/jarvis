import { BadRequestException, NotFoundException } from '@nestjs/common';
import { McpError } from '@modelcontextprotocol/sdk/types.js';
import type { Profile } from '@prisma/client';
import type { AssistantToolDispatcherService } from '../../assistant/services/assistant-tool-dispatcher.service';
import type { AssistantToolsService } from '../../assistant/services/assistant-tools.service';
import type { AssistantTool } from '../../assistant/tools/tool.types';
import type { McpPermission } from '../constants/mcp-permissions.constant';
import type { McpHelperToolsService } from '../services/mcp-helper-tools.service';
import { McpToolsService } from '../services/mcp-tools.service';
import type { McpCaller } from '../types/mcp-caller.types';

const tool = (name: string, operations: string[]): AssistantTool => ({
  name,
  description: `${name} tool`,
  whenToUse: name,
  operations: operations.map((operation) => ({
    name: operation,
    whenToUse: operation,
    fields: [],
    example: {},
  })),
});

const profile = { id: 'p1', subscriptionId: 's1' } as Profile;

function caller(permissions: McpPermission[], plan = 1): McpCaller {
  return { profile, plan, permissions, via: 'oauth', connectionId: 'c1' };
}

function makeService() {
  const tools = {
    forPlan: jest.fn().mockReturnValue({
      tools: [
        tool('events', ['create_event', 'delete_event']),
        tool('finance', ['list_accounts']),
        tool('database_information', ['search_knowledge']),
      ],
      reference: '',
    }),
  };
  const dispatcher = {
    executeForProfile: jest.fn().mockResolvedValue({ ok: true }),
  };
  const helpers = {
    getContext: jest.fn().mockReturnValue({ timezone: 'UTC' }),
    listKnowledgeBases: jest.fn().mockResolvedValue({ bases: [] }),
    sendWhatsappMessage: jest.fn().mockResolvedValue({ sent: true }),
  };

  const service = new McpToolsService(
    tools as unknown as AssistantToolsService,
    dispatcher as unknown as AssistantToolDispatcherService,
    helpers as unknown as McpHelperToolsService,
  );

  return { service, tools, dispatcher, helpers };
}

const names = (service: McpToolsService, who: McpCaller) =>
  service.list(who).map((item) => item.name);

describe('McpToolsService', () => {
  it('lists the catalogue of the plan filtered by the connection permissions', () => {
    const { service, tools } = makeService();

    expect(names(service, caller(['events', 'whatsapp'], 3))).toEqual([
      'get_context',
      'create_event',
      'delete_event',
      'send_whatsapp_message',
    ]);
    expect(tools.forPlan).toHaveBeenCalledWith(3);
  });

  it('adds list_knowledge_bases only with the knowledge permission', () => {
    const { service } = makeService();

    expect(names(service, caller(['knowledge']))).toEqual([
      'get_context',
      'list_knowledge_bases',
      'search_knowledge',
    ]);
    expect(names(service, caller(['finance']))).toEqual([
      'get_context',
      'list_accounts',
    ]);
  });

  it('always offers get_context, even with no permission', () => {
    const { service } = makeService();

    expect(names(service, caller([]))).toEqual(['get_context']);
  });

  it('hides a tool the plan does not unlock even with the permission', () => {
    const { service, tools } = makeService();
    tools.forPlan.mockReturnValue({ tools: [], reference: '' });

    expect(names(service, caller(['events', 'finance']))).toEqual([
      'get_context',
    ]);
  });

  it('routes a catalogue call to the dispatcher with the caller profile', async () => {
    const { service, dispatcher } = makeService();

    await expect(
      service.call(caller(['events']), 'create_event', { content: 'x' }),
    ).resolves.toEqual({ content: [{ type: 'text', text: '{"ok":true}' }] });
    expect(dispatcher.executeForProfile).toHaveBeenCalledWith(profile, {
      tool: 'events',
      operation: 'create_event',
      data: { content: 'x' },
    });
  });

  it('routes helper tools to the helper service', async () => {
    const { service, helpers } = makeService();
    const who = caller(['whatsapp']);

    await service.call(who, 'send_whatsapp_message', { content: 'oi' });

    expect(helpers.sendWhatsappMessage).toHaveBeenCalledWith(who, {
      content: 'oi',
    });
  });

  it('refuses a tool outside the connection with a protocol error', async () => {
    const { service, dispatcher } = makeService();

    await expect(
      service.call(caller(['finance']), 'create_event', {}),
    ).rejects.toBeInstanceOf(McpError);
    expect(dispatcher.executeForProfile).not.toHaveBeenCalled();
  });

  it('returns handler errors as a readable tool result', async () => {
    const { service, dispatcher } = makeService();
    dispatcher.executeForProfile.mockRejectedValueOnce(
      new NotFoundException('Evento não encontrado.'),
    );

    await expect(
      service.call(caller(['events']), 'delete_event', {}),
    ).resolves.toEqual({
      isError: true,
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            error: { code: 'not_found', message: 'Evento não encontrado.' },
          }),
        },
      ],
    });
  });

  it('keeps the explicit code of an M2M error', async () => {
    const { service, dispatcher } = makeService();
    dispatcher.executeForProfile.mockRejectedValueOnce(
      new BadRequestException({
        code: 'unsupported_operation',
        message: 'Operação não existe.',
      }),
    );

    const result = await service.call(caller(['events']), 'create_event', {});

    expect(result.isError).toBe(true);
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual({
      error: { code: 'unsupported_operation', message: 'Operação não existe.' },
    });
  });
});
