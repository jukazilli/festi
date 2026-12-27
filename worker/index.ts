export interface AssetsBinding {
  fetch(input: Request | URL | string): Promise<Response>;
}

export interface FestiEnv {
  readonly ASSETS: AssetsBinding;
  readonly PRODUCT_ID?: string;
  readonly ENV_NAME?: string;
  readonly ACCOUNT_URL?: string;
  readonly HUB_URL?: string;
}

const PRIVATE_PATHS = ['/planejamento', '/lista-de-compras-e-orcamento', '/meus-planejamentos'];

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-Permitted-Cross-Domain-Policies': 'none',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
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

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...SECURITY_HEADERS,
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

export default {
  async fetch(request: Request, env: FestiEnv): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === '/api/v1/health' && (request.method === 'GET' || request.method === 'HEAD')) {
      return jsonResponse({
        ok: true,
        product: env.PRODUCT_ID ?? 'festi',
        slice: '1-public',
        env: env.ENV_NAME ?? 'local',
        persistence: 'local-opt-in',
        auth: 'planned-slice-2',
      });
    }

    if (pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'Rota de API não encontrada.' }, 404);
    }

    const assetResponse = await env.ASSETS.fetch(request);
    if (isPrivateRoute(pathname)) {
      return withHeaders(assetResponse, {
        ...SECURITY_HEADERS,
        'Cache-Control': 'private, no-store',
        'X-Robots-Tag': 'noindex, nofollow',
        'Referrer-Policy': 'no-referrer',
      });
    }

    return withHeaders(assetResponse, {
      ...SECURITY_HEADERS,
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    });
  },
};
