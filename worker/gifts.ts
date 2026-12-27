import type { AuthUser } from '../src/domain/events/types';
import type {
  FestiGiftItem,
  FestiGiftList,
  FestiGiftReservation,
  PublicGiftListView,
} from '../src/domain/gifts/types';
import {
  validateGiftItemInput,
  validateGiftListInput,
  validateGiftReserveInput,
} from '../src/domain/gifts/validation';
import {
  assertSameOrigin,
  generateOpaqueToken,
  sha256Base64Url,
  verifySession,
  type AuthEnv,
} from './auth';
import {
  hasDatabase,
  isUuid,
  withAnonymousTransaction,
  withUserTransaction,
  type DbEnv,
} from './db';

export type GiftsEnv = AuthEnv & DbEnv;

type JsonFn = (
  payload: unknown,
  status?: number,
  extraHeaders?: Readonly<Record<string, string>>,
) => Response;

const MAX_JSON_BYTES = 32_768;
const TOKEN_FORMAT = /^[A-Za-z0-9_-]{24,128}$/;

function toIsoTs(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

async function readJsonBody(
  request: Request,
  jsonFn: JsonFn,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; response: Response }> {
  const ct = request.headers.get('Content-Type') ?? '';
  if (!ct.toLowerCase().includes('application/json')) {
    return {
      ok: false,
      response: jsonFn({ error: 'Content-Type deve ser application/json.' }, 415),
    };
  }
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_JSON_BYTES) {
    return { ok: false, response: jsonFn({ error: 'Payload excede o limite permitido.' }, 413) };
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, response: jsonFn({ error: 'JSON inválido.' }, 400) };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, response: jsonFn({ error: 'JSON inválido.' }, 400) };
  }
}

async function requireUser(
  request: Request,
  env: GiftsEnv,
  jsonFn: JsonFn,
): Promise<{ user: AuthUser } | { response: Response }> {
  if (!env.ACCOUNT_SERVICE || !hasDatabase(env)) {
    return { response: jsonFn({ error: 'Serviço de presentes indisponível.' }, 503) };
  }
  const user = await verifySession(request, env);
  if (!user) return { response: jsonFn({ error: 'Autenticação necessária.' }, 401) };
  return { user };
}

function getClientIp(request: Request): string {
  return (
    request.headers.get('CF-Connecting-IP')?.trim() ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

export async function handleHostGiftsRequest(
  request: Request,
  url: URL,
  env: GiftsEnv,
  jsonFn: JsonFn,
): Promise<Response | null> {
  const { pathname } = url;
  const { method } = request;

  const listMatch = pathname.match(/^\/api\/v1\/events\/([^/]+)\/gifts$/);
  const rotateMatch = pathname.match(/^\/api\/v1\/events\/([^/]+)\/gifts\/rotate-token$/);
  const itemsMatch = pathname.match(/^\/api\/v1\/events\/([^/]+)\/gifts\/items$/);
  const itemDelMatch = pathname.match(/^\/api\/v1\/events\/([^/]+)\/gifts\/items\/([^/]+)$/);
  const releaseMatch = pathname.match(
    /^\/api\/v1\/events\/([^/]+)\/gifts\/reservations\/([^/]+)\/release$/,
  );

  if (!listMatch && !rotateMatch && !itemsMatch && !itemDelMatch && !releaseMatch) return null;

  const eventId =
    listMatch?.[1] ?? rotateMatch?.[1] ?? itemsMatch?.[1] ?? itemDelMatch?.[1] ?? releaseMatch?.[1];
  if (!eventId || !isUuid(eventId)) return jsonFn({ error: 'Evento inválido.' }, 400);

  const auth = await requireUser(request, env, jsonFn);
  if ('response' in auth) return auth.response;
  const { user } = auth;

  if (method !== 'GET') {
    const csrfError = assertSameOrigin(request, url, jsonFn);
    if (csrfError) return csrfError;
  }

  try {
    // GET /api/v1/events/:id/gifts
    if (listMatch && method === 'GET') {
      const data = await withUserTransaction(env, user.id, async (client) => {
        const evtRes = await client.query<{ id: string; title: string }>(
          'SELECT id, title FROM festi_events WHERE id = $1 LIMIT 1',
          [eventId],
        );
        const evt = evtRes.rows[0];
        if (!evt) return null;

        const listRes = await client.query<{
          event_id: string;
          public_token: string;
          title: string;
          description: string;
          is_active: boolean;
          created_at: string | Date;
          updated_at: string | Date;
        }>(
          `SELECT event_id, public_token, title, description, is_active, created_at, updated_at
           FROM festi_gift_lists WHERE event_id = $1 LIMIT 1`,
          [eventId],
        );
        const lRow = listRes.rows[0];
        const giftList: FestiGiftList | null = lRow
          ? {
              eventId: lRow.event_id,
              publicToken: lRow.public_token,
              title: lRow.title,
              description: lRow.description,
              isActive: Boolean(lRow.is_active),
              createdAt: toIsoTs(lRow.created_at),
              updatedAt: toIsoTs(lRow.updated_at),
            }
          : null;

        const itemsRes = await client.query<{
          id: string;
          event_id: string;
          name: string;
          product_url: string;
          notes: string;
          desired_qty: number;
          reserved_qty: number;
        }>(
          `SELECT id, event_id, name, product_url, notes, desired_qty, reserved_qty
           FROM festi_gift_items WHERE event_id = $1 ORDER BY created_at DESC, id DESC`,
          [eventId],
        );
        const items: FestiGiftItem[] = itemsRes.rows.map((r) => ({
          id: r.id,
          eventId: r.event_id,
          name: r.name,
          productUrl: r.product_url,
          notes: r.notes,
          desiredQty: Number(r.desired_qty),
          reservedQty: Number(r.reserved_qty),
          availableQty: Math.max(0, Number(r.desired_qty) - Number(r.reserved_qty)),
        }));

        const resRes = await client.query<{
          id: string;
          gift_item_id: string;
          item_name: string;
          reserver_name: string;
          qty: number;
          status: 'active' | 'cancelled';
          created_at: string | Date;
        }>(
          `SELECT r.id, r.gift_item_id, gi.name AS item_name, r.reserver_name, r.qty, r.status, r.created_at
           FROM festi_gift_reservations r
           INNER JOIN festi_gift_items gi ON gi.id = r.gift_item_id
           WHERE r.event_id = $1 AND r.status = 'active'
           ORDER BY r.created_at DESC`,
          [eventId],
        );
        const reservations: FestiGiftReservation[] = resRes.rows.map((r) => ({
          id: r.id,
          giftItemId: r.gift_item_id,
          itemName: r.item_name,
          reserverName: r.reserver_name,
          qty: Number(r.qty),
          status: r.status,
          createdAt: toIsoTs(r.created_at),
        }));

        return {
          giftList,
          sharePath: giftList ? `/presentes?t=${encodeURIComponent(giftList.publicToken)}` : null,
          eventTitle: evt.title,
          items,
          reservations,
        };
      });
      if (!data) return jsonFn({ error: 'Evento não encontrado.' }, 404);
      return jsonFn(data);
    }

    // PUT /api/v1/events/:id/gifts
    if (listMatch && method === 'PUT') {
      const body = await readJsonBody(request, jsonFn);
      if (!body.ok) return body.response;
      const val = validateGiftListInput(body.data);
      if (!val.ok) return jsonFn({ error: val.message }, 422);

      const saved = await withUserTransaction(env, user.id, async (client) => {
        const evtRes = await client.query<{ id: string }>(
          'SELECT id FROM festi_events WHERE id = $1 LIMIT 1',
          [eventId],
        );
        if (!evtRes.rows[0]) return null;

        const existing = await client.query<{ event_id: string }>(
          'SELECT event_id FROM festi_gift_lists WHERE event_id = $1 LIMIT 1',
          [eventId],
        );

        let row;
        if (!existing.rows[0]) {
          const publicToken = generateOpaqueToken(24);
          const tokenDigest = await sha256Base64Url(publicToken);
          row = (
            await client.query<{
              event_id: string;
              public_token: string;
              title: string;
              description: string;
              is_active: boolean;
              created_at: string | Date;
              updated_at: string | Date;
            }>(
              `INSERT INTO festi_gift_lists (event_id, owner_user_id, public_token, token_digest, title, description, is_active)
               VALUES ($1, $2, $3, $4, $5, $6, $7)
               RETURNING event_id, public_token, title, description, is_active, created_at, updated_at`,
              [
                eventId,
                user.id,
                publicToken,
                tokenDigest,
                val.value.title,
                val.value.description,
                val.value.isActive,
              ],
            )
          ).rows[0];
        } else {
          row = (
            await client.query<{
              event_id: string;
              public_token: string;
              title: string;
              description: string;
              is_active: boolean;
              created_at: string | Date;
              updated_at: string | Date;
            }>(
              `UPDATE festi_gift_lists
               SET title = $2, description = $3, is_active = $4
               WHERE event_id = $1
               RETURNING event_id, public_token, title, description, is_active, created_at, updated_at`,
              [eventId, val.value.title, val.value.description, val.value.isActive],
            )
          ).rows[0];
        }
        if (!row) return null;

        await client.query(
          `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
           VALUES ($1, $2, 'gift_list_saved', jsonb_build_object('isActive', $3::boolean))`,
          [user.id, eventId, val.value.isActive],
        );

        return {
          giftList: {
            eventId: row.event_id,
            publicToken: row.public_token,
            title: row.title,
            description: row.description,
            isActive: Boolean(row.is_active),
            createdAt: toIsoTs(row.created_at),
            updatedAt: toIsoTs(row.updated_at),
          },
          sharePath: `/presentes?t=${encodeURIComponent(row.public_token)}`,
        };
      });
      if (!saved) return jsonFn({ error: 'Evento não encontrado.' }, 404);
      return jsonFn(saved);
    }

    // POST /api/v1/events/:id/gifts/rotate-token
    if (rotateMatch && method === 'POST') {
      const publicToken = generateOpaqueToken(24);
      const tokenDigest = await sha256Base64Url(publicToken);
      const res = await withUserTransaction(env, user.id, async (client) => {
        const upd = await client.query<{ event_id: string; public_token: string }>(
          `UPDATE festi_gift_lists SET public_token = $2, token_digest = $3
           WHERE event_id = $1 RETURNING event_id, public_token`,
          [eventId, publicToken, tokenDigest],
        );
        if (!upd.rows[0]) return null;
        return { sharePath: `/presentes?t=${encodeURIComponent(publicToken)}`, publicToken };
      });
      if (!res) return jsonFn({ error: 'Lista não encontrada.' }, 404);
      return jsonFn(res);
    }

    // POST /api/v1/events/:id/gifts/items
    if (itemsMatch && method === 'POST') {
      const body = await readJsonBody(request, jsonFn);
      if (!body.ok) return body.response;
      const val = validateGiftItemInput(body.data);
      if (!val.ok) return jsonFn({ error: val.message }, 422);

      const created = await withUserTransaction(env, user.id, async (client) => {
        const lRes = await client.query<{ event_id: string }>(
          'SELECT event_id FROM festi_gift_lists WHERE event_id = $1 LIMIT 1',
          [eventId],
        );
        if (!lRes.rows[0]) return null;
        const ins = await client.query<{
          id: string;
          event_id: string;
          name: string;
          product_url: string;
          notes: string;
          desired_qty: number;
          reserved_qty: number;
        }>(
          `INSERT INTO festi_gift_items (event_id, owner_user_id, name, product_url, notes, desired_qty)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id, event_id, name, product_url, notes, desired_qty, reserved_qty`,
          [
            eventId,
            user.id,
            val.value.name,
            val.value.productUrl,
            val.value.notes,
            val.value.desiredQty,
          ],
        );
        await client.query(
          `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
           VALUES ($1, $2, 'gift_item_added', '{}'::jsonb)`,
          [user.id, eventId],
        );
        const r = ins.rows[0];
        if (!r) return null;
        return {
          id: r.id,
          eventId: r.event_id,
          name: r.name,
          productUrl: r.product_url,
          notes: r.notes,
          desiredQty: Number(r.desired_qty),
          reservedQty: Number(r.reserved_qty),
          availableQty: Math.max(0, Number(r.desired_qty) - Number(r.reserved_qty)),
        };
      });
      if (!created)
        return jsonFn({ error: 'Ative a lista de presentes antes de adicionar itens.' }, 404);
      return jsonFn({ item: created }, 201);
    }

    // DELETE /api/v1/events/:id/gifts/items/:itemId
    if (itemDelMatch && method === 'DELETE') {
      const itemId = itemDelMatch[2];
      if (!itemId || !isUuid(itemId)) return jsonFn({ error: 'Item inválido.' }, 400);
      const del = await withUserTransaction(env, user.id, async (client) => {
        const res = await client.query<{ id: string }>(
          'DELETE FROM festi_gift_items WHERE event_id = $1 AND id = $2 RETURNING id',
          [eventId, itemId],
        );
        if (!res.rows[0]) return false;
        await client.query(
          `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
           VALUES ($1, $2, 'gift_item_deleted', '{}'::jsonb)`,
          [user.id, eventId],
        );
        return true;
      });
      if (!del) return jsonFn({ error: 'Presente não encontrado.' }, 404);
      return jsonFn({ ok: true });
    }

    // POST /api/v1/events/:id/gifts/reservations/:resId/release
    if (releaseMatch && method === 'POST') {
      const resId = releaseMatch[2];
      if (!resId || !isUuid(resId)) return jsonFn({ error: 'Reserva inválida.' }, 400);
      const released = await withUserTransaction(env, user.id, async (client) => {
        const found = await client.query<{ id: string; gift_item_id: string; qty: number }>(
          `SELECT id, gift_item_id, qty FROM festi_gift_reservations
           WHERE event_id = $1 AND id = $2 AND status = 'active' FOR UPDATE`,
          [eventId, resId],
        );
        const r = found.rows[0];
        if (!r) return false;
        await client.query(
          `UPDATE festi_gift_reservations SET status = 'cancelled', cancelled_at = now() WHERE id = $1`,
          [r.id],
        );
        await client.query(
          `UPDATE festi_gift_items SET reserved_qty = GREATEST(0, reserved_qty - $2) WHERE id = $1`,
          [r.gift_item_id, r.qty],
        );
        return true;
      });
      if (!released) return jsonFn({ error: 'Reserva ativa não encontrada.' }, 404);
      return jsonFn({ ok: true });
    }

    return jsonFn({ error: 'Método não permitido.' }, 405);
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'festi_gifts_host_error',
        path: pathname,
        code: err instanceof Error ? err.message : 'unknown',
      }),
    );
    return jsonFn({ error: 'Erro interno na lista de presentes.' }, 500);
  }
}

export async function handlePublicGiftsRequest(
  request: Request,
  url: URL,
  env: GiftsEnv,
  jsonFn: JsonFn,
): Promise<Response | null> {
  const { pathname } = url;
  const { method } = request;

  const getMatch = pathname.match(/^\/api\/v1\/public\/gifts\/([^/]+)$/);
  const reserveMatch = pathname.match(/^\/api\/v1\/public\/gifts\/([^/]+)\/reserve$/);
  const cancelMatch = pathname.match(/^\/api\/v1\/public\/gifts\/([^/]+)\/cancel$/);
  if (!getMatch && !reserveMatch && !cancelMatch) return null;

  if (!hasDatabase(env)) return jsonFn({ error: 'Serviço de presentes indisponível.' }, 503);

  const rawToken = decodeURIComponent(
    getMatch?.[1] ?? reserveMatch?.[1] ?? cancelMatch?.[1] ?? '',
  ).trim();
  if (!TOKEN_FORMAT.test(rawToken))
    return jsonFn({ error: 'Lista de presentes não encontrada.' }, 404);

  try {
    const tokenDigest = await sha256Base64Url(rawToken);
    const rateKey = await sha256Base64Url(`gifts:${method}:${getClientIp(request)}`);
    const limit = method === 'GET' ? 60 : 20;

    if (getMatch && method === 'GET') {
      const res = await withAnonymousTransaction(env, async (client) => {
        const rl = await client.query<{ allowed: boolean }>(
          'SELECT check_festi_public_rate_limit($1, $2, 60) AS allowed',
          [rateKey, limit],
        );
        if (!rl.rows[0]?.allowed) return { status: 'rate_limited' as const };
        const data = (
          await client.query<{ data: PublicGiftListView | null }>(
            'SELECT resolve_public_gift_list($1) AS data',
            [tokenDigest],
          )
        ).rows[0]?.data;
        if (!data) return { status: 'not_found' as const };
        return { status: 'ok' as const, giftList: data };
      });
      if (res.status === 'rate_limited') return jsonFn({ error: 'Muitas tentativas.' }, 429);
      if (res.status === 'not_found')
        return jsonFn({ error: 'Lista de presentes não encontrada.' }, 404);
      return jsonFn({ giftList: res.giftList });
    }

    if (reserveMatch && method === 'POST') {
      const body = await readJsonBody(request, jsonFn);
      if (!body.ok) return body.response;
      const itemId = typeof body.data.itemId === 'string' ? body.data.itemId.trim() : '';
      if (!isUuid(itemId)) return jsonFn({ error: 'Presente inválido.' }, 400);
      const val = validateGiftReserveInput(body.data);
      if (!val.ok) return jsonFn({ error: val.message }, 422);

      const cancelToken = generateOpaqueToken(20);
      const cancelDigest = await sha256Base64Url(cancelToken);

      const res = await withAnonymousTransaction(env, async (client) => {
        const rl = await client.query<{ allowed: boolean }>(
          'SELECT check_festi_public_rate_limit($1, $2, 60) AS allowed',
          [rateKey, limit],
        );
        if (!rl.rows[0]?.allowed) return { status: 'rate_limited' as const };
        const r = (
          await client.query<{
            data: {
              ok: boolean;
              errorCode?: string;
              availableQty?: number;
              itemName?: string;
              qty?: number;
            };
          }>('SELECT reserve_public_gift_item($1, $2, $3, $4, $5) AS data', [
            tokenDigest,
            itemId,
            val.value.reserverName,
            val.value.qty,
            cancelDigest,
          ])
        ).rows[0]?.data;
        return { status: 'ok' as const, payload: r };
      });
      if (res.status === 'rate_limited') return jsonFn({ error: 'Muitas tentativas.' }, 429);
      const p = res.payload;
      if (!p?.ok) {
        if (p?.errorCode === 'insufficient_qty') {
          return jsonFn(
            {
              error: `Quantidade indisponível. Restam ${p.availableQty ?? 0} unidade(s).`,
            },
            409,
          );
        }
        if (p?.errorCode === 'list_closed') {
          return jsonFn({ error: 'Esta lista não está aceitando reservas no momento.' }, 409);
        }
        if (p?.errorCode === 'list_not_found' || p?.errorCode === 'item_not_found') {
          return jsonFn({ error: 'Presente ou lista não encontrada.' }, 404);
        }
        return jsonFn({ error: 'Não foi possível concluir a reserva.' }, 422);
      }
      return jsonFn({ ok: true, itemName: p.itemName, qty: p.qty, cancelToken }, 201);
    }

    if (cancelMatch && method === 'POST') {
      const cancelToken = request.headers.get('X-Festi-Gift-Cancel-Token')?.trim() ?? '';
      if (!TOKEN_FORMAT.test(cancelToken)) {
        return jsonFn({ error: 'Código de cancelamento inválido.' }, 400);
      }
      const cancelDigest = await sha256Base64Url(cancelToken);
      const res = await withAnonymousTransaction(env, async (client) => {
        const rl = await client.query<{ allowed: boolean }>(
          'SELECT check_festi_public_rate_limit($1, $2, 60) AS allowed',
          [rateKey, limit],
        );
        if (!rl.rows[0]?.allowed) return { status: 'rate_limited' as const };
        const r = (
          await client.query<{ data: { ok: boolean; errorCode?: string } }>(
            'SELECT cancel_public_gift_reservation($1, $2) AS data',
            [tokenDigest, cancelDigest],
          )
        ).rows[0]?.data;
        return { status: 'ok' as const, payload: r };
      });
      if (res.status === 'rate_limited') return jsonFn({ error: 'Muitas tentativas.' }, 429);
      if (!res.payload?.ok) {
        return jsonFn({ error: 'Reserva não encontrada ou já cancelada.' }, 404);
      }
      return jsonFn({ ok: true });
    }

    return jsonFn({ error: 'Método não permitido.' }, 405);
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'festi_gifts_public_error',
        path: pathname,
        code: err instanceof Error ? err.message : 'unknown',
      }),
    );
    return jsonFn({ error: 'Erro interno na lista de presentes.' }, 500);
  }
}
