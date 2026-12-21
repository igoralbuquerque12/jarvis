import type { McpPermission } from '../../types/api';

interface McpPermissionInfo {
  value: McpPermission;
  label: string;
  description: string;
  /** Shown under the switch: why this one deserves a second look. */
  warning?: string;
}

/**
 * Tool groups a connected app may use, in display order. Mirrors
 * `server/src/mcp/constants/mcp-permissions.constant.ts`.
 */
export const MCP_PERMISSION_OPTIONS: McpPermissionInfo[] = [
  {
    value: 'events',
    label: 'Lembretes',
    description: 'Criar, listar, alterar e cancelar lembretes e rotinas.',
  },
  {
    value: 'finance',
    label: 'Finanças',
    description:
      'Contas, transações, categorias, metas, recorrências e investimentos.',
  },
  {
    value: 'knowledge',
    label: 'Bases de conhecimento',
    description: 'Buscar e ler as bases de texto que você cadastrou.',
    warning:
      'Suas bases podem ter senhas e documentos. O que o app ler vai para os servidores dele.',
  },
  {
    value: 'whatsapp',
    label: 'Mensagens no WhatsApp',
    description: 'Mandar mensagens para o seu próprio WhatsApp, em nome do Jarvis.',
  },
];

export function mcpPermissionLabel(value: McpPermission): string {
  return (
    MCP_PERMISSION_OPTIONS.find((option) => option.value === value)?.label ??
    value
  );
}
