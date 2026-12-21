import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  MCP_PERMISSIONS,
  McpPermission,
} from '../constants/mcp-permissions.constant';

/** Query of `GET /mcp-connections/me/consent`. */
export class McpConsentQueryDto {
  /** `consent_code` the better-auth plugin put in the connect page URL. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  consentCode: string;
}

/** Body of `POST /mcp-connections/me/consent`. */
export class DecideMcpConsentDto extends McpConsentQueryDto {
  @IsBoolean()
  accept: boolean;

  /** Tool groups granted to the client. Ignored when `accept` is false. */
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(MCP_PERMISSIONS, { each: true })
  permissions?: McpPermission[];
}
