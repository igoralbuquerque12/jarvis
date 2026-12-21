import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { AssistantModule } from '../assistant/assistant.module';
import { AuthModule } from '../auth/auth.module';
import { DatabaseInformationModule } from '../database-information/database-information.module';
import { MessagesModule } from '../messages/messages.module';
import { ProfileModule } from '../profile/profile.module';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { McpConnectionsController } from './controllers/mcp-connections.controller';
import { McpWellKnownController } from './controllers/mcp-well-known.controller';
import { McpController } from './controllers/mcp.controller';
import { McpAuthGuard } from './guards/mcp-auth.guard';
import { McpOauthCleanupSchedule } from './schedules/mcp-oauth-cleanup.schedule';
import { McpAuthService } from './services/mcp-auth.service';
import { McpAuthorizeGateService } from './services/mcp-authorize-gate.service';
import { McpConnectionsService } from './services/mcp-connections.service';
import { McpHelperToolsService } from './services/mcp-helper-tools.service';
import { McpServerService } from './services/mcp-server.service';
import { McpToolsService } from './services/mcp-tools.service';

/**
 * Jarvis as an MCP server: the same assistant tools n8n uses, reachable
 * from Claude, ChatGPT, Gemini and any MCP client. See `docs/README.md`.
 */
@Module({
  imports: [
    AuthModule,
    AssistantModule,
    ApiKeysModule,
    ProfileModule,
    DatabaseInformationModule,
    MessagesModule,
    WhatsappModule,
  ],
  controllers: [
    McpController,
    McpWellKnownController,
    McpConnectionsController,
  ],
  providers: [
    McpAuthGuard,
    McpAuthService,
    McpAuthorizeGateService,
    McpConnectionsService,
    McpHelperToolsService,
    McpServerService,
    McpToolsService,
    McpOauthCleanupSchedule,
  ],
  exports: [McpAuthorizeGateService],
})
export class McpModule {}
