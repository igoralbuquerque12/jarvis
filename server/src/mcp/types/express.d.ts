import type { McpCaller } from './mcp-caller.types';

declare module 'express-serve-static-core' {
  interface Request {
    /** Caller resolved by `McpAuthGuard`. Present only on `/mcp`. */
    mcpCaller?: McpCaller;
  }
}
