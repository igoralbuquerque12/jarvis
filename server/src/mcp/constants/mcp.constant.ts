import type { RateLimitQuota } from '../../redis/services/rate-limit.service';
import { FREE_TIER_PLAN } from '../../subscription/constants/subscription-plans.constant';

/**
 * Lowest plan allowed to use `/mcp`. Every plan today; raise it here to make
 * MCP a paid feature (the tools themselves are already filtered by plan).
 */
export const MCP_MIN_PLAN = FREE_TIER_PLAN;

export const MCP_SERVER_INFO = {
  name: 'jarvis',
  title: 'Jarvis',
  version: '1.0.0',
} as const;

/**
 * Every MCP request of a profile (tool listing included). Roomy for an agent
 * working through a task, low enough to stop a client stuck in a loop.
 */
export const MCP_RATE_LIMIT: RateLimitQuota = {
  maxRequests: 120,
  windowSeconds: 60,
};

/**
 * `send_whatsapp_message` of a profile. A client steered by a malicious page
 * or e-mail must not be able to flood the user's WhatsApp.
 */
export const MCP_WHATSAPP_RATE_LIMIT: RateLimitQuota = {
  maxRequests: 10,
  windowSeconds: 60,
};

/**
 * Dynamic client registration is open to anyone, so clients that registered
 * but never got a connection are dropped after a day by the cleanup schedule.
 */
export const MCP_UNUSED_CLIENT_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * The catalogue texts were written for the n8n prompt and point at its XML
 * blocks. Over MCP those blocks do not exist: they are replaced by the tool
 * that gives the same information (or by the conversation itself). Order
 * matters: the "em <tag>" forms first.
 */
export const MCP_PROMPT_TAG_REPLACEMENTS: ReadonlyArray<
  readonly [RegExp, string]
> = [
  [/em <perfil_do_usuario>/g, 'retornado por get_context'],
  [/<perfil_do_usuario>/g, 'get_context'],
  [/<bases_de_conhecimento>/g, 'list_knowledge_bases'],
  [/em <eventos_em_cache>/g, 'no histórico desta conversa'],
  [/<eventos_em_cache>/g, 'o histórico desta conversa'],
];

/**
 * Sent to the client on `initialize`. The knowledge rule (search first, read
 * a whole base only when the search is not enough) is the same written in
 * `assistant/config/guideline.config.ts`, the tool descriptor and the n8n
 * *Build prompt* node: keep the four in sync.
 */
export const MCP_INSTRUCTIONS = [
  'Você está conectado ao Jarvis, o assistente pessoal do usuário (o mesmo que ele usa no WhatsApp). As ferramentas agem nos dados reais dele: lembretes, finanças e bases de conhecimento.',
  'Antes de criar ou alterar lembretes, ou de interpretar datas relativas ("amanhã", "segunda"), chame get_context: ele traz o nome, o fuso horário e a data e hora atuais do usuário. Envie datas e horas em ISO-8601 com o offset desse fuso.',
  'Lembretes criados aqui são enviados pelo Jarvis no WhatsApp do usuário na hora marcada; confirme ao usuário o horário devolvido em scheduledAtLocal.',
  'Bases de conhecimento: sempre comece por search_knowledge. Só leia uma base inteira com get_database_information quando a busca não bastar e a descrição da base em list_knowledge_bases indicar que ela ajuda.',
  'Erros chegam como { "error": { "code", "message", "fields"? } }. validation_error: corrija os campos indicados e tente uma vez. not_found: liste de novo para obter o id certo. conflict ou unavailable: explique ao usuário. unsupported_operation: a ferramenta não está liberada para esta conexão ou plano.',
  'Peça confirmação ao usuário antes de excluir qualquer coisa.',
].join('\n\n');
