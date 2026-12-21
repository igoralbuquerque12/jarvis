import {
  Controller,
  Delete,
  Get,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { CurrentMcpCaller } from '../decorators/current-mcp-caller.decorator';
import { McpAuthGuard } from '../guards/mcp-auth.guard';
import { McpServerService } from '../services/mcp-server.service';
import type { McpCaller } from '../types/mcp-caller.types';

/**
 * The URL users paste into Claude, ChatGPT or Gemini:
 * `https://<API_DOMAIN>/mcp`. Public by design, unlike `/assistant-m2m`.
 */
@Controller('mcp')
export class McpController {
  constructor(private readonly mcpServerService: McpServerService) {}

  @Post()
  @UseGuards(McpAuthGuard)
  handle(
    @Req() request: Request,
    @Res() response: Response,
    @CurrentMcpCaller() caller: McpCaller,
  ) {
    return this.mcpServerService.handle(request, response, caller);
  }

  @Get()
  rejectGet(@Res() response: Response) {
    this.mcpServerService.rejectMethod(response);
  }

  @Delete()
  rejectDelete(@Res() response: Response) {
    this.mcpServerService.rejectMethod(response);
  }
}
