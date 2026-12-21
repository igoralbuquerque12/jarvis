import express from 'express';
import request from 'supertest';
import type { Profile } from '@prisma/client';
import type { RateLimitService } from '../../redis/services/rate-limit.service';
import { McpServerService } from '../services/mcp-server.service';
import type { McpToolsService } from '../services/mcp-tools.service';
import type { McpCaller } from '../types/mcp-caller.types';

const caller: McpCaller = {
  profile: { id: 'p1' } as Profile,
  plan: 1,
  permissions: ['events'],
  via: 'api_key',
  connectionId: null,
};

const ACCEPT = 'application/json, text/event-stream';

function makeApp() {
  const tools = {
    list: jest.fn().mockReturnValue([
      {
        name: 'get_context',
        description: 'Contexto.',
        inputSchema: { type: 'object', properties: {} },
      },
    ]),
    call: jest
      .fn()
      .mockResolvedValue({ content: [{ type: 'text', text: '{"ok":true}' }] }),
  };
  const rateLimit = { consume: jest.fn().mockResolvedValue(undefined) };
  const service = new McpServerService(
    tools as unknown as McpToolsService,
    rateLimit as unknown as RateLimitService,
  );

  const app = express();
  app.use(express.json());
  app.post('/mcp', (req, res, next) => {
    service.handle(req, res, caller).catch(next);
  });
  app.get('/mcp', (_req, res) => service.rejectMethod(res));

  return { app, tools, rateLimit };
}

const rpc = (method: string, params: Record<string, unknown> = {}, id = 1) => ({
  jsonrpc: '2.0',
  id,
  method,
  params,
});

interface RpcResponse {
  result: {
    serverInfo?: { name: string };
    capabilities?: Record<string, unknown>;
    instructions?: string;
    tools?: { name: string }[];
    content?: unknown[];
  };
}

const resultOf = (response: request.Response) =>
  (response.body as RpcResponse).result;

describe('McpServerService (Streamable HTTP, stateless)', () => {
  it('answers initialize with the server info, instructions and tools capability', async () => {
    const { app } = makeApp();

    const response = await request(app)
      .post('/mcp')
      .set('Accept', ACCEPT)
      .send(
        rpc('initialize', {
          protocolVersion: '2025-06-18',
          capabilities: {},
          clientInfo: { name: 'test-client', version: '1.0.0' },
        }),
      );

    expect(response.status).toBe(200);
    expect(response.headers['mcp-session-id']).toBeUndefined();
    expect(resultOf(response).serverInfo).toMatchObject({ name: 'jarvis' });
    expect(resultOf(response).capabilities).toHaveProperty('tools');
    expect(resultOf(response).instructions).toContain('get_context');
  });

  it('lists the tools of the caller', async () => {
    const { app, tools, rateLimit } = makeApp();

    const response = await request(app)
      .post('/mcp')
      .set('Accept', ACCEPT)
      .set('mcp-protocol-version', '2025-06-18')
      .send(rpc('tools/list'));

    expect(response.status).toBe(200);
    expect(resultOf(response).tools?.map((t) => t.name)).toEqual([
      'get_context',
    ]);
    expect(tools.list).toHaveBeenCalledWith(caller);
    expect(rateLimit.consume).toHaveBeenCalledWith('mcp:rate-limit:p1', {
      maxRequests: 120,
      windowSeconds: 60,
    });
  });

  it('runs a tool call for the caller', async () => {
    const { app, tools } = makeApp();

    const response = await request(app)
      .post('/mcp')
      .set('Accept', ACCEPT)
      .set('mcp-protocol-version', '2025-06-18')
      .send(rpc('tools/call', { name: 'get_context', arguments: { a: 1 } }));

    expect(response.status).toBe(200);
    expect(resultOf(response)).toEqual({
      content: [{ type: 'text', text: '{"ok":true}' }],
    });
    expect(tools.call).toHaveBeenCalledWith(caller, 'get_context', { a: 1 });
  });

  it('stops before the protocol when the rate limit is exceeded', async () => {
    const { app, rateLimit, tools } = makeApp();
    rateLimit.consume.mockRejectedValue(new Error('429'));

    const response = await request(app)
      .post('/mcp')
      .set('Accept', ACCEPT)
      .send(rpc('tools/list'));

    expect(response.status).toBe(500);
    expect(tools.list).not.toHaveBeenCalled();
  });

  it('answers 405 to GET (no server stream in stateless mode)', async () => {
    const { app } = makeApp();

    const response = await request(app).get('/mcp');

    expect(response.status).toBe(405);
    expect(response.headers.allow).toBe('POST');
  });
});
