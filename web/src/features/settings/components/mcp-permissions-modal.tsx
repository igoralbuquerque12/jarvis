import type { FormEvent } from 'react';
import { useState } from 'react';
import { Alert } from '../../../components/ui/alert';
import { Button } from '../../../components/ui/button';
import { IconCheck } from '../../../components/ui/icons';
import { Modal, ModalActions } from '../../../components/ui/modal';
import { updateMyMcpConnection } from '../../../services/mcp-connections.service';
import type { McpConnection, McpPermission } from '../../../types/api';
import { McpPermissionList } from '../../connections/components/mcp-permission-list';

interface McpPermissionsModalProps {
  connection: McpConnection;
  onSaved: (connection: McpConnection) => void;
  onClose: () => void;
}

export function McpPermissionsModal({
  connection,
  onSaved,
  onClose,
}: McpPermissionsModalProps) {
  const [permissions, setPermissions] = useState<McpPermission[]>(
    connection.permissions,
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError(null);

    try {
      onSaved(await updateMyMcpConnection(connection.id, permissions));
      onClose();
    } catch (submitError) {
      setFormError(
        submitError instanceof Error
          ? submitError.message
          : 'Não foi possível salvar as permissões.',
      );
      setSaving(false);
    }
  }

  return (
    <Modal title={`O que ${connection.clientName} pode usar`} onClose={onClose}>
      <form className="form" onSubmit={(event) => void handleSubmit(event)}>
        <p className="hint">
          Vale a partir da próxima ação do aplicativo, sem precisar conectar de
          novo.
        </p>

        <McpPermissionList
          value={permissions}
          onChange={setPermissions}
          disabled={saving}
        />

        {formError ? <Alert variant="error">{formError}</Alert> : null}

        <ModalActions>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" disabled={saving}>
            <IconCheck />
            {saving ? 'Salvando…' : 'Salvar'}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
