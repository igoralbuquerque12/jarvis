/**
 * Tool groups a user can grant to each MCP client on the consent screen.
 * The web repeats these values and their labels in
 * `web/src/features/connections/mcp-permissions.ts`; keep both in sync.
 */
export const MCP_PERMISSIONS = [
  'events',
  'finance',
  'knowledge',
  'whatsapp',
] as const;

export type McpPermission = (typeof MCP_PERMISSIONS)[number];

/**
 * Pre-checked on the consent screen. Knowledge is opt-in: the bases may hold
 * passwords and documents, and an MCP client sends what it reads to its own
 * model provider.
 */
export const MCP_DEFAULT_PERMISSIONS: readonly McpPermission[] = [
  'events',
  'finance',
  'whatsapp',
];

/**
 * Which permission unlocks each tool of `ASSISTANT_TOOLS`. A catalogue tool
 * missing here is never exposed over MCP (fail closed); the spec of this
 * file asserts every catalogue tool is mapped.
 */
export const MCP_TOOL_PERMISSIONS: Readonly<Record<string, McpPermission>> = {
  events: 'events',
  finance: 'finance',
  database_information: 'knowledge',
};

export function isMcpPermission(value: string): value is McpPermission {
  return (MCP_PERMISSIONS as readonly string[]).includes(value);
}
