import { assertSameOrigin, sha256Base64Url, verifySession, type AuthEnv } from './auth';

export const ALLOWED_FESTI_RATING_TOOLS = new Set([
  'calculadora',
  'planejador',
  'eventos',
  'casamento',
  'convites',
  'geral',
]);

export const MIN_PUBLIC_RATINGS = 10;
const MAX_RATING_BODY_BYTES = 8_192;

export interface ValidatedRatingInput {
  readonly toolId: string;
  readonly value: number;
  readonly resultEventId: string;
  readonly comment: string | null;
}

export interface PublicRatingSummary {
  readonly toolId: string;
  readonly count: number;
  readonly average: number | null;
  readonly minPublicCount: number;
}

export function isValidFestiRatingToolId(value: string): boolean {
  return ALLOWED_FESTI_RATING_TOOLS.has(value);
}

export function validateRatingPayload(
  body: Record<string, unknown> | null,
):
  | { readonly ok: true; readonly data: ValidatedRatingInput }
  | { readonly ok: false; readonly error: string } {
  if (!body) {
    return { ok: false, error: 'Dados da avaliação inválidos.' };
  }

  const toolId = typeof body.toolId === 'string' ? body.toolId.trim() : '';
  if (!isValidFestiRatingToolId(toolId)) {
    return { ok: false, error: 'Ferramenta inválida para avaliação.' };
  }

  const value = body.value;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 5) {
    return { ok: false, error: 'Escolha uma nota inteira de 1 a 5.' };
  }

  const resultEventId = typeof body.resultEventId === 'string' ? body.resultEventId.trim() : '';
  if (resultEventId.length < 8 || resultEventId.length > 128) {
    return { ok: false, error: 'Identificador do resultado inválido.' };
  }

  let comment: string | null = null;
  if (body.comment !== undefined && body.comment !== null) {
    if (typeof body.comment !== 'string') {
      return { ok: false, error: 'Comentário inválido.' };
    }
    const trimmed = body.comment.trim();
    if (trimmed.length > 500) {
      return { ok: false, error: 'O comentário deve ter no máximo 500 caracteres.' };
    }
    comment = trimmed === '' ? null : trimmed;
  }

  return {
    ok: true,
    data: {
      toolId,
      value,
      resultEventId,
      comment,
    },
  };
}

export function formatPublicRatingSummary(
  toolId: string,
  rawCount: number,
  rawAverage: number | null,
): PublicRatingSummary {
  const count = Number.isFinite(rawCount) && rawCount > 0 ? Math.trunc(rawCount) : 0;
  const average =
    count >= MIN_PUBLIC_RATINGS && rawAverage !== null && Number.isFinite(rawAverage)
      ? Math.round(rawAverage * 10) / 10
      : null;
  return {
    toolId,
    count,
    average,
    minPublicCount: MIN_PUBLIC_RATINGS,
  };
}

async function readRatingJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  const contentType = request.headers.get('Content-Type') ?? '';
  if (!contentType.includes('application/json')) return null;
  const contentLength = Number(request.headers.get('Content-Length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_RATING_BODY_BYTES) return null;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_RATING_BODY_BYTES) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

export async function handleGetRatings(
  url: URL,
  env: AuthEnv,
  jsonFn: (payload: unknown, status?: number) => Response,
): Promise<Response> {
  const toolId = (url.searchParams.get('tool') ?? '').trim();
  if (!isValidFestiRatingToolId(toolId)) {
    return jsonFn({ error: 'Ferramenta inválida.' }, 400);
  }
  if (!env.ACCOUNT_SERVICE) {
    return jsonFn({ error: 'Serviço de avaliações indisponível neste ambiente.' }, 503);
  }
  const productId = env.PRODUCT_ID ?? 'festi';
  try {
    const upstream = await env.ACCOUNT_SERVICE.fetch(
      `https://account.internal/api/v1/internal/ratings/summary?productId=${encodeURIComponent(
        productId,
      )}&toolId=${encodeURIComponent(toolId)}`,
      { method: 'GET' },
    );
    if (!upstream.ok) {
      return jsonFn({ error: 'Não foi possível carregar as avaliações agora.' }, 503);
    }
    const data = (await upstream.json()) as {
      count?: number;
      average?: number | null;
    };
    return jsonFn(formatPublicRatingSummary(toolId, data.count ?? 0, data.average ?? null));
  } catch {
    return jsonFn({ error: 'Não foi possível carregar as avaliações agora.' }, 503);
  }
}

export async function handlePostRating(
  request: Request,
  url: URL,
  env: AuthEnv,
  jsonFn: (payload: unknown, status?: number) => Response,
): Promise<Response> {
  const csrfErr = assertSameOrigin(request, url, jsonFn);
  if (csrfErr) return csrfErr;

  if (!env.ACCOUNT_SERVICE) {
    return jsonFn({ error: 'Serviço de avaliações indisponível neste ambiente.' }, 503);
  }

  const body = await readRatingJsonBody(request);
  const validated = validateRatingPayload(body);
  if (!validated.ok) {
    return jsonFn({ error: validated.error }, 400);
  }

  const productId = env.PRODUCT_ID ?? 'festi';
  const sessionUser = await verifySession(request, env);
  const remoteIp = request.headers.get('CF-Connecting-IP')?.trim() || 'anon';
  const userAgent = (request.headers.get('User-Agent') ?? '').slice(0, 120);
  const actorRaw = sessionUser
    ? `user:${sessionUser.id}:${productId}`
    : `anon:${remoteIp}|${userAgent}|${productId}`;
  const actorHash = await sha256Base64Url(actorRaw);
  const actorKey = `${sessionUser ? 'u:' : 'a:'}${actorHash}`;

  try {
    const upstream = await env.ACCOUNT_SERVICE.fetch(
      'https://account.internal/api/v1/internal/ratings/submit',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId,
          toolId: validated.data.toolId,
          actorKey,
          value: validated.data.value,
          resultEventId: validated.data.resultEventId,
          comment: validated.data.comment,
        }),
      },
    );
    if (!upstream.ok) {
      const errData = (await upstream.json().catch(() => null)) as { error?: string } | null;
      return jsonFn(
        { error: errData?.error || 'Não foi possível enviar sua avaliação agora.' },
        upstream.status >= 500 ? 503 : upstream.status,
      );
    }
    const data = (await upstream.json()) as {
      ok?: boolean;
      summary?: { count?: number; average?: number | null };
    };
    return jsonFn({
      ok: true,
      summary: formatPublicRatingSummary(
        validated.data.toolId,
        data.summary?.count ?? 0,
        data.summary?.average ?? null,
      ),
    });
  } catch {
    return jsonFn({ error: 'Não foi possível enviar sua avaliação agora.' }, 503);
  }
}
