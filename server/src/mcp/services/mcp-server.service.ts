import { HttpStatus, Injectable } from '@nestjs/common';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import type { Request, Response } from 'express';
import { RateLimitService } from '../../redis/services/rate-limit.service';
import {
  MCP_INSTRUCTIONS,
  MCP_RATE_LIMIT,
  MCP_SERVER_INFO,
} from '../constants/mcp.constant';
import type { McpCaller } from '../types/mcp-caller.types';
import { McpToolsService } from './mcp-tools.service';

/**
 * Speaks the MCP protocol (JSON-RPC over Streamable HTTP) on `POST /mcp`.
 *
 * Stateless: every request gets its own server and transport, with no MCP
 * session id. Jarvis never pushes anything to the client, so there is no
 * stream to keep open and any API instance can answer any request.
 */
@Injectable()
export class McpServerService {
  constructor(
    private readonly mcpToolsService: McpToolsService,
    private readonly rateLimitService: RateLimitService,
  ) {}

  async handle(
    request: Request,
    response: Response,
    caller: McpCaller,
  ): Promise<void> {
    await this.rateLimitService.consume(
      `mcp:rate-limit:${caller.profile.id}`,
      MCP_RATE_LIMIT,
    );

    const server = this.createServer(caller);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    response.on('close', () => {
      void transport.close();
      void server.close();
    });

    await server.connect(transport);
    await transport.handleRequest(request, response, request.body);
  }

  /** GET (server stream) and DELETE (end session) do not apply here. */
  rejectMethod(response: Response): void {
    response
      .status(HttpStatus.METHOD_NOT_ALLOWED)
      .setHeader('Allow', 'POST')
      .json({
        jsonrpc: '2.0',
        error: { code: -32000, message: 'Method not allowed.' },
        id: null,
      });
  }

  // The low-level `Server` (not `McpServer`) because the tool list is built
  // per caller from the catalogue's JSON Schema; `McpServer` only registers
  // tools from Zod schemas.
  private createServer(caller: McpCaller): Server {
    const server = new Server(MCP_SERVER_INFO, {
      capabilities: { tools: {} },
      instructions: MCP_INSTRUCTIONS,
    });

    server.setRequestHandler(ListToolsRequestSchema, () => ({
      tools: this.mcpToolsService.list(caller),
    }));
    server.setRequestHandler(CallToolRequestSchema, (request) =>
      this.mcpToolsService.call(
        caller,
        request.params.name,
        request.params.arguments ?? {},
      ),
    );

    return server;
  }
}
