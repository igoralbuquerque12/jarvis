import type { Tool, ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import type {
  AssistantTool,
  ToolField,
  ToolOperation,
} from '../../assistant/tools/tool.types';
import { MCP_PROMPT_TAG_REPLACEMENTS } from '../constants/mcp.constant';

const READ_ONLY_PREFIXES = ['list_', 'find_', 'search_', 'get_'];
const DESTRUCTIVE_PREFIXES = ['delete_'];

/**
 * One MCP tool per catalogue operation. n8n receives the whole catalogue as
 * prompt text behind a single generic tool; MCP clients work better with a
 * named tool and a real JSON Schema per action, which the field descriptors
 * already carry.
 */
export function toMcpToolDefinition(
  tool: AssistantTool,
  operation: ToolOperation,
): Tool {
  const description = [
    tool.description,
    operation.whenToUse,
    operation.notes,
    `Exemplo de argumentos: ${JSON.stringify(operation.example)}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  return {
    name: operation.name,
    description: adaptPromptText(description),
    inputSchema: fieldsToInputSchema(operation.fields),
    annotations: annotationsFor(operation.name),
  };
}

export function fieldsToInputSchema(fields: ToolField[]): Tool['inputSchema'] {
  const properties = Object.fromEntries(
    fields.map((field) => [field.name, fieldToSchema(field)]),
  );
  const required = fields
    .filter((field) => field.required === true)
    .map((field) => field.name);

  return {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
    additionalProperties: false,
  };
}

/**
 * Hints clients use to decide when to ask the user before running a tool.
 * Derived from the operation name, which the catalogue keeps consistent.
 */
export function annotationsFor(operationName: string): ToolAnnotations {
  const readOnly = READ_ONLY_PREFIXES.some((prefix) =>
    operationName.startsWith(prefix),
  );
  const destructive = DESTRUCTIVE_PREFIXES.some((prefix) =>
    operationName.startsWith(prefix),
  );

  return {
    readOnlyHint: readOnly,
    ...(readOnly ? {} : { destructiveHint: destructive }),
    openWorldHint: false,
  };
}

export function adaptPromptText(text: string): string {
  return MCP_PROMPT_TAG_REPLACEMENTS.reduce(
    (current, [pattern, replacement]) => current.replace(pattern, replacement),
    text,
  );
}

function fieldToSchema(field: ToolField): Record<string, unknown> {
  const schema: Record<string, unknown> = {
    type: field.type,
    description: adaptPromptText(field.description),
  };

  if (field.enum) {
    schema.enum = [...field.enum];
  }

  // "color" is not a JSON Schema format: spell it as the pattern it means.
  if (field.format === 'color') {
    schema.pattern = '^#[0-9A-Fa-f]{6}$';
  } else if (field.format) {
    schema.format = field.format;
  }

  if (field.type === 'array' && field.items) {
    schema.items = field.items;
  }

  return schema;
}
