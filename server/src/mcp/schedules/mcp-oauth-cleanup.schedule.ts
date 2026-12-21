import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { McpConnectionsService } from '../services/mcp-connections.service';

/** Drops expired MCP tokens and client registrations nobody authorized. */
@Injectable()
export class McpOauthCleanupSchedule {
  private readonly logger = new Logger(McpOauthCleanupSchedule.name);

  constructor(private readonly mcpConnectionsService: McpConnectionsService) {}

  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async purge(): Promise<void> {
    try {
      const { tokens, clients } =
        await this.mcpConnectionsService.purgeExpired();

      if (tokens > 0 || clients > 0) {
        this.logger.log(
          `Removed ${tokens} expired MCP tokens and ${clients} unused MCP clients.`,
        );
      }
    } catch (error) {
      this.logger.error(
        'MCP OAuth cleanup failed.',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
