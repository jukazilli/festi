import { handleHostAdmissionRequest, handlePublicReceptionRequest } from './admission';
import {
  handleAuthLogout,
  handleAuthMe,
  handleSsoCallback,
  handleSsoLogin,
  type AuthEnv,
} from './auth';
import { handleBlogRequest, type EditorialBlogEnv } from './blog';
import { checkDbHealth, type DbEnv } from './db';
import { handleEventsRequest } from './events';
import { handleHostGiftsRequest, handlePublicGiftsRequest } from './gifts';
import {
  handleHostInviteAndGuestRequest,
  handleParticipationsRequest,
  handlePublicInviteRequest,
} from './invites';
import { handleHostTasksRequest } from './tasks';
import { handleGetRatings, handlePostRating } from './ratings';

export interface AssetsBinding {
  fetch(input: Request | URL | string): Promise<Response>;
}

export interface FestiEnv extends AuthEnv, DbEnv, EditorialBlogEnv {
  readonly ASSETS: AssetsBinding;
  readonly PRODUCT_ID?: string;
  readonly ENV_NAME?: string;
  readonly HUB_URL?: string;
}

const PRIVATE_PATHS = [
  '/planejamento',
  '/lista-de-compras-e-orcamento',
  '/meus-planejamentos',
  '/eventos',
  '/entrar',
  '/convite',
  '/recepcao',
  '/presentes',
];

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-Permitted-Cross-Domain-Policies': 'none',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
};

const PRIVATE_NOINDEX_HEADERS: Readonly<Record<string, string>> = {
  ...SECURITY_HEADERS,
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
};

function isPrivateRoute(pathname: string): boolean {
  if (pathname.startsWith('/api/')) return true;
  return PRIVATE_PATHS.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function withHeaders(response: Response, headers: Readonly<Record<string, string>>): Response {
  const nextHeaders = new Headers(response.headers);
  for (const [k, v] of Object.entries(headers)) {
    nextHeaders.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: nextHeaders,
  });
}

function jsonResponse(
  payload: unknown,
  status = 200,
  extraHeaders: Readonly<Record<string, string>> = {},
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...PRIVATE_NOINDEX_HEADERS,
      ...extraHeaders,
    },
  });
}

export default {
  async fetch(request: Request, env: FestiEnv): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const { method } = request;

    if (pathname === '/api/v1/health' && (method === 'GET' || method === 'HEAD')) {
      const health = await checkDbHealth(env);
      return jsonResponse({
        ok: true,
        product: env.PRODUCT_ID ?? 'festi',
        version: '1.0.0',
        env: env.ENV_NAME ?? 'local',
        db: health.db,
        festiAppRole: health.festiAppRole,
        ssoBound: Boolean(env.ACCOUNT_SERVICE),
        persistence: health.db === 'connected' ? 'neon-rls' : 'unavailable',
      });
    }

    if (pathname === '/api/v1/ratings' && method === 'GET') {
      return handleGetRatings(url, env, jsonResponse);
    }
    if (pathname === '/api/v1/ratings' && method === 'POST') {
      return handlePostRating(request, url, env, jsonResponse);
    }

    if (pathname === '/api/v1/auth/sso/login' && method === 'GET') {
      return handleSsoLogin(url, env, PRIVATE_NOINDEX_HEADERS);
    }
    if (pathname === '/api/v1/auth/sso/callback' && method === 'GET') {
      return handleSsoCallback(request, url, env, PRIVATE_NOINDEX_HEADERS);
    }
    if (pathname === '/api/v1/auth/me' && method === 'GET') {
      return handleAuthMe(request, env, jsonResponse);
    }
    if (pathname === '/api/v1/auth/logout' && method === 'POST') {
      return handleAuthLogout(request, url, env, jsonResponse);
    }

    if (pathname.startsWith('/api/v1/participations')) {
      const partResponse = await handleParticipationsRequest(request, url, env, jsonResponse);
      if (partResponse) return partResponse;
    }

    if (pathname.startsWith('/api/v1/reception/')) {
      const receptionResponse = await handlePublicReceptionRequest(request, url, env, jsonResponse);
      if (receptionResponse) return receptionResponse;
    }

    if (pathname.startsWith('/api/v1/public/gifts/')) {
      const pubGiftsResponse = await handlePublicGiftsRequest(request, url, env, jsonResponse);
      if (pubGiftsResponse) return pubGiftsResponse;
    }

    if (pathname.startsWith('/api/v1/public/invites/')) {
      const publicResponse = await handlePublicInviteRequest(request, url, env, jsonResponse);
      if (publicResponse) return publicResponse;
    }

    if (pathname.startsWith('/api/v1/events/')) {
      const admissionResponse = await handleHostAdmissionRequest(request, url, env, jsonResponse);
      if (admissionResponse) return admissionResponse;

      const giftsResponse = await handleHostGiftsRequest(request, url, env, jsonResponse);
      if (giftsResponse) return giftsResponse;

      const tasksResponse = await handleHostTasksRequest(request, url, env, jsonResponse);
      if (tasksResponse) return tasksResponse;

      const inviteGuestResponse = await handleHostInviteAndGuestRequest(
        request,
        url,
        env,
        jsonResponse,
      );
      if (inviteGuestResponse) return inviteGuestResponse;
    }

    if (pathname.startsWith('/api/v1/events')) {
      const eventsResponse = await handleEventsRequest(request, url, env, jsonResponse);
      if (eventsResponse) return eventsResponse;
    }

    if (pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'Rota de API não encontrada.' }, 404);
    }

    if (pathname === '/meus-planejamentos' || pathname === '/meus-planejamentos/') {
      return new Response(null, {
        status: 302,
        headers: {
          ...PRIVATE_NOINDEX_HEADERS,
          Location: '/eventos',
        },
      });
    }

    if (pathname.startsWith('/blog') || pathname.startsWith('/media/')) {
      const blogResponse = await handleBlogRequest(request, env, url);
      if (blogResponse) return blogResponse;
      if (pathname === '/blog/rss.xml') {
        return new Response(null, { status: 302, headers: { Location: '/blog/feed.xml' } });
      }
    }

    const assetResponse = await env.ASSETS.fetch(request);
    if (isPrivateRoute(pathname)) {
      const headers: Record<string, string> = { ...PRIVATE_NOINDEX_HEADERS };
      // Permite leitura de QR pela câmera exclusivamente na tela de recepção
      if (pathname === '/recepcao' || pathname.startsWith('/recepcao/')) {
        headers['Permissions-Policy'] = 'camera=(self), microphone=(), geolocation=()';
      }
      return withHeaders(assetResponse, headers);
    }

    const publicHeaders: Record<string, string> = {
      ...SECURITY_HEADERS,
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    };
    if ((env.ENV_NAME ?? 'local') !== 'production') {
      publicHeaders['X-Robots-Tag'] = 'noindex, nofollow';
    }
    return withHeaders(assetResponse, publicHeaders);
  },
};
