import type { FormEvent } from 'react';
import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert } from '../../components/ui/alert';
import { Button } from '../../components/ui/button';
import { Field, TextInput } from '../../components/ui/field';
import { Segmented } from '../../components/ui/segmented';
import { Spinner } from '../../components/ui/spinner';
import { authClient } from '../../lib/auth-client';
import {
  requestPasswordReset,
  signInWithEmail,
  signUpWithEmail,
} from './auth.service';
import { AuthLayout } from './components/auth-layout';

type Mode = 'signIn' | 'signUp' | 'forgot';

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

const HEADINGS: Record<Mode, { title: string; subtitle: string }> = {
  signIn: {
    title: 'Bem-vindo de volta',
    subtitle:
      'Lembretes, gastos, contas fixas, metas e investimentos, organizados pela sua conversa no WhatsApp.',
  },
  signUp: {
    title: 'Criar sua conta',
    subtitle: 'Leva menos de um minuto para começar.',
  },
  forgot: {
    title: 'Recuperar acesso',
    subtitle: 'Informe seu e-mail e enviaremos um link de redefinição.',
  },
};

/**
 * Where to go after logging in. Only paths inside this app are accepted, so
 * a crafted link cannot bounce the user to another site.
 */
function readNextPath(value: string | null): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//')) {
    return null;
  }

  return value.includes('\\') ? null : value;
}

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = readNextPath(searchParams.get('next'));
  const connectingApp = nextPath?.startsWith('/conectar') ?? false;
  const { data: session, isPending } = authClient.useSession();

  const [mode, setMode] = useState<Mode>('signIn');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (isPending) {
    return <Spinner page />;
  }

  if (session) {
    return <Navigate replace to={nextPath ?? '/dashboard'} />;
  }

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setNotice(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);

    try {
      if (mode === 'signIn') {
        await signInWithEmail(email, password);
        navigate(nextPath ?? '/dashboard', { replace: true });
      } else if (mode === 'signUp') {
        await signUpWithEmail(name.trim(), email, password);
        navigate(nextPath ?? '/dashboard', { replace: true });
      } else {
        await requestPasswordReset(email);
        setNotice(
          'Se o e-mail existir, você receberá um link para redefinir a senha.',
        );
      }
    } catch (submitError) {
      setError(errorMessage(submitError, 'Algo deu errado. Tente novamente.'));
    } finally {
      setSubmitting(false);
    }
  }

  const heading =
    connectingApp && mode !== 'forgot'
      ? {
          ...HEADINGS[mode],
          subtitle:
            'Entre na sua conta do Jarvis para conectar o aplicativo de IA que pediu acesso.',
        }
      : HEADINGS[mode];
  const submitLabel =
    mode === 'signIn' ? 'Entrar' : mode === 'signUp' ? 'Criar conta' : 'Enviar link';

  return (
    <AuthLayout>
      <section aria-labelledby="auth-title">
        <div className="auth__card-head">
          <h2 id="auth-title">{heading.title}</h2>
          <p>{heading.subtitle}</p>
        </div>

        {mode !== 'forgot' ? (
          <Segmented<Mode>
            className="auth__switch"
            label="Acesso"
            block
            value={mode}
            onChange={switchMode}
            options={[
              { value: 'signIn', label: 'Entrar' },
              { value: 'signUp', label: 'Criar conta' },
            ]}
          />
        ) : null}

        <form onSubmit={(event) => void handleSubmit(event)}>
          {mode === 'signUp' ? (
            <Field label="Nome">
              {(id) => (
                <TextInput
                  id={id}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Como o Jarvis deve te chamar"
                  autoComplete="name"
                  required
                />
              )}
            </Field>
          ) : null}

          <Field label="E-mail">
            {(id) => (
              <TextInput
                id={id}
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="voce@exemplo.com"
                autoComplete="email"
                required
              />
            )}
          </Field>

          {mode !== 'forgot' ? (
            <Field
              label="Senha"
              hint={mode === 'signUp' ? 'Mínimo de 8 caracteres.' : undefined}
            >
              {(id) => (
                <TextInput
                  id={id}
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••"
                  autoComplete={
                    mode === 'signUp' ? 'new-password' : 'current-password'
                  }
                  minLength={8}
                  required
                />
              )}
            </Field>
          ) : null}

          <div className="auth__actions">
            {error ? <Alert variant="error">{error}</Alert> : null}
            {notice ? <Alert variant="success">{notice}</Alert> : null}

            <Button type="submit" block disabled={submitting}>
              {submitting ? 'Aguarde…' : submitLabel}
            </Button>

            <div className="auth__link-row">
              {mode === 'forgot' ? (
                <a
                  href="/login"
                  onClick={(event) => {
                    event.preventDefault();
                    switchMode('signIn');
                  }}
                >
                  Voltar para o login
                </a>
              ) : (
                <a
                  href="/login"
                  onClick={(event) => {
                    event.preventDefault();
                    switchMode('forgot');
                  }}
                >
                  Esqueci minha senha
                </a>
              )}
            </div>
          </div>
        </form>
      </section>
    </AuthLayout>
  );
}
