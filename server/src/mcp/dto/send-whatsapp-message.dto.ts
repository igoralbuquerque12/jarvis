import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { ASSISTANT_MESSAGE_MAX_LENGTH } from '../../assistant/constants/assistant-message.constant';

/** Arguments of the MCP `send_whatsapp_message` tool. */
export class SendWhatsappMessageDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(ASSISTANT_MESSAGE_MAX_LENGTH)
  content: string;
}
