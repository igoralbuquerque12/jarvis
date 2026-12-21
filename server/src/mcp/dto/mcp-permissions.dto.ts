import { ArrayUnique, IsArray, IsIn } from 'class-validator';
import {
  MCP_PERMISSIONS,
  McpPermission,
} from '../constants/mcp-permissions.constant';

/** Body of `PATCH /mcp-connections/me/:id`. */
export class UpdateMcpConnectionDto {
  @IsArray()
  @ArrayUnique()
  @IsIn(MCP_PERMISSIONS, { each: true })
  permissions: McpPermission[];
}
