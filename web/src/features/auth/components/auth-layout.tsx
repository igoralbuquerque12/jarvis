import type { ReactNode } from 'react';
import { JarvisPersona } from '../../../components/ui/jarvis-persona';
import { ThemeToggle } from '../../../components/ui/theme-toggle';

interface AuthLayoutProps {
  children: ReactNode;
  /** Line under the form; defaults to the WhatsApp onboarding note. */
  foot?: ReactNode;
  /** A slightly wider column, for screens with more than a form. */
  wide?: boolean;
}

/** Single centred column on the bare ground: Jarvis, the page's form, a footnote. */
export function AuthLayout({ children, foot, wide = false }: AuthLayoutProps) {
  return (
    <div className="auth">
      <header className="auth__top">
        <ThemeToggle />
      </header>

      <main className="auth__main">
        <div
          className={
            wide ? 'auth__form-col auth__form-col--wide' : 'auth__form-col'
          }
        >
          <div className="auth__mark">
            <JarvisPersona mood="greet" />
            <span className="lockup__name">Jarvis</span>
          </div>
          {children}
          <p className="auth__form-foot">
            {foot ??
              'Ao entrar, você conecta o Jarvis ao seu WhatsApp em menos de um minuto.'}
          </p>
        </div>
      </main>

      <p className="auth__footnote">
        © {new Date().getFullYear()} Jarvis · assistente pessoal por WhatsApp
      </p>
    </div>
  );
}
