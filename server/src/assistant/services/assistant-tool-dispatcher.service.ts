import { Injectable } from '@nestjs/common';
import type { Profile } from '@prisma/client';

import {
  unsupportedOperation,
  unsupportedTool,
} from '../../core/errors/m2m.errors';
import type { AssistantToolContext } from '../tools/tool-handler';
import { AssistantRunService } from './assistant-run.service';
import { AssistantToolRegistry } from './assistant-tool-registry.service';
import { AssistantToolsService } from './assistant-tools.service';

export interface ToolCall {
  tool: string;
  operation: string;
  data?: Record<string, unknown>;
}

/**
 * Single entry point of every assistant tool call, from n8n (a run) or from
 * an MCP client. The profile comes from the caller's credentials (never from
 * the model) and the plan is enforced here too, not only by narrowing the
 * catalogue the model receives.
 */
@Injectable()
export class AssistantToolDispatcherService {
  constructor(
    private readonly assistantRunService: AssistantRunService,
    private readonly assistantToolsService: AssistantToolsService,
    private readonly assistantToolRegistry: AssistantToolRegistry,
  ) {}

  /** n8n path: the profile is the owner of the active run. */
  async execute(runId: string, call: ToolCall) {
    const { profile } = await this.assistantRunService.findActive(runId);

    return this.executeForProfile(profile, call, { runId });
  }

  async executeForProfile(
    profile: Pick<Profile, 'id' | 'subscriptionId'>,
    { tool, operation, data = {} }: ToolCall,
    context: AssistantToolContext = {},
  ) {
    const { tools } = await this.assistantToolsService.forProfile(profile);

    const descriptor = tools.find((item) => item.name === tool);
    if (!descriptor) {
      throw unsupportedTool(tool);
    }

    if (!descriptor.operations.some((item) => item.name === operation)) {
      throw unsupportedOperation(operation);
    }

    return this.assistantToolRegistry
      .get(tool)
      .execute(profile.id, operation, data, context);
  }
}
