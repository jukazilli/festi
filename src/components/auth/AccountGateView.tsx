import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { fetchAuthMe } from '../../infrastructure/apiClient';

interface AccountGateViewProps {
  readonly returnTo?: string;
  readonly standalone?: boolean;
}

const AUTH_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  state_mismatch: 'Por segurança, a solicitação de login expirou ou foi alterada. Tente novamente.',
  exchange_failed:
    'Não foi possível concluir a autenticação com a conta Satortenet. Tente novamente.',
  invalid_session: 'Sessão inválida retornada pelo serviço central. Tente novamente.',
  unavailable: 'O login central (account.satortenet.com) não está vinculado neste ambiente local.',
  error: 'Não foi possível autenticar agora. Tente novamente.',
};

export function AccountGateView({
  returnTo = '/eventos',
  standalone = true,
}: AccountGateViewProps) {
  const [statusMessage, setStatusMessage] = useState('');
  const [ssoAvailable, setSsoAvailable] = useState<boolean | null>(null);
  const [effectiveReturnTo, setEffectiveReturnTo] = useState(returnTo);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const errKey = params.get('auth');
    if (errKey && AUTH_ERROR_MESSAGES[errKey]) {
      setStatusMessage(AUTH_ERROR_MESSAGES[errKey] ?? '');
    }
    const qsReturn = params.get('returnTo');
    if (qsReturn && qsReturn.startsWith('/') && !qsReturn.startsWith('//')) {
      setEffectiveReturnTo(qsReturn);
    }

    if (!standalone) return;
    let active = true;
    fetchAuthMe().then((res) => {
      if (!active) return;
      if (!res.ok) {
        setSsoAvailable(false);
        return;
      }
      if (res.value.authenticated) {
        window.location.href =
          qsReturn && qsReturn.startsWith('/') && !qsReturn.startsWith('//') ? qsReturn : returnTo;
        return;
      }
      setSsoAvailable(res.value.ssoConfigured);
    });
    return () => {
      active = false;
    };
  }, [returnTo, standalone]);

  const loginHref = `/api/v1/auth/sso/login?returnTo=${encodeURIComponent(effectiveReturnTo)}`;

  return (
    <section className="app-shell app-shell--narrow" aria-label="Entrar com conta Satortenet">
      <div className="r8-account-card">
        <div className="brand" style={{ justifyContent: 'center' }}>
          <span className="brand-mark" aria-hidden="true">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9" />
            </svg>
          </span>
          <span>festi.</span>
        </div>

        <h1 style={{ fontSize: 'clamp(26px, 4vw, 34px)' }}>
          {effectiveReturnTo.includes('participated')
            ? 'Guarde seus convites na conta.'
            : 'Sua próxima festa começa aqui.'}
        </h1>
        <p>
          {effectiveReturnTo.includes('participated')
            ? 'Entre ou crie sua conta gratuita para acessar seus convites e baixar seu QR Code a qualquer momento.'
            : 'Crie uma conta em 2 minutos e use nossa ferramenta gratuitamente.'}
        </p>

        {statusMessage && (
          <div className="alert alert--warn" role="alert" style={{ textAlign: 'left' }}>
            {statusMessage}
          </div>
        )}

        <ul className="r8-account-list">
          <li>
            <span className="r8-account-check" aria-hidden="true">
              <Check size={16} />
            </span>
            <span>Salve e organize vários eventos na mesma conta</span>
          </li>
          <li>
            <span className="r8-account-check" aria-hidden="true">
              <Check size={16} />
            </span>
            <span>Retome compras, cotações e revisões em qualquer dispositivo</span>
          </li>
          <li>
            <span className="r8-account-check" aria-hidden="true">
              <Check size={16} />
            </span>
            <span>Conta única Satortenet gratuita, sem senha duplicada</span>
          </li>
        </ul>

        {ssoAvailable === false ? (
          <div className="alert alert--lav" role="status" style={{ textAlign: 'left' }}>
            <strong>Autenticação central não vinculada neste ambiente</strong>
            <p className="small">
              O login real ocorre via <code>account.satortenet.com</code> (Service Binding{' '}
              <code>ACCOUNT_SERVICE</code>). Você pode usar normalmente a calculadora e salvar
              rascunhos neste dispositivo.
            </p>
          </div>
        ) : (
          <a className="btn" href={loginHref} style={{ width: '100%' }}>
            Entrar com conta Satortenet
          </a>
        )}

        <div className="actions-row" style={{ justifyContent: 'center' }}>
          <a className="link-btn" href="/calculadora-de-festa">
            Continuar sem conta
          </a>
        </div>
      </div>
    </section>
  );
}
