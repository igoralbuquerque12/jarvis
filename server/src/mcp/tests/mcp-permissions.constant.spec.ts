import { ASSISTANT_TOOLS } from '../../assistant/tools/main.tools';
import {
  isMcpPermission,
  MCP_DEFAULT_PERMISSIONS,
  MCP_PERMISSIONS,
  MCP_TOOL_PERMISSIONS,
} from '../constants/mcp-permissions.constant';

describe('MCP permissions', () => {
  // A new catalogue tool must get a permission, or it stays hidden over MCP.
  it('maps every catalogue tool to a known permission', () => {
    const unmapped = ASSISTANT_TOOLS.map((tool) => tool.name).filter(
      (name) => !MCP_TOOL_PERMISSIONS[name],
    );

    expect(unmapped).toEqual([]);
    for (const tool of ASSISTANT_TOOLS) {
      expect(MCP_PERMISSIONS).toContain(MCP_TOOL_PERMISSIONS[tool.name]);
    }
  });

  it('leaves the knowledge bases off by default', () => {
    expect(MCP_DEFAULT_PERMISSIONS).not.toContain('knowledge');
    expect(MCP_DEFAULT_PERMISSIONS).toEqual(['events', 'finance', 'whatsapp']);
  });

  it('recognises only the declared permissions', () => {
    expect(isMcpPermission('finance')).toBe(true);
    expect(isMcpPermission('admin')).toBe(false);
  });
});
