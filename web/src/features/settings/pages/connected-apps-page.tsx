import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from '../../../components/ui/alert';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Card, CardHeader } from '../../../components/ui/card';
import { EmptyState } from '../../../components/ui/empty-state';
import { IconCopy } from '../../../components/ui/icons';
import { PageHeader } from '../../../components/ui/page-header';
import { Segmented } from '../../../components/ui/segmented';
import { Spinner } from '../../../components/ui/spinner';
import { useMyMcpConnections } from '../../../hooks/use-my-mcp-connections';
import {
  mcpServerUrl,
  revokeMyMcpConnection,
} from '../../../services/mcp-connections.service';
import type { McpConnection } from '../../../types/api';
import { CodeBlock } from '../components/code-block';
import { McpConnectionRow } from '../components/mcp-connection-row';
import { McpPermissionsModal } from '../components/mcp-permissions-modal';

type Client = 'claude' | 'chatgpt' | 'gemini' | 'code';

const CLIENTS: { value: Client; label: string }[] = [
  { value: 'claude', label: 'Claude' },
  { value: 'chatgpt', label: 'ChatGPT' },
  { value: 'gemini', label: 'Gemini' },
  { value: 'code', label: 'Terminal' },
];

const STEPS: Record<Exclude<Client, 'code'>, { title: string; text: string }[]> =
  {
    claude: [
      {
        title: 'Adicione o conector',
        text: 'Em Configurações › Conectores, escolha "Adicionar conector personalizado".',
      },
      {
        title: 'Cole a URL',
        text: 'Use o nome "Jarvis" e a URL acima. Deixe os campos de OAuth em branco.',
      },
      {
        title: 'Autorize',
        text: 'Clique em Conectar, entre na sua conta do Jarvis e escolha o que o Claude pode usar.',
      },
    ],
    chatgpt: [
      {
        title: 'Crie o app',
        text: 'Em Configurações › Apps, com o modo desenvolvedor ligado, crie um app novo.',
      },
      {
        title: 'Cole a URL',
        text: 'Informe a URL acima e escolha a autenticação OAuth.',
      },
      {
        title: 'Autorize',
        text: 'Entre na sua conta do Jarvis e escolha o que o ChatGPT pode usar.',
      },
    ],
    gemini: [
      {
        title: 'Abra os conectores',
        text: 'No Gemini pela web, vá em Conectores e escolha "+ Personalizado".',
      },
      {
        title: 'Cole a URL',
        text: 'Informe a URL acima. Client ID e Client secret ficam em branco.',
      },
      {
        title: 'Autorize',
        text: 'Entre na sua conta do Jarvis e escolha o que o Gemini pode usar.',
      },
    ],
  };

function ConnectGuideCard() {
  const [client, setClient] = useState<Client>('claude');

  return (
    <Card>
      <CardHeader
        title="Como conectar"
        subtitle="O mesmo endereço serve para todos os apps compatíveis com MCP."
      />
      <div className="mcp-guide">
        <CodeBlock code={mcpServerUrl} label="URL do conector" />

        <Segmented<Client>
          label="Aplicativo"
          block
          value={client}
          onChange={setClient}
          options={CLIENTS}
        />

        {client === 'code' ? (
          <div className="mcp-guide__code">
            <p className="hint">
              Ferramentas de terminal e SDKs aceitam um cabeçalho: use uma{' '}
              <Link to="/configuracoes/api">chave de API</Link> no lugar do
              login. A chave libera todas as ferramentas.
            </p>
            <CodeBlock
              label="Claude Code"
              code={`claude mcp add --transport http jarvis \\\n  ${mcpServerUrl} \\\n  --header "Authorization: Bearer jrv_SUA_CHAVE_AQUI"`}
            />
          </div>
        ) : (
          <ol className="hc-steps mcp-guide__steps">
            {STEPS[client].map((step, index) => (
              <li key={step.title} className="hc-step">
                <span className="hc-step__number">{index + 1}</span>
                <div>
                  <span className="hc-step__title">{step.title}</span>
                  <p className="hc-step__text">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        )}

        <p className="hint">
          Os nomes dos menus mudam de uma versão para outra de cada app.
        </p>
      </div>
    </Card>
  );
}

export function ConnectedAppsPage() {
  const { items, setItems, loading, error } = useMyMcpConnections();
  const [editing, setEditing] = useState<McpConnection | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleCopyUrl() {
    await navigator.clipboard.writeText(mcpServerUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  async function handleRevoke(connection: McpConnection) {
    setActionError(null);
    try {
      await revokeMyMcpConnection(connection.id);
      setItems((current) =>
        current.filter((item) => item.id !== connection.id),
      );
    } catch (revokeError) {
      setActionError(
        revokeError instanceof Error
          ? revokeError.message
          : 'Não foi possível desconectar o aplicativo.',
      );
    }
  }

  function handleSaved(saved: McpConnection) {
    setItems((current) =>
      current.map((item) => (item.id === saved.id ? saved : item)),
    );
  }

  let body: React.ReactNode;

  if (loading) {
    body = <Spinner />;
  } else if (error) {
    body = <Alert variant="error">{error}</Alert>;
  } else if (items.length === 0) {
    body = (
      <EmptyState
        title="Nenhum aplicativo conectado"
        action={
          <Button onClick={() => void handleCopyUrl()}>
            <IconCopy />
            {copied ? 'URL copiada' : 'Copiar URL do conector'}
          </Button>
        }
      >
        Cole a URL no Claude, no ChatGPT ou no Gemini e autorize por aqui.
      </EmptyState>
    );
  } else {
    body = (
      <ul className="hc-list">
        {items.map((connection) => (
          <McpConnectionRow
            key={connection.id}
            connection={connection}
            onEdit={() => setEditing(connection)}
            onRevoke={() => handleRevoke(connection)}
          />
        ))}
      </ul>
    );
  }

  return (
    <div className="api-keys-page">
      <PageHeader
        title="Apps conectados"
        description="Use o Jarvis de dentro do Claude, do ChatGPT ou do Gemini: lembretes, finanças e bases de conhecimento no chat, com as mesmas ferramentas do WhatsApp."
      />

      <div className="api-keys-page__support">
        <Card className="api-keys-list-card">
          <CardHeader
            title="Aplicativos com acesso"
            subtitle="Cada app usa só o que você liberou. Desconectar corta o acesso na hora."
            aside={<Badge variant="neutral">{items.length}</Badge>}
          />
          {actionError ? (
            <div className="mcp-page__error">
              <Alert variant="error">{actionError}</Alert>
            </div>
          ) : null}
          {body}
        </Card>

        <ConnectGuideCard />
      </div>

      {editing ? (
        <McpPermissionsModal
          connection={editing}
          onSaved={handleSaved}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}
