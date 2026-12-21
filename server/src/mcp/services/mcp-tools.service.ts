import { Injectable, Logger } from '@nestjs/common';
import {
  ErrorCode,
  McpError,
  type CallToolResult,
  type Tool,
} from '@modelcontextprotocol/sdk/types.js';
import { AssistantToolDispatcherService } from '../../assistant/services/assistant-tool-dispatcher.service';
import { AssistantToolsService } from '../../assistant/services/assistant-tools.service';
import { translateM2mError } from '../../core/utils/translate-m2m-error.util';
import {
  GET_CONTEXT_TOOL,
  LIST_KNOWLEDGE_BASES_TOOL,
  SEND_WHATSAPP_MESSAGE_TOOL,
} from '../constants/mcp-helper-tools.constant';
import { MCP_TOOL_PERMISSIONS } from '../constants/mcp-permissions.constant';
import type { McpCaller } from '../types/mcp-caller.types';
import { toMcpToolDefinition } from '../utils/mcp-tool-definition.util';
import { McpHelperToolsService } from './mcp-helper-tools.service';

const KNOWLEDGE_TOOL_NAME = 'database_information';

interface McpToolEntry {
  definition: Tool;
  run: (args: Record<string, unknown>) => unknown;
}

/**
 * The tools one caller sees over MCP: the assistant catalogue narrowed by
 * plan (the same filter n8n gets) and by the permissions of the connection,
 * plus the MCP-only helpers. Every catalogue call goes through the same
 * dispatcher and handlers n8n uses.
 */
@Injectable()
export class McpToolsService {
  private readonly logger = new Logger(McpToolsService.name);

  constructor(
    private readonly assistantToolsService: AssistantToolsService,
    private readonly assistantToolDispatcherService: AssistantToolDispatcherService,
    private readonly mcpHelperToolsService: McpHelperToolsService,
  ) {}

  list(caller: McpCaller): Tool[] {
    return this.toolset(caller).map((entry) => entry.definition);
  }

  async call(
    caller: McpCaller,
    name: string,
    args: Record<string, unknown>,
  ): Promise<CallToolResult> {
    const entry = this.toolset(caller).find(
      (item) => item.definition.name === name,
    );

    if (!entry) {
      throw new McpError(
        ErrorCode.InvalidParams,
        `Ferramenta "${name}" não está disponível para esta conexão.`,
      );
    }

    this.logger.log(
      `MCP tool "${name}" called by profile ${caller.profile.id} via ${caller.via}.`,
    );

    try {
      const result = await entry.run(args);

      return {
        content: [{ type: 'text', text: JSON.stringify(result ?? null) }],
      };
    } catch (exception) {
      const { status, body } = translateM2mError(exception);

      if (status >= 500) {
        this.logger.error(
          `MCP tool "${name}" failed.`,
          exception instanceof Error ? exception.stack : String(exception),
        );
      }

      // A tool error goes back as a result, not a protocol error, so the
      // model can read the code and fix its call.
      return {
        isError: true,
        content: [{ type: 'text', text: JSON.stringify(body) }],
      };
    }
  }

  private toolset(caller: McpCaller): McpToolEntry[] {
    const allowed = new Set(caller.permissions);
    const { tools } = this.assistantToolsService.forPlan(caller.plan);

    const entries: McpToolEntry[] = [
      {
        definition: GET_CONTEXT_TOOL,
        run: () => this.mcpHelperToolsService.getContext(caller),
      },
    ];

    for (const tool of tools) {
      const permission = MCP_TOOL_PERMISSIONS[tool.name];
      if (!permission || !allowed.has(permission)) {
        continue;
      }

      if (tool.name === KNOWLEDGE_TOOL_NAME) {
        entries.push({
          definition: LIST_KNOWLEDGE_BASES_TOOL,
          run: () => this.mcpHelperToolsService.listKnowledgeBases(caller),
        });
      }

      for (const operation of tool.operations) {
        entries.push({
          definition: toMcpToolDefinition(tool, operation),
          run: (args) =>
            this.assistantToolDispatcherService.executeForProfile(
              caller.profile,
              { tool: tool.name, operation: operation.name, data: args },
            ),
        });
      }
    }

    if (allowed.has('whatsapp')) {
      entries.push({
        definition: SEND_WHATSAPP_MESSAGE_TOOL,
        run: (args) =>
          this.mcpHelperToolsService.sendWhatsappMessage(caller, args),
      });
    }

    return entries;
  }
}
