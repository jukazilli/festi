import type { AuthUser } from '../src/domain/events/types';
import { summarizeGuests } from '../src/domain/invites/counts';
import type {
  FestiGuest,
  FestiInvite,
  GuestAgeGroup,
  GuestSource,
  GuestStatus,
  InviteTheme,
  PublicInviteView,
  RsvpGroupMember,
} from '../src/domain/invites/types';
import {
  validateCreateGuestInput,
  validatePublicRsvpMembers,
  validateUpdateGuestInput,
  validateUpsertInviteInput,
} from '../src/domain/invites/validation';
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

export type InvitesEnv = AuthEnv & DbEnv;

type JsonFn = (
  payload: unknown,
  status?: number,
  extraHeaders?: Readonly<Record<string, string>>,
) => Response;

const MAX_JSON_BYTES = 65_536;
const PUBLIC_READ_RATE_LIMIT = 60;
const PUBLIC_WRITE_RATE_LIMIT = 15;
const PUBLIC_RATE_WINDOW_SECONDS = 60;
const TOKEN_FORMAT = /^[A-Za-z0-9_-]{24,128}$/;

interface DbInviteRow extends Record<string, unknown> {
  event_id: string;
  public_token: string;
  title: string;
  message: string;
  location: string;
  event_date: string | Date | null;
  rsvp_deadline: string | Date | null;
  rsvp_closed: boolean;
  theme: InviteTheme;
  max_guests_per_group: number;
  version: number;
  created_at: string | Date;
  updated_at: string | Date;
}

interface DbGuestRow extends Record<string, unknown> {
  id: string;
  event_id: string;
  group_id: string | null;
  name: string;
  age_group: GuestAgeGroup;
  status: GuestStatus;
  source: GuestSource;
  created_at: string | Date;
  updated_at: string | Date;
}

function toIsoDate(value: string | Date | null): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function toIsoTimestamp(value: string | Date): string {
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function mapInviteRow(row: DbInviteRow): FestiInvite {
  return {
    eventId: row.event_id,
    publicToken: row.public_token,
    title: row.title,
    message: row.message,
    location: row.location,
    eventDate: toIsoDate(row.event_date),
    rsvpDeadline: toIsoDate(row.rsvp_deadline),
    rsvpClosed: Boolean(row.rsvp_closed),
    theme: row.theme,
    maxGuestsPerGroup: Number(row.max_guests_per_group),
    version: Number(row.version),
    createdAt: toIsoTimestamp(row.created_at),
    updatedAt: toIsoTimestamp(row.updated_at),
  };
}

function mapGuestRow(row: DbGuestRow): FestiGuest {
  return {
    id: row.id,
    eventId: row.event_id,
    groupId: row.group_id,
    name: row.name,
    ageGroup: row.age_group,
    status: row.status,
    source: row.source,
    createdAt: toIsoTimestamp(row.created_at),
    updatedAt: toIsoTimestamp(row.updated_at),
  };
}

async function readJsonBody(
  request: Request,
  jsonFn: JsonFn,
): Promise<{ ok: true; data: unknown } | { ok: false; response: Response }> {
  const contentType = request.headers.get('Content-Type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return {
      ok: false,
      response: jsonFn({ error: 'Content-Type deve ser application/json.' }, 415),
    };
  }
  const declared = Number(request.headers.get('Content-Length') ?? '0');
  if (Number.isFinite(declared) && declared > MAX_JSON_BYTES) {
    return { ok: false, response: jsonFn({ error: 'Payload excede o limite permitido.' }, 413) };
  }
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_JSON_BYTES) {
    return { ok: false, response: jsonFn({ error: 'Payload excede o limite permitido.' }, 413) };
  }
  try {
    return { ok: true, data: JSON.parse(raw) as unknown };
  } catch {
    return { ok: false, response: jsonFn({ error: 'JSON inválido.' }, 400) };
  }
}

async function requireUser(
  request: Request,
  env: InvitesEnv,
  jsonFn: JsonFn,
): Promise<{ user: AuthUser } | { response: Response }> {
  if (!env.ACCOUNT_SERVICE || !hasDatabase(env)) {
    return {
      response: jsonFn({ error: 'Serviço de convites indisponível neste ambiente.' }, 503),
    };
  }
  const user = await verifySession(request, env);
  if (!user) {
    return { response: jsonFn({ error: 'Autenticação necessária.' }, 401) };
  }
  return { user };
}

function getClientIp(request: Request): string {
  return (
    request.headers.get('CF-Connecting-IP')?.trim() ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

function mapRsvpError(
  errorCode: string,
  reason?: string | null,
): { status: number; message: string } {
  switch (errorCode) {
    case 'invite_not_found':
      return { status: 404, message: 'Convite não encontrado ou link desativado.' };
    case 'group_not_found':
      return { status: 404, message: 'Recibo de confirmação não encontrado para este convite.' };
    case 'rsvp_closed':
      if (reason === 'deadline_passed') {
        return {
          status: 410,
          message: 'O prazo para confirmar presença neste evento já encerrou.',
        };
      }
      if (reason === 'event_archived') {
        return { status: 410, message: 'Este evento foi arquivado e não aceita confirmações.' };
      }
      return {
        status: 409,
        message: 'As confirmações de presença foram encerradas pelo organizador.',
      };
    case 'guest_limit_exceeded':
      return { status: 422, message: 'Quantidade de pessoas excede o limite do convite.' };
    case 'duplicate_in_group':
      return { status: 422, message: 'Há nomes repetidos na mesma confirmação.' };
    case 'invalid_guest_name':
    case 'invalid_age_group':
    case 'invalid_status':
    case 'invalid_guests':
      return { status: 422, message: 'Revise os nomes, idades e respostas enviadas.' };
    default:
      return { status: 400, message: 'Não foi possível registrar sua confirmação.' };
  }
}

export async function handleHostInviteAndGuestRequest(
  request: Request,
  url: URL,
  env: InvitesEnv,
  jsonFn: JsonFn,
): Promise<Response | null> {
  const { pathname } = url;
  const { method } = request;

  const inviteMatch = pathname.match(/^\/api\/v1\/events\/([^/]+)\/invite$/);
  const rotateMatch = pathname.match(/^\/api\/v1\/events\/([^/]+)\/invite\/rotate-token$/);
  const guestsMatch = pathname.match(/^\/api\/v1\/events\/([^/]+)\/guests$/);
  const guestItemMatch = pathname.match(/^\/api\/v1\/events\/([^/]+)\/guests\/([^/]+)$/);

  if (!inviteMatch && !rotateMatch && !guestsMatch && !guestItemMatch) {
    return null;
  }

  const eventId = inviteMatch?.[1] ?? rotateMatch?.[1] ?? guestsMatch?.[1] ?? guestItemMatch?.[1];
  if (!eventId || !isUuid(eventId)) {
    return jsonFn({ error: 'Identificador de evento inválido.' }, 400);
  }

  const auth = await requireUser(request, env, jsonFn);
  if ('response' in auth) return auth.response;
  const { user } = auth;

  if (method !== 'GET') {
    const csrfError = assertSameOrigin(request, url, jsonFn);
    if (csrfError) return csrfError;
  }

  try {
    // GET /api/v1/events/:eventId/invite
    if (inviteMatch && method === 'GET') {
      const result = await withUserTransaction(env, user.id, async (client) => {
        const evtRes = await client.query<{
          id: string;
          title: string;
          event_date: string | Date | null;
          rsvp_deadline: string | Date | null;
          location: string;
          timezone: string;
          event_type: string;
        }>(
          `SELECT id, title, event_date, rsvp_deadline, location, timezone, event_type
           FROM festi_events WHERE id = $1 LIMIT 1`,
          [eventId],
        );
        const evt = evtRes.rows[0];
        if (!evt) return { found: false as const };

        const invRes = await client.query<DbInviteRow>(
          `SELECT event_id, public_token, title, message, location, event_date, rsvp_deadline,
                  rsvp_closed, theme, max_guests_per_group, version, created_at, updated_at
           FROM festi_invites WHERE event_id = $1 LIMIT 1`,
          [eventId],
        );
        const inv = invRes.rows[0];
        return {
          found: true as const,
          invite: inv ? mapInviteRow(inv) : null,
          sharePath: inv ? `/convite?t=${encodeURIComponent(inv.public_token)}` : null,
          eventDefaults: {
            title: evt.title,
            eventDate: toIsoDate(evt.event_date),
            rsvpDeadline: toIsoDate(evt.rsvp_deadline),
            location: evt.location,
            timezone: evt.timezone,
            eventType: evt.event_type,
          },
        };
      });
      if (!result.found) return jsonFn({ error: 'Evento não encontrado.' }, 404);
      return jsonFn(result);
    }

    // PUT /api/v1/events/:eventId/invite
    if (inviteMatch && method === 'PUT') {
      const parsedBody = await readJsonBody(request, jsonFn);
      if (!parsedBody.ok) return parsedBody.response;
      if (!parsedBody.data || typeof parsedBody.data !== 'object') {
        return jsonFn({ error: 'Dados do convite inválidos.' }, 400);
      }

      const txResult = await withUserTransaction(env, user.id, async (client) => {
        const evtRes = await client.query<{ id: string; timezone: string }>(
          'SELECT id, timezone FROM festi_events WHERE id = $1 LIMIT 1',
          [eventId],
        );
        const evt = evtRes.rows[0];
        if (!evt) return { status: 'not_found' as const };

        const validation = validateUpsertInviteInput(parsedBody.data as Record<string, unknown>, {
          timezone: evt.timezone,
        });
        if (!validation.ok) {
          return { status: 'invalid' as const, message: validation.message };
        }
        const input = validation.value;

        const existingRes = await client.query<{ event_id: string; version: number }>(
          'SELECT event_id, version FROM festi_invites WHERE event_id = $1 FOR UPDATE',
          [eventId],
        );
        const existing = existingRes.rows[0];

        let row: DbInviteRow | undefined;
        if (!existing) {
          const publicToken = generateOpaqueToken(24);
          const tokenDigest = await sha256Base64Url(publicToken);
          const inserted = await client.query<DbInviteRow>(
            `INSERT INTO festi_invites (
               event_id, owner_user_id, public_token, token_digest, title, message,
               location, event_date, rsvp_deadline, rsvp_closed, theme, max_guests_per_group
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
             RETURNING event_id, public_token, title, message, location, event_date, rsvp_deadline,
                       rsvp_closed, theme, max_guests_per_group, version, created_at, updated_at`,
            [
              eventId,
              user.id,
              publicToken,
              tokenDigest,
              input.title,
              input.message ?? '',
              input.location ?? '',
              input.eventDate ?? null,
              input.rsvpDeadline ?? null,
              Boolean(input.rsvpClosed),
              input.theme,
              input.maxGuestsPerGroup,
            ],
          );
          row = inserted.rows[0];
        } else {
          const updated = await client.query<DbInviteRow>(
            `UPDATE festi_invites
             SET title = $2,
                 message = $3,
                 location = $4,
                 event_date = $5,
                 rsvp_deadline = $6,
                 rsvp_closed = $7,
                 theme = $8,
                 max_guests_per_group = $9,
                 version = version + 1
             WHERE event_id = $1
             RETURNING event_id, public_token, title, message, location, event_date, rsvp_deadline,
                       rsvp_closed, theme, max_guests_per_group, version, created_at, updated_at`,
            [
              eventId,
              input.title,
              input.message ?? '',
              input.location ?? '',
              input.eventDate ?? null,
              input.rsvpDeadline ?? null,
              Boolean(input.rsvpClosed),
              input.theme,
              input.maxGuestsPerGroup,
            ],
          );
          row = updated.rows[0];
        }

        if (!row) return { status: 'not_found' as const };

        await client.query(
          `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
           VALUES ($1, $2, 'invite_saved', $3::jsonb)`,
          [
            user.id,
            eventId,
            JSON.stringify({ theme: input.theme, rsvpClosed: Boolean(input.rsvpClosed) }),
          ],
        );

        return {
          status: 'ok' as const,
          invite: mapInviteRow(row),
          sharePath: `/convite?t=${encodeURIComponent(row.public_token)}`,
        };
      });

      if (txResult.status === 'not_found') return jsonFn({ error: 'Evento não encontrado.' }, 404);
      if (txResult.status === 'invalid') return jsonFn({ error: txResult.message }, 422);
      return jsonFn({ invite: txResult.invite, sharePath: txResult.sharePath });
    }

    // POST /api/v1/events/:eventId/invite/rotate-token
    if (rotateMatch && method === 'POST') {
      const publicToken = generateOpaqueToken(24);
      const tokenDigest = await sha256Base64Url(publicToken);

      const txResult = await withUserTransaction(env, user.id, async (client) => {
        const updated = await client.query<DbInviteRow>(
          `UPDATE festi_invites
           SET public_token = $2, token_digest = $3, version = version + 1
           WHERE event_id = $1
           RETURNING event_id, public_token, title, message, location, event_date, rsvp_deadline,
                     rsvp_closed, theme, max_guests_per_group, version, created_at, updated_at`,
          [eventId, publicToken, tokenDigest],
        );
        const row = updated.rows[0];
        if (!row) return null;

        await client.query(
          `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
           VALUES ($1, $2, 'invite_token_rotated', '{}'::jsonb)`,
          [user.id, eventId],
        );

        return {
          invite: mapInviteRow(row),
          sharePath: `/convite?t=${encodeURIComponent(row.public_token)}`,
        };
      });

      if (!txResult) return jsonFn({ error: 'Convite não encontrado para este evento.' }, 404);
      return jsonFn(txResult);
    }

    // GET /api/v1/events/:eventId/guests
    if (guestsMatch && method === 'GET') {
      const txResult = await withUserTransaction(env, user.id, async (client) => {
        const evtRes = await client.query<{ id: string }>(
          'SELECT id FROM festi_events WHERE id = $1 LIMIT 1',
          [eventId],
        );
        if (!evtRes.rows[0]) return null;

        const guestsRes = await client.query<DbGuestRow>(
          `SELECT id, event_id, group_id, name, age_group, status, source, created_at, updated_at
           FROM festi_guests
           WHERE event_id = $1
           ORDER BY created_at DESC, id DESC`,
          [eventId],
        );
        const guests = guestsRes.rows.map(mapGuestRow);
        const summary = summarizeGuests(guests);
        return { guests, summary };
      });

      if (!txResult) return jsonFn({ error: 'Evento não encontrado.' }, 404);
      return jsonFn(txResult);
    }

    // POST /api/v1/events/:eventId/guests
    if (guestsMatch && method === 'POST') {
      const parsedBody = await readJsonBody(request, jsonFn);
      if (!parsedBody.ok) return parsedBody.response;
      if (!parsedBody.data || typeof parsedBody.data !== 'object') {
        return jsonFn({ error: 'Dados do convidado inválidos.' }, 400);
      }
      const validation = validateCreateGuestInput(parsedBody.data as Record<string, unknown>);
      if (!validation.ok) return jsonFn({ error: validation.message }, 422);

      const input = validation.value;
      const txResult = await withUserTransaction(env, user.id, async (client) => {
        const evtRes = await client.query<{ id: string }>(
          'SELECT id FROM festi_events WHERE id = $1 LIMIT 1',
          [eventId],
        );
        if (!evtRes.rows[0]) return null;

        const inserted = await client.query<DbGuestRow>(
          `INSERT INTO festi_guests (event_id, owner_user_id, name, age_group, status, source)
           VALUES ($1, $2, $3, $4, $5, 'host')
           RETURNING id, event_id, group_id, name, age_group, status, source, created_at, updated_at`,
          [eventId, user.id, input.name, input.ageGroup ?? 'unknown', input.status ?? 'pending'],
        );
        const row = inserted.rows[0];
        if (!row) return null;

        await client.query(
          `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
           VALUES ($1, $2, 'guest_added', $3::jsonb)`,
          [user.id, eventId, JSON.stringify({ status: row.status, ageGroup: row.age_group })],
        );

        return mapGuestRow(row);
      });

      if (!txResult) return jsonFn({ error: 'Evento não encontrado.' }, 404);
      return jsonFn({ guest: txResult }, 201);
    }

    // PATCH /api/v1/events/:eventId/guests/:guestId
    if (guestItemMatch && method === 'PATCH') {
      const guestId = guestItemMatch[2];
      if (!guestId || !isUuid(guestId)) {
        return jsonFn({ error: 'Identificador de convidado inválido.' }, 400);
      }
      const parsedBody = await readJsonBody(request, jsonFn);
      if (!parsedBody.ok) return parsedBody.response;
      if (!parsedBody.data || typeof parsedBody.data !== 'object') {
        return jsonFn({ error: 'Dados inválidos.' }, 400);
      }
      const validation = validateUpdateGuestInput(parsedBody.data as Record<string, unknown>);
      if (!validation.ok) return jsonFn({ error: validation.message }, 422);
      const input = validation.value;

      const updated = await withUserTransaction(env, user.id, async (client) => {
        const res = await client.query<DbGuestRow>(
          `UPDATE festi_guests
           SET name = COALESCE($3, name),
               age_group = COALESCE($4, age_group),
               status = COALESCE($5, status)
           WHERE event_id = $1 AND id = $2
           RETURNING id, event_id, group_id, name, age_group, status, source, created_at, updated_at`,
          [eventId, guestId, input.name ?? null, input.ageGroup ?? null, input.status ?? null],
        );
        const row = res.rows[0];
        if (!row) return null;

        await client.query(
          `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
           VALUES ($1, $2, 'guest_updated', $3::jsonb)`,
          [user.id, eventId, JSON.stringify({ status: row.status, ageGroup: row.age_group })],
        );

        return mapGuestRow(row);
      });

      if (!updated) return jsonFn({ error: 'Convidado não encontrado.' }, 404);
      return jsonFn({ guest: updated });
    }

    // DELETE /api/v1/events/:eventId/guests/:guestId
    if (guestItemMatch && method === 'DELETE') {
      const guestId = guestItemMatch[2];
      if (!guestId || !isUuid(guestId)) {
        return jsonFn({ error: 'Identificador de convidado inválido.' }, 400);
      }

      const deleted = await withUserTransaction(env, user.id, async (client) => {
        const res = await client.query<{ id: string }>(
          'DELETE FROM festi_guests WHERE event_id = $1 AND id = $2 RETURNING id',
          [eventId, guestId],
        );
        if (!res.rows[0]) return false;

        await client.query(
          `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
           VALUES ($1, $2, 'guest_deleted', '{}'::jsonb)`,
          [user.id, eventId],
        );
        return true;
      });

      if (!deleted) return jsonFn({ error: 'Convidado não encontrado.' }, 404);
      return jsonFn({ ok: true });
    }

    return jsonFn({ error: 'Método não permitido.' }, 405);
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'festi_invites_host_error',
        path: pathname,
        code: err instanceof Error ? err.message : 'unknown',
      }),
    );
    return jsonFn({ error: 'Erro interno ao processar convite ou convidados.' }, 500);
  }
}

export async function handlePublicInviteRequest(
  request: Request,
  url: URL,
  env: InvitesEnv,
  jsonFn: JsonFn,
): Promise<Response | null> {
  const { pathname } = url;
  const { method } = request;

  const getMatch = pathname.match(/^\/api\/v1\/public\/invites\/([^/]+)$/);
  const rsvpMatch = pathname.match(/^\/api\/v1\/public\/invites\/([^/]+)\/rsvp$/);

  if (!getMatch && !rsvpMatch) return null;

  if (!hasDatabase(env)) {
    return jsonFn({ error: 'Serviço de convites indisponível neste ambiente.' }, 503);
  }

  const rawToken = decodeURIComponent(getMatch?.[1] ?? rsvpMatch?.[1] ?? '').trim();
  if (!TOKEN_FORMAT.test(rawToken)) {
    return jsonFn({ error: 'Convite não encontrado ou link desativado.' }, 404);
  }

  try {
    const tokenDigest = await sha256Base64Url(rawToken);
    const clientIp = getClientIp(request);
    const rateBucket = rsvpMatch ? 'rsvp_write' : 'invite_read';
    const rateKeyHash = await sha256Base64Url(`${rateBucket}:${clientIp}`);
    const rateLimit = rsvpMatch ? PUBLIC_WRITE_RATE_LIMIT : PUBLIC_READ_RATE_LIMIT;

    // GET /api/v1/public/invites/:token
    if (getMatch && method === 'GET') {
      const groupTokenHeader = request.headers.get('X-Festi-Group-Token')?.trim() ?? '';
      const hasValidGroupToken = TOKEN_FORMAT.test(groupTokenHeader);
      const groupDigest = hasValidGroupToken ? await sha256Base64Url(groupTokenHeader) : null;

      const result = await withAnonymousTransaction(env, async (client) => {
        const rlRes = await client.query<{ allowed: boolean }>(
          'SELECT check_festi_public_rate_limit($1, $2, $3) AS allowed',
          [rateKeyHash, rateLimit, PUBLIC_RATE_WINDOW_SECONDS],
        );
        if (!rlRes.rows[0]?.allowed) {
          return { status: 'rate_limited' as const };
        }

        const invRes = await client.query<{ data: PublicInviteView | null }>(
          'SELECT resolve_public_invite($1) AS data',
          [tokenDigest],
        );
        const invite = invRes.rows[0]?.data;
        if (!invite) return { status: 'not_found' as const };

        let ownGroup: RsvpGroupMember[] | null = null;
        let ownPasses: unknown[] = [];
        if (groupDigest) {
          const grpRes = await client.query<{ data: RsvpGroupMember[] | null }>(
            'SELECT resolve_rsvp_group($1, $2) AS data',
            [tokenDigest, groupDigest],
          );
          if (Array.isArray(grpRes.rows[0]?.data)) {
            ownGroup = grpRes.rows[0].data;
          }
          if (invite.accessControlEnabled) {
            const passRes = await client.query<{ data: unknown[] | null }>(
              'SELECT resolve_rsvp_group_passes($1, $2) AS data',
              [tokenDigest, groupDigest],
            );
            if (Array.isArray(passRes.rows[0]?.data)) {
              ownPasses = passRes.rows[0].data;
            }
          }
        }

        return { status: 'ok' as const, invite, ownGroup, ownPasses };
      });

      if (result.status === 'rate_limited') {
        return jsonFn(
          { error: 'Muitas tentativas em sequência. Aguarde um minuto e tente novamente.' },
          429,
        );
      }
      if (result.status === 'not_found') {
        return jsonFn({ error: 'Convite não encontrado ou link desativado.' }, 404);
      }
      return jsonFn({
        invite: result.invite,
        ownGroup: result.ownGroup,
        ownPasses: result.ownPasses,
      });
    }

    // POST /api/v1/public/invites/:token/rsvp
    if (rsvpMatch && method === 'POST') {
      const parsedBody = await readJsonBody(request, jsonFn);
      if (!parsedBody.ok) return parsedBody.response;
      if (!parsedBody.data || typeof parsedBody.data !== 'object') {
        return jsonFn({ error: 'Dados da confirmação inválidos.' }, 400);
      }

      const body = parsedBody.data as Record<string, unknown>;
      const idempotencyKey =
        typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim().slice(0, 128) : null;
      const groupTokenHeader = request.headers.get('X-Festi-Group-Token')?.trim() ?? '';
      const manageTokenInDigest = TOKEN_FORMAT.test(groupTokenHeader)
        ? await sha256Base64Url(groupTokenHeader)
        : null;

      const freshManageToken = manageTokenInDigest ? null : generateOpaqueToken(24);
      const newManageTokenDigest = freshManageToken
        ? await sha256Base64Url(freshManageToken)
        : null;

      const txResult = await withAnonymousTransaction(env, async (client) => {
        const rlRes = await client.query<{ allowed: boolean }>(
          'SELECT check_festi_public_rate_limit($1, $2, $3) AS allowed',
          [rateKeyHash, rateLimit, PUBLIC_RATE_WINDOW_SECONDS],
        );
        if (!rlRes.rows[0]?.allowed) {
          return { status: 'rate_limited' as const };
        }

        const invRes = await client.query<{ data: PublicInviteView | null }>(
          'SELECT resolve_public_invite($1) AS data',
          [tokenDigest],
        );
        const invite = invRes.rows[0]?.data;
        if (!invite) return { status: 'not_found' as const };

        const validation = validatePublicRsvpMembers(body.members, invite.maxGuestsPerGroup);
        if (!validation.ok) {
          return { status: 'invalid' as const, message: validation.message };
        }

        const submitRes = await client.query<{
          data: {
            ok: boolean;
            errorCode?: string;
            reason?: string | null;
            created?: boolean;
            replayed?: boolean;
            members?: RsvpGroupMember[];
          };
        }>('SELECT submit_public_rsvp($1, $2, $3, $4, $5::jsonb) AS data', [
          tokenDigest,
          manageTokenInDigest,
          newManageTokenDigest,
          idempotencyKey || null,
          JSON.stringify(validation.value),
        ]);
        const payload = submitRes.rows[0]?.data;
        if (!payload || !payload.ok) {
          return {
            status: 'rejected' as const,
            errorCode: payload?.errorCode ?? 'unknown',
            reason: payload?.reason ?? null,
          };
        }

        let ownPasses: unknown[] = [];
        const effectiveManageDigest = manageTokenInDigest ?? newManageTokenDigest;
        if (invite.accessControlEnabled && effectiveManageDigest) {
          const candidates = [];
          for (let i = 0; i < validation.value.length; i += 1) {
            const pt = generateOpaqueToken(20);
            const td = await sha256Base64Url(pt);
            candidates.push({ publicToken: pt, tokenDigest: td });
          }
          const passRes = await client.query<{ data: unknown[] | null }>(
            'SELECT sync_rsvp_group_credentials($1, $2, $3::jsonb) AS data',
            [tokenDigest, effectiveManageDigest, JSON.stringify(candidates)],
          );
          if (Array.isArray(passRes.rows[0]?.data)) {
            ownPasses = passRes.rows[0].data;
          }
        }

        return {
          status: 'ok' as const,
          created: Boolean(payload.created),
          replayed: Boolean(payload.replayed),
          members: payload.members ?? [],
          ownPasses,
          manageToken: payload.created ? freshManageToken : null,
        };
      });

      if (txResult.status === 'rate_limited') {
        return jsonFn(
          { error: 'Muitas tentativas em sequência. Aguarde um minuto e tente novamente.' },
          429,
        );
      }
      if (txResult.status === 'not_found') {
        return jsonFn({ error: 'Convite não encontrado ou link desativado.' }, 404);
      }
      if (txResult.status === 'invalid') {
        return jsonFn({ error: txResult.message }, 422);
      }
      if (txResult.status === 'rejected') {
        const mapped = mapRsvpError(txResult.errorCode, txResult.reason);
        return jsonFn({ error: mapped.message }, mapped.status);
      }

      return jsonFn(
        {
          ok: true,
          created: txResult.created,
          replayed: txResult.replayed,
          members: txResult.members,
          ownPasses: txResult.ownPasses,
          ...(txResult.manageToken ? { manageToken: txResult.manageToken } : {}),
        },
        txResult.created ? 201 : 200,
      );
    }

    return jsonFn({ error: 'Método não permitido.' }, 405);
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'festi_public_invite_error',
        path: pathname,
        code: err instanceof Error ? err.message : 'unknown',
      }),
    );
    return jsonFn({ error: 'Erro interno ao processar convite.' }, 500);
  }
}

export async function handleParticipationsRequest(
  request: Request,
  url: URL,
  env: InvitesEnv,
  jsonFn: JsonFn,
): Promise<Response | null> {
  const { pathname } = url;
  const { method } = request;

  if (pathname !== '/api/v1/participations' && pathname !== '/api/v1/participations/claim') {
    return null;
  }

  const auth = await requireUser(request, env, jsonFn);
  if ('response' in auth) return auth.response;
  const { user } = auth;

  if (method !== 'GET') {
    const csrfError = assertSameOrigin(request, url, jsonFn);
    if (csrfError) return csrfError;
  }

  try {
    if (pathname === '/api/v1/participations' && method === 'GET') {
      const participations = await withUserTransaction(env, user.id, async (client) => {
        const res = await client.query<{ data: unknown }>(
          'SELECT list_user_participations($1) AS data',
          [user.id],
        );
        return Array.isArray(res.rows[0]?.data) ? res.rows[0].data : [];
      });
      return jsonFn({ participations });
    }

    if (pathname === '/api/v1/participations/claim' && method === 'POST') {
      const parsedBody = await readJsonBody(request, jsonFn);
      if (!parsedBody.ok) return parsedBody.response;
      if (!parsedBody.data || typeof parsedBody.data !== 'object') {
        return jsonFn({ error: 'Dados inválidos.' }, 400);
      }
      const rec = parsedBody.data as Record<string, unknown>;
      const inviteToken = typeof rec.inviteToken === 'string' ? rec.inviteToken.trim() : '';
      const manageToken = typeof rec.manageToken === 'string' ? rec.manageToken.trim() : '';

      if (!TOKEN_FORMAT.test(inviteToken) || !TOKEN_FORMAT.test(manageToken)) {
        return jsonFn({ error: 'Tokens de convite inválidos.' }, 422);
      }

      const inviteDigest = await sha256Base64Url(inviteToken);
      const manageDigest = await sha256Base64Url(manageToken);

      const claimRes = await withUserTransaction(env, user.id, async (client) => {
        const res = await client.query<{
          data: { ok: boolean; errorCode?: string; groupId?: string };
        }>('SELECT claim_rsvp_participation($1, $2, $3) AS data', [
          inviteDigest,
          manageDigest,
          user.id,
        ]);
        return res.rows[0]?.data ?? { ok: false, errorCode: 'unknown' };
      });

      if (!claimRes.ok) {
        if (claimRes.errorCode === 'already_claimed') {
          return jsonFn({ error: 'Esta confirmação já está vinculada a outra conta.' }, 409);
        }
        return jsonFn({ error: 'Confirmação ou convite não encontrado.' }, 404);
      }
      return jsonFn({ ok: true, groupId: claimRes.groupId });
    }

    return jsonFn({ error: 'Método não permitido.' }, 405);
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'festi_participations_error',
        path: pathname,
        code: err instanceof Error ? err.message : 'unknown',
      }),
    );
    return jsonFn({ error: 'Erro interno ao consultar participações.' }, 500);
  }
}
