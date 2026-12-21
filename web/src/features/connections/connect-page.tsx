import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { Alert } from '../../components/ui/alert';
import { Button } from '../../components/ui/button';
import { IconCheck, IconClose } from '../../components/ui/icons';
import { Spinner } from '../../components/ui/spinner';
import { useMcpConsentRequest } from '../../hooks/use-mcp-consent-request';
import { authClient } from '../../lib/auth-client';
import {
  decideMcpConsent,
  mcpAuthorizeUrl,
} from '../../services/mcp-connections.service';
import type { McpConsentRequest, McpPermission } from '../../types/api';
import { AuthLayout } from '../auth/components/auth-layout';
import { McpPermissionList } from './components/mcp-permission-list';

const FOOT =
  'Você pode mudar as permissões ou desconectar quando quiser em Configurações › Apps conectados.';

type Stage = 'authorize' | 'consent' | 'invalid';

/**
 * The API sends the browser here twice during an MCP connection:
 * 1. without a session, with the OAuth query (`client_id`, `redirect_uri`…):
 *    log in, then go back to the API authorize endpoint;
 * 2. with a `consent_code`: the user picks what the app may use and decides.
 */
function readStage(params: URLSearchParams): Stage {
  if (params.get('consent_code')) {
    return 'consent';
  }

  if (params.get('client_id') && params.get('redirect_uri')) {
    return 'authorize';
  }

  return 'invalid';
}

export function ConnectPage() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { data: session, isPending } = authClient.useSession();
  const stage = readStage(searchParams);

  if (isPending) {
    return <Spinner page />;
  }

  if (stage === 'invalid') {
    return (
      <AuthLayout foot={FOOT}>
        <ConnectMessage
          title="Link de conexão incompleto"
          text="Abra o Claude, o ChatGPT ou o Gemini e comece a conexão por lá: o próprio app traz você até aqui."
        />
      </AuthLayout>
    );
  }

  if (!session) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate replace to={`/login?next=${encodeURIComponent(next)}`} />;
  }

  if (stage === 'authorize') {
    return <ContinueToAuthorize search={searchParams.toString()} />;
  }

  return (
    <ConsentScreen
      consentCode={searchParams.get('consent_code') ?? ''}
      email={session.user.email}
    />
  );
}

function ContinueToAuthorize({ search }: { search: string }) {
  useEffect(() => {
    window.location.replace(mcpAuthorizeUrl(search));
  }, [search]);

  return (
    <AuthLayout foot={FOOT}>
      <ConnectStatus text="Abrindo a autorização…" />
    </AuthLayout>
  );
}

interface ConsentScreenProps {
  consentCode: string;
  email: string;
}

function ConsentScreen({ consentCode, email }: ConsentScreenProps) {
  const { request, loading, error } = useMcpConsentRequest(consentCode);

  let body: React.ReactNode;

  if (loading) {
    body = <ConnectStatus text="Carregando o pedido de acesso…" />;
  } else if (error || !request) {
    body = (
      <ConnectMessage
        title="Este pedido não vale mais"
        text={error ?? 'Volte ao aplicativo e conecte de novo.'}
        error
      />
    );
  } else {
    body = (
      <ConsentForm consentCode={consentCode} email={email} request={request} />
    );
  }

  return (
    <AuthLayout foot={FOOT} wide>
      {body}
    </AuthLayout>
  );
}

interface ConsentFormProps {
  consentCode: string;
  email: string;
  request: McpConsentRequest;
}

function ConsentForm({ consentCode, email, request }: ConsentFormProps) {
  const [permissions, setPermissions] = useState<McpPermission[]>(
    request.permissions,
  );
  const [deciding, setDeciding] = useState<'accept' | 'deny' | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [decideError, setDecideError] = useState<string | null>(null);
  const busy = deciding !== null;

  async function decide(accept: boolean) {
    setDeciding(accept ? 'accept' : 'deny');
    setDecideError(null);

    try {
      const { redirectUri } = await decideMcpConsent({
        consentCode,
        accept,
        permissions: accept ? permissions : undefined,
      });
      setLeaving(true);
      window.location.assign(redirectUri);
    } catch (submitError) {
      setDecideError(
        submitError instanceof Error
          ? submitError.message
          : 'Não foi possível registrar a sua decisão.',
      );
      setDeciding(null);
    }
  }

  if (leaving) {
    return (
      <ConnectStatus text={`Voltando para ${request.redirectHost || 'o aplicativo'}…`} />
    );
  }

  const verb = request.reconnecting ? 'Reconectar' : 'Autorizar';

  return (
    <section aria-labelledby="consent-title" className="consent">
      <div className="auth__card-head">
        <h2 id="consent-title">
          {verb} {request.clientName}
        </h2>
        <p>
          Este aplicativo quer usar o seu Jarvis. Escolha o que ele pode fazer
          por você.
        </p>
      </div>

      <dl className="consent__facts">
        <div>
          <dt>Volta para</dt>
          <dd>
            <span className="key-chip">{request.redirectHost || '—'}</span>
          </dd>
        </div>
        <div>
          <dt>Sua conta</dt>
          <dd>{email}</dd>
        </div>
      </dl>

      <McpPermissionList
        value={permissions}
        onChange={setPermissions}
        disabled={busy}
      />

      {permissions.length === 0 ? (
        <p className="hint consent__empty">
          Sem nenhuma permissão, o app só vê seu nome, fuso horário e a hora
          atual.
        </p>
      ) : null}

      <div className="auth__actions">
        {decideError ? <Alert variant="error">{decideError}</Alert> : null}
        <div className="consent__buttons">
          <Button
            block
            variant="ghost"
            onClick={() => void decide(false)}
            disabled={busy}
          >
            <IconClose />
            {deciding === 'deny' ? 'Cancelando…' : 'Cancelar'}
          </Button>
          <Button block onClick={() => void decide(true)} disabled={busy}>
            <IconCheck />
            {deciding === 'accept' ? 'Autorizando…' : verb}
          </Button>
        </div>
      </div>

      <p className="consent__note">
        Só autorize se foi você quem começou esta conexão agora. O nome do app é
        informado por ele mesmo; o endereço de volta é o que mostra para onde o
        acesso vai.
      </p>
    </section>
  );
}

function ConnectStatus({ text }: { text: string }) {
  return (
    <div className="connect-status" role="status">
      <Spinner />
      <span>{text}</span>
    </div>
  );
}

interface ConnectMessageProps {
  title: string;
  text: string;
  error?: boolean;
}

function ConnectMessage({ title, text, error = false }: ConnectMessageProps) {
  return (
    <section aria-labelledby="connect-message-title">
      <div className="auth__card-head">
        <h2 id="connect-message-title">{title}</h2>
        {error ? null : <p>{text}</p>}
      </div>
      <div className="auth__actions">
        {error ? <Alert variant="error">{text}</Alert> : null}
        <Link to="/dashboard" className="btn btn--ghost btn--block">
          Ir para o painel
        </Link>
      </div>
    </section>
  );
}
