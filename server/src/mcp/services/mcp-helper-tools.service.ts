import { ConflictException, Injectable } from '@nestjs/common';
import { MessageType } from '@prisma/client';
import { buildTemporalContext } from '../../assistant/utils/build-system-prompt';
import { validateDto } from '../../core/utils/validate-dto.util';
import { DatabaseInformationService } from '../../database-information/services/database-information.service';
import { MessagesService } from '../../messages/services/messages.service';
import { isWhatsappLinked } from '../../profile/entities/profile-me.view';
import { RateLimitService } from '../../redis/services/rate-limit.service';
import { WhatsappSenderService } from '../../whatsapp/services/whatsapp-sender.service';
import { MCP_WHATSAPP_RATE_LIMIT } from '../constants/mcp.constant';
import { SendWhatsappMessageDto } from '../dto/send-whatsapp-message.dto';
import type { McpCaller } from '../types/mcp-caller.types';

/** Behaviour of the MCP-only tools (definitions in `mcp-helper-tools.constant.ts`). */
@Injectable()
export class McpHelperToolsService {
  constructor(
    private readonly databaseInformationService: DatabaseInformationService,
    private readonly whatsappSenderService: WhatsappSenderService,
    private readonly messagesService: MessagesService,
    private readonly rateLimitService: RateLimitService,
  ) {}

  /** `get_context`: what n8n puts in the prompt as profile and clock. */
  getContext({ profile, permissions }: McpCaller) {
    return {
      name: profile.name.trim() || null,
      about: profile.about.trim() || null,
      whatsappLinked: isWhatsappLinked(profile),
      permissions,
      ...buildTemporalContext(profile.timezone),
    };
  }

  /** `list_knowledge_bases`: the index n8n renders as `<bases_de_conhecimento>`. */
  async listKnowledgeBases({ profile }: McpCaller) {
    return {
      bases: await this.databaseInformationService.findIndexByProfile(
        profile.id,
      ),
    };
  }

  /**
   * `send_whatsapp_message`: delivered first, then recorded as an AI message
   * so the WhatsApp assistant sees it in its history if the user replies.
   */
  async sendWhatsappMessage(
    { profile }: McpCaller,
    args: Record<string, unknown>,
  ) {
    const { content } = await validateDto(SendWhatsappMessageDto, args);

    if (!isWhatsappLinked(profile)) {
      throw new ConflictException(
        'O usuário ainda não vinculou o WhatsApp ao Jarvis.',
      );
    }

    await this.rateLimitService.consume(
      `mcp:whatsapp:rate-limit:${profile.id}`,
      MCP_WHATSAPP_RATE_LIMIT,
    );

    await this.whatsappSenderService.sendMessage(profile.jid, content);
    await this.messagesService.create({
      userId: profile.id,
      content,
      type: MessageType.AI,
    });

    return { sent: true, sentAt: new Date().toISOString() };
  }
}
