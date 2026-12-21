import { useState } from 'react';
import { Badge } from '../../../components/ui/badge';
import { IconButton } from '../../../components/ui/button';
import { IconEdit, IconPlug, IconTrash } from '../../../components/ui/icons';
import type { McpConnection } from '../../../types/api';
import { mcpPermissionLabel } from '../../connections/mcp-permissions';

const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
});

function formatDate(iso: string | null): string {
  return iso ? dateFormatter.format(new Date(iso)) : 'nunca';
}

interface McpConnectionRowProps {
  connection: McpConnection;
  onEdit: () => void;
  onRevoke: () => Promise<void>;
}

export function McpConnectionRow({
  connection,
  onEdit,
  onRevoke,
}: McpConnectionRowProps) {
  const [busy, setBusy] = useState(false);

  async function handleRevoke() {
    const confirmed = window.confirm(
      `Desconectar "${connection.clientName}"? O aplicativo perde o acesso ao Jarvis na hora.`,
    );
    if (!confirmed) {
      return;
    }

    setBusy(true);
    try {
      await onRevoke();
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="hc-row mcp-row">
      <span className="hc-row__icon">
        <IconPlug />
      </span>
      <div className="hc-row__body">
        <div className="hc-row__head">
          <span className="hc-row__name">{connection.clientName}</span>
          {connection.redirectHosts.map((host) => (
            <span key={host} className="key-chip">
              {host}
            </span>
          ))}
        </div>
        <div className="mcp-row__perms">
          {connection.permissions.length > 0 ? (
            connection.permissions.map((permission) => (
              <Badge key={permission} variant="plain">
                {mcpPermissionLabel(permission)}
              </Badge>
            ))
          ) : (
            <span className="mcp-row__none">Nenhuma ferramenta liberada</span>
          )}
        </div>
        <span className="mcp-row__meta">
          Conectado em {formatDate(connection.createdAt)} · Último uso:{' '}
          {formatDate(connection.lastUsedAt)}
        </span>
      </div>
      <div className="hc-row__actions">
        <IconButton
          label="Editar permissões"
          onClick={onEdit}
          disabled={busy}
        >
          <IconEdit />
        </IconButton>
        <IconButton
          label="Desconectar"
          danger
          onClick={() => void handleRevoke()}
          disabled={busy}
        >
          <IconTrash />
        </IconButton>
      </div>
    </li>
  );
}
