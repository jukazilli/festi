import { useEffect, useState } from 'react';
import { LogIn, LogOut, User } from 'lucide-react';
import { fetchAuthMe, logoutAccount } from '../../infrastructure/apiClient';
import type { AuthUser } from '../../domain/events/types';

const ACCOUNT_URL = 'https://account.satortenet.com';

const PRIVATE_REDIRECT_ON_LOGOUT = [
  '/eventos',
  '/planejamento',
  '/lista-de-compras-e-orcamento',
  '/casamento',
];

export interface HeaderAuthSlotProps {
  readonly activeNav?: string | undefined;
  readonly variant?: 'desktop' | 'mobile';
}

/**
 * Slot de conta centralizado alinhado ao padrão Satortenet (Tic / Account).
 * Renderização inicial estática evita CLS durante a hidratação.
 */
export function HeaderAuthSlot({ activeNav, variant = 'desktop' }: HeaderAuthSlotProps) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchAuthMe().then((res) => {
      if (active && res.ok && res.value.authenticated && res.value.user) {
        setUser(res.value.user);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleLogout(): Promise<void> {
    setLoggingOut(true);
    const res = await logoutAccount();
    setLoggingOut(false);
    if (res.ok) {
      setUser(null);
      if (typeof window !== 'undefined') {
        const path = window.location.pathname;
        if (
          PRIVATE_REDIRECT_ON_LOGOUT.some(
            (prefix) => path === prefix || path.startsWith(`${prefix}/`),
          )
        ) {
          window.location.href = '/';
        }
      }
    }
  }

  const isMobile = variant === 'mobile';

  if (user) {
    return (
      <div
        className={isMobile ? 'header-auth header-auth--mobile' : 'header-auth'}
        aria-label="Conta Satortenet"
      >
        <a
          className={isMobile ? 'header-auth__mobile-link' : 'nav-link header-auth__link'}
          href={`${ACCOUNT_URL}/`}
        >
          <User size={15} aria-hidden="true" />
          <span>Minha conta</span>
        </a>
        <button
          type="button"
          className={
            isMobile
              ? 'header-auth__mobile-link header-auth__logout-mobile'
              : 'nav-link header-auth__logout'
          }
          disabled={loggingOut}
          onClick={() => void handleLogout()}
        >
          <LogOut size={15} aria-hidden="true" />
          <span>{loggingOut ? 'Saindo...' : 'Sair'}</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={isMobile ? 'header-auth header-auth--mobile' : 'header-auth'}
      aria-label="Conta Satortenet"
    >
      <a
        className={isMobile ? 'header-auth__mobile-link' : 'nav-link header-auth__link'}
        href="/entrar"
        aria-current={activeNav === 'login' ? 'page' : undefined}
      >
        <LogIn size={15} aria-hidden="true" />
        <span>Entrar</span>
      </a>
    </div>
  );
}
