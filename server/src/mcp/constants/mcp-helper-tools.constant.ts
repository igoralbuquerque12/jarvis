import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { ASSISTANT_MESSAGE_MAX_LENGTH } from '../../assistant/constants/assistant-message.constant';

/**
 * Tools that exist only over MCP. In n8n the same information is part of the
 * prompt (`<perfil_do_usuario>`, `<bases_de_conhecimento>`) and the message
 * goes through `enviar_mensagem`; an MCP client has neither, so it asks.
 */
export const GET_CONTEXT_TOOL: Tool = {
  name: 'get_context',
  description:
    'Dados do usuário do Jarvis: nome, sobre ele, fuso horário, data e hora atuais nesse fuso (now em ISO-8601 com offset e nowHuman por extenso), se o WhatsApp está vinculado e quais grupos de ferramentas esta conexão pode usar. Chame antes de criar ou alterar lembretes e sempre que precisar da data atual ou do nome do usuário.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: {
    title: 'Contexto do usuário',
    readOnlyHint: true,
    openWorldHint: false,
  },
};

export const LIST_KNOWLEDGE_BASES_TOOL: Tool = {
  name: 'list_knowledge_bases',
  description:
    'Lista as bases de conhecimento do usuário com id, nome e descrição (sem o conteúdo). Use a descrição para decidir se vale ler uma base inteira com get_database_information depois que search_knowledge não bastou.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: {
    title: 'Listar bases de conhecimento',
    readOnlyHint: true,
    openWorldHint: false,
  },
};

export const SEND_WHATSAPP_MESSAGE_TOOL: Tool = {
  name: 'send_whatsapp_message',
  description:
    'Envia agora uma mensagem de texto do Jarvis para o WhatsApp do próprio usuário (nunca para outras pessoas). Use quando ele pedir para mandar algo no WhatsApp dele, como um resumo ou uma lista. Para enviar em uma data futura, crie um lembrete com create_event. Falha com conflict se o usuário ainda não vinculou o WhatsApp.',
  inputSchema: {
    type: 'object',
    properties: {
      content: {
        type: 'string',
        description: `Texto da mensagem, exatamente como o usuário vai ler. Até ${ASSISTANT_MESSAGE_MAX_LENGTH} caracteres.`,
        minLength: 1,
        maxLength: ASSISTANT_MESSAGE_MAX_LENGTH,
      },
    },
    required: ['content'],
    additionalProperties: false,
  },
  annotations: {
    title: 'Enviar mensagem no WhatsApp',
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
};
