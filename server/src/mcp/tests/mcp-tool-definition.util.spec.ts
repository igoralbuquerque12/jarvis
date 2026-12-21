import { ASSISTANT_TOOLS } from '../../assistant/tools/main.tools';
import type {
  AssistantTool,
  ToolField,
} from '../../assistant/tools/tool.types';
import {
  GET_CONTEXT_TOOL,
  LIST_KNOWLEDGE_BASES_TOOL,
  SEND_WHATSAPP_MESSAGE_TOOL,
} from '../constants/mcp-helper-tools.constant';
import {
  adaptPromptText,
  annotationsFor,
  fieldsToInputSchema,
  toMcpToolDefinition,
} from '../utils/mcp-tool-definition.util';

const N8N_PROMPT_TAG =
  /<(perfil_do_usuario|bases_de_conhecimento|eventos_em_cache)>/;

describe('fieldsToInputSchema', () => {
  it('maps fields to JSON Schema properties and lists only required ones', () => {
    const fields: ToolField[] = [
      {
        name: 'type',
        type: 'string',
        description: 'Tipo.',
        required: true,
        enum: ['A', 'B'],
      },
      {
        name: 'when',
        type: 'string',
        description: 'Quando.',
        format: 'date-time',
      },
      {
        name: 'tags',
        type: 'array',
        description: 'Tags.',
        items: { type: 'string' },
      },
    ];

    expect(fieldsToInputSchema(fields)).toEqual({
      type: 'object',
      properties: {
        type: { type: 'string', description: 'Tipo.', enum: ['A', 'B'] },
        when: { type: 'string', description: 'Quando.', format: 'date-time' },
        tags: {
          type: 'array',
          description: 'Tags.',
          items: { type: 'string' },
        },
      },
      required: ['type'],
      additionalProperties: false,
    });
  });

  it('spells the "color" format as a pattern', () => {
    const schema = fieldsToInputSchema([
      { name: 'color', type: 'string', description: 'Cor.', format: 'color' },
    ]);

    expect(schema.properties?.color).toEqual({
      type: 'string',
      description: 'Cor.',
      pattern: '^#[0-9A-Fa-f]{6}$',
    });
  });

  it('omits "required" when every field is optional', () => {
    expect(fieldsToInputSchema([])).toEqual({
      type: 'object',
      properties: {},
      additionalProperties: false,
    });
  });
});

describe('annotationsFor', () => {
  it.each([
    'list_accounts',
    'find_active_events',
    'search_knowledge',
    'get_database_information',
  ])('marks %s as read only', (name) => {
    expect(annotationsFor(name)).toEqual({
      readOnlyHint: true,
      openWorldHint: false,
    });
  });

  it('marks delete operations as destructive', () => {
    expect(annotationsFor('delete_event')).toEqual({
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: false,
    });
  });

  it('marks other writes as non destructive', () => {
    expect(annotationsFor('create_transaction')).toEqual({
      readOnlyHint: false,
      destructiveHint: false,
      openWorldHint: false,
    });
  });
});

describe('adaptPromptText', () => {
  it('replaces the n8n prompt blocks with their MCP equivalents', () => {
    expect(
      adaptPromptText('usando o nome do usuário em <perfil_do_usuario>'),
    ).toBe('usando o nome do usuário retornado por get_context');
    expect(adaptPromptText('Id copiado de <bases_de_conhecimento>.')).toBe(
      'Id copiado de list_knowledge_bases.',
    );
    expect(
      adaptPromptText('use o eventSeriesId presente em <eventos_em_cache>.'),
    ).toBe('use o eventSeriesId presente no histórico desta conversa.');
    expect(adaptPromptText('Consulte <eventos_em_cache> primeiro')).toBe(
      'Consulte o histórico desta conversa primeiro',
    );
  });

  it('keeps the message placeholders the reminders use', () => {
    const text = '"Oi, <nome>. Você me pediu para te lembrar de <ação>."';

    expect(adaptPromptText(text)).toBe(text);
  });
});

describe('the whole catalogue over MCP', () => {
  const definitions = ASSISTANT_TOOLS.flatMap((tool: AssistantTool) =>
    tool.operations.map((operation) => toMcpToolDefinition(tool, operation)),
  );
  const allTools = [
    GET_CONTEXT_TOOL,
    LIST_KNOWLEDGE_BASES_TOOL,
    SEND_WHATSAPP_MESSAGE_TOOL,
    ...definitions,
  ];

  it('gives every tool a unique, protocol-safe name', () => {
    const names = allTools.map((tool) => tool.name);

    expect(new Set(names).size).toBe(names.length);
    for (const name of names) {
      expect(name).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
    }
  });

  it('never leaks an n8n prompt block into descriptions or fields', () => {
    for (const tool of allTools) {
      expect(JSON.stringify(tool)).not.toMatch(N8N_PROMPT_TAG);
    }
  });

  it('includes the tool context and an example in every description', () => {
    for (const definition of definitions) {
      expect(definition.description).toContain('Exemplo de argumentos:');
    }
  });
});
