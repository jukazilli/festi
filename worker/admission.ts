import {
  computeAdmissionMetrics,
  validateStaffLabel,
  validateUndoReason,
} from '../src/domain/admission/validation';
import type {
  AdmissionGuestRow,
  AdmissionLogEntry,
  CheckinOutcome,
  ReceptionSessionView,
  ReceptionStaffLink,
} from '../src/domain/admission/types';
import type { AuthUser } from '../src/domain/events/types';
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
  type QueryableClient,
} from './db';

export type AdmissionEnv = AuthEnv & DbEnv;

type JsonFn = (
  payload: unknown,
  status?: number,
  extraHeaders?: Readonly<Record<string, string>>,
) => Response;

const MAX_JSON_BYTES = 16_384;
const TOKEN_FORMAT = /^[A-Za-z0-9_-]{24,128}$/;
const RECEPTION_READ_RATE = 90;
const RECEPTION_WRITE_RATE = 60;
const RATE_WINDOW_SECONDS = 60;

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
  env: AdmissionEnv,
  jsonFn: JsonFn,
): Promise<{ user: AuthUser } | { response: Response }> {
  if (!env.ACCOUNT_SERVICE || !hasDatabase(env)) {
    return {
      response: jsonFn({ error: 'Serviço de controle de acesso indisponível.' }, 503),
    };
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

function toIsoDate(value: string | Date | null): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function toIsoTs(value: string | Date | null): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

async function issueMissingCredentialsForEvent(
  client: QueryableClient,
  eventId: string,
  ownerUserId: string,
): Promise<number> {
  const missingRes = await client.query<{ id: string }>(
    `SELECT fg.id
     FROM festi_guests fg
     WHERE fg.event_id = $1
       AND fg.status = 'confirmed'
       AND NOT EXISTS (
         SELECT 1 FROM festi_access_credentials c
         WHERE c.guest_id = fg.id AND c.status = 'active'
       )`,
    [eventId],
  );
  let issued = 0;
  for (const row of missingRes.rows) {
    const publicToken = generateOpaqueToken(20); // 160 bits
    const tokenDigest = await sha256Base64Url(publicToken);
    await client.query(
      `INSERT INTO festi_access_credentials (event_id, owner_user_id, guest_id, public_token, token_digest, status)
       VALUES ($1, $2, $3, $4, $5, 'active')
       ON CONFLICT DO NOTHING`,
      [eventId, ownerUserId, row.id, publicToken, tokenDigest],
    );
    await client.query(
      `INSERT INTO festi_admission_logs (event_id, owner_user_id, guest_id, action, actor_type, actor_label)
       VALUES ($1, $2, $3, 'issued', 'host', 'Organizador')`,
      [eventId, ownerUserId, row.id],
    );
    issued += 1;
  }
  return issued;
}

export async function handleHostAdmissionRequest(
  request: Request,
  url: URL,
  env: AdmissionEnv,
  jsonFn: JsonFn,
): Promise<Response | null> {
  const { pathname } = url;
  const { method } = request;

  const baseMatch = pathname.match(
    /^\/api\/v1\/events\/([^/]+)\/admission\/(overview|toggle|checkin|undo|reception-links)$/,
  );
  const credActionMatch = pathname.match(
    /^\/api\/v1\/events\/([^/]+)\/admission\/credentials\/([^/]+)\/(reissue|revoke)$/,
  );
  const linkDelMatch = pathname.match(
    /^\/api\/v1\/events\/([^/]+)\/admission\/reception-links\/([^/]+)$/,
  );

  if (!baseMatch && !credActionMatch && !linkDelMatch) return null;

  const eventId = baseMatch?.[1] ?? credActionMatch?.[1] ?? linkDelMatch?.[1];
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
    // GET /overview
    if (baseMatch?.[2] === 'overview' && method === 'GET') {
      const overview = await withUserTransaction(env, user.id, async (client) => {
        const evtRes = await client.query<{
          id: string;
          title: string;
          event_date: string | Date | null;
          location: string;
          access_control_enabled: boolean;
        }>(
          `SELECT id, title, event_date, location, access_control_enabled
           FROM festi_events WHERE id = $1 LIMIT 1`,
          [eventId],
        );
        const evt = evtRes.rows[0];
        if (!evt) return null;

        if (evt.access_control_enabled) {
          await issueMissingCredentialsForEvent(client, eventId, user.id);
        }

        const guestsRes = await client.query<{
          guest_id: string;
          name: string;
          age_group: 'adult' | 'kid' | 'unknown';
          credential_id: string | null;
          public_token: string | null;
          credential_status: 'active' | 'revoked' | null;
          checked_in_at: string | Date | null;
          checked_in_by: string | null;
        }>(
          `SELECT fg.id AS guest_id, fg.name, fg.age_group,
                  c.id AS credential_id, c.public_token, c.status AS credential_status,
                  c.checked_in_at, c.checked_in_by
           FROM festi_guests fg
           LEFT JOIN festi_access_credentials c ON c.guest_id = fg.id AND c.status = 'active'
           WHERE fg.event_id = $1 AND fg.status = 'confirmed'
           ORDER BY lower(fg.name), fg.id`,
          [eventId],
        );

        const logsRes = await client.query<{
          id: string;
          action: string;
          actor_type: string;
          actor_label: string;
          reason: string | null;
          created_at: string | Date;
        }>(
          `SELECT id, action, actor_type, actor_label, reason, created_at
           FROM festi_admission_logs
           WHERE event_id = $1
           ORDER BY created_at DESC
           LIMIT 30`,
          [eventId],
        );

        const linksRes = await client.query<{
          id: string;
          label: string;
          revoked_at: string | Date | null;
          created_at: string | Date;
        }>(
          `SELECT id, label, revoked_at, created_at
           FROM festi_reception_tokens
           WHERE event_id = $1
           ORDER BY created_at DESC`,
          [eventId],
        );

        const guests: AdmissionGuestRow[] = guestsRes.rows.map((r) => ({
          guestId: r.guest_id,
          name: r.name,
          ageGroup: r.age_group,
          credentialId: r.credential_id,
          publicToken: r.public_token,
          credentialStatus: r.credential_status,
          checkedInAt: toIsoTs(r.checked_in_at),
          checkedInBy: r.checked_in_by,
        }));

        const logs: AdmissionLogEntry[] = logsRes.rows.map((r) => ({
          id: r.id,
          action: r.action,
          actorType: r.actor_type,
          actorLabel: r.actor_label,
          reason: r.reason,
          createdAt: toIsoTs(r.created_at) ?? '',
        }));

        const staffLinks: ReceptionStaffLink[] = linksRes.rows.map((r) => ({
          id: r.id,
          label: r.label,
          revokedAt: toIsoTs(r.revoked_at),
          createdAt: toIsoTs(r.created_at) ?? '',
        }));

        return {
          accessControlEnabled: Boolean(evt.access_control_enabled),
          eventTitle: evt.title,
          eventDate: toIsoDate(evt.event_date),
          location: evt.location,
          metrics: computeAdmissionMetrics(guests),
          guests,
          logs,
          staffLinks,
        };
      });

      if (!overview) return jsonFn({ error: 'Evento não encontrado.' }, 404);
      return jsonFn(overview);
    }

    // POST /toggle
    if (baseMatch?.[2] === 'toggle' && method === 'POST') {
      const body = await readJsonBody(request, jsonFn);
      if (!body.ok) return body.response;
      const enabled = Boolean(body.data.enabled);

      const res = await withUserTransaction(env, user.id, async (client) => {
        const upd = await client.query<{ id: string }>(
          'UPDATE festi_events SET access_control_enabled = $2 WHERE id = $1 RETURNING id',
          [eventId, enabled],
        );
        if (!upd.rows[0]) return null;
        let issuedCount = 0;
        if (enabled) {
          issuedCount = await issueMissingCredentialsForEvent(client, eventId, user.id);
        }
        await client.query(
          `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
           VALUES ($1, $2, 'access_toggled', $3::jsonb)`,
          [user.id, eventId, JSON.stringify({ enabled, issuedCount })],
        );
        return { enabled, issuedCount };
      });
      if (!res) return jsonFn({ error: 'Evento não encontrado.' }, 404);
      return jsonFn(res);
    }

    // POST /checkin
    if (baseMatch?.[2] === 'checkin' && method === 'POST') {
      const body = await readJsonBody(request, jsonFn);
      if (!body.ok) return body.response;
      const rawToken = typeof body.data.token === 'string' ? body.data.token.trim() : '';
      const rawGuestId = typeof body.data.guestId === 'string' ? body.data.guestId.trim() : '';

      let tokenDigest: string | null = null;
      if (rawToken) {
        if (!TOKEN_FORMAT.test(rawToken)) {
          return jsonFn(
            { ok: false, result: 'invalid', message: 'Formato de código inválido.' },
            422,
          );
        }
        tokenDigest = await sha256Base64Url(rawToken);
      }

      const actorLabel = user.displayName || user.email || 'Organizador';
      const outcome = await withUserTransaction(env, user.id, async (client) => {
        const evtRes = await client.query<{ id: string }>(
          'SELECT id FROM festi_events WHERE id = $1 LIMIT 1',
          [eventId],
        );
        if (!evtRes.rows[0]) return null;

        let digestToUse = tokenDigest;
        if (!digestToUse && rawGuestId) {
          if (!isUuid(rawGuestId)) {
            return {
              ok: false,
              result: 'invalid',
              message: 'Identificador de convidado inválido.',
            } satisfies CheckinOutcome;
          }
          const credRes = await client.query<{ token_digest: string }>(
            `SELECT token_digest FROM festi_access_credentials
             WHERE event_id = $1 AND guest_id = $2 AND status = 'active' LIMIT 1`,
            [eventId, rawGuestId],
          );
          digestToUse = credRes.rows[0]?.token_digest ?? null;
          if (!digestToUse) {
            return {
              ok: false,
              result: 'invalid',
              message: 'Convidado sem credencial ativa.',
            } satisfies CheckinOutcome;
          }
        }

        if (!digestToUse) {
          return {
            ok: false,
            result: 'invalid',
            message: 'Informe um código QR ou selecione um convidado.',
          } satisfies CheckinOutcome;
        }

        const chkRes = await client.query<{ data: CheckinOutcome }>(
          `SELECT atomic_festi_checkin($1, $2, 'host', $3) AS data`,
          [eventId, digestToUse, actorLabel.slice(0, 80)],
        );
        return chkRes.rows[0]?.data ?? null;
      });

      if (!outcome) return jsonFn({ error: 'Evento não encontrado.' }, 404);
      const status = outcome.ok
        ? 200
        : outcome.result === 'already_used'
          ? 409
          : outcome.result === 'revoked'
            ? 410
            : 422;
      return jsonFn(outcome, status);
    }

    // POST /undo
    if (baseMatch?.[2] === 'undo' && method === 'POST') {
      const body = await readJsonBody(request, jsonFn);
      if (!body.ok) return body.response;
      const guestId = typeof body.data.guestId === 'string' ? body.data.guestId.trim() : '';
      if (!isUuid(guestId)) return jsonFn({ error: 'Convidado inválido.' }, 400);
      const reasonCheck = validateUndoReason(body.data.reason);
      if (!reasonCheck.ok) return jsonFn({ error: reasonCheck.message }, 422);

      const actorLabel = (user.displayName || user.email || 'Organizador').slice(0, 80);
      const res = await withUserTransaction(env, user.id, async (client) => {
        const credRes = await client.query<{ id: string; checked_in_at: string | Date | null }>(
          `SELECT id, checked_in_at FROM festi_access_credentials
           WHERE event_id = $1 AND guest_id = $2 AND status = 'active' FOR UPDATE`,
          [eventId, guestId],
        );
        const cred = credRes.rows[0];
        if (!cred || !cred.checked_in_at) return null;

        await client.query(
          `UPDATE festi_access_credentials SET checked_in_at = NULL, checked_in_by = NULL WHERE id = $1`,
          [cred.id],
        );
        await client.query(
          `INSERT INTO festi_admission_logs (event_id, owner_user_id, credential_id, guest_id, action, actor_type, actor_label, reason)
           VALUES ($1, $2, $3, $4, 'checkin_undone', 'host', $5, $6)`,
          [eventId, user.id, cred.id, guestId, actorLabel, reasonCheck.value],
        );
        await client.query(
          `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
           VALUES ($1, $2, 'checkin_undone', jsonb_build_object('actorType', 'host'))`,
          [user.id, eventId],
        );
        return { ok: true };
      });
      if (!res) return jsonFn({ error: 'Entrada não encontrada para estorno.' }, 404);
      return jsonFn(res);
    }

    // POST /credentials/:guestId/(reissue|revoke)
    if (credActionMatch && method === 'POST') {
      const guestId = credActionMatch[2];
      const action = credActionMatch[3];
      if (!guestId || !isUuid(guestId)) return jsonFn({ error: 'Convidado inválido.' }, 400);

      const newToken = action === 'reissue' ? generateOpaqueToken(20) : null;
      const newDigest = newToken ? await sha256Base64Url(newToken) : null;

      const res = await withUserTransaction(env, user.id, async (client) => {
        const guestRes = await client.query<{ id: string; status: string }>(
          'SELECT id, status FROM festi_guests WHERE event_id = $1 AND id = $2 LIMIT 1',
          [eventId, guestId],
        );
        const guest = guestRes.rows[0];
        if (!guest) return { status: 'not_found' as const };

        await client.query(
          `UPDATE festi_access_credentials
           SET status = 'revoked', revoked_at = now(), revoked_reason = $3
           WHERE event_id = $1 AND guest_id = $2 AND status = 'active'`,
          [eventId, guestId, action === 'reissue' ? 'reissued' : 'manual_revoke'],
        );

        if (action === 'reissue') {
          if (guest.status !== 'confirmed') {
            return { status: 'not_confirmed' as const };
          }
          await client.query(
            `INSERT INTO festi_access_credentials (event_id, owner_user_id, guest_id, public_token, token_digest, status)
             VALUES ($1, $2, $3, $4, $5, 'active')`,
            [eventId, user.id, guestId, newToken, newDigest],
          );
          await client.query(
            `INSERT INTO festi_admission_logs (event_id, owner_user_id, guest_id, action, actor_type, actor_label)
             VALUES ($1, $2, $3, 'reissued', 'host', 'Organizador')`,
            [eventId, user.id, guestId],
          );
          await client.query(
            `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
             VALUES ($1, $2, 'credential_reissued', '{}'::jsonb)`,
            [user.id, eventId],
          );
          return { status: 'ok' as const, publicToken: newToken };
        }

        await client.query(
          `INSERT INTO festi_admission_logs (event_id, owner_user_id, guest_id, action, actor_type, actor_label)
           VALUES ($1, $2, $3, 'revoked', 'host', 'Organizador')`,
          [eventId, user.id, guestId],
        );
        await client.query(
          `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
           VALUES ($1, $2, 'credential_revoked', '{}'::jsonb)`,
          [user.id, eventId],
        );
        return { status: 'ok' as const, publicToken: null };
      });

      if (res.status === 'not_found') return jsonFn({ error: 'Convidado não encontrado.' }, 404);
      if (res.status === 'not_confirmed') {
        return jsonFn({ error: 'Apenas convidados confirmados podem receber QR Code.' }, 422);
      }
      return jsonFn({ ok: true, publicToken: res.publicToken });
    }

    // POST /reception-links
    if (baseMatch?.[2] === 'reception-links' && method === 'POST') {
      const body = await readJsonBody(request, jsonFn);
      if (!body.ok) return body.response;
      const labelRes = validateStaffLabel(body.data.label);
      if (!labelRes.ok) return jsonFn({ error: labelRes.message }, 422);

      const staffToken = generateOpaqueToken(24);
      const tokenDigest = await sha256Base64Url(staffToken);

      const created = await withUserTransaction(env, user.id, async (client) => {
        const evtRes = await client.query<{ id: string }>(
          'SELECT id FROM festi_events WHERE id = $1 LIMIT 1',
          [eventId],
        );
        if (!evtRes.rows[0]) return null;

        const ins = await client.query<{ id: string; label: string; created_at: string | Date }>(
          `INSERT INTO festi_reception_tokens (event_id, owner_user_id, label, token_digest)
           VALUES ($1, $2, $3, $4)
           RETURNING id, label, created_at`,
          [eventId, user.id, labelRes.value, tokenDigest],
        );
        await client.query(
          `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
           VALUES ($1, $2, 'reception_link_created', '{}'::jsonb)`,
          [user.id, eventId],
        );
        const row = ins.rows[0];
        if (!row) return null;
        return {
          link: {
            id: row.id,
            label: row.label,
            revokedAt: null,
            createdAt: toIsoTs(row.created_at) ?? '',
          },
          staffToken,
          sharePath: `/recepcao?t=${encodeURIComponent(staffToken)}`,
        };
      });

      if (!created) return jsonFn({ error: 'Evento não encontrado.' }, 404);
      return jsonFn(created, 201);
    }

    // DELETE /reception-links/:linkId
    if (linkDelMatch && method === 'DELETE') {
      const linkId = linkDelMatch[2];
      if (!linkId || !isUuid(linkId)) return jsonFn({ error: 'Link inválido.' }, 400);

      const revoked = await withUserTransaction(env, user.id, async (client) => {
        const upd = await client.query<{ id: string }>(
          `UPDATE festi_reception_tokens SET revoked_at = now()
           WHERE event_id = $1 AND id = $2 AND revoked_at IS NULL RETURNING id`,
          [eventId, linkId],
        );
        if (!upd.rows[0]) return false;
        await client.query(
          `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
           VALUES ($1, $2, 'reception_link_revoked', '{}'::jsonb)`,
          [user.id, eventId],
        );
        return true;
      });
      if (!revoked) return jsonFn({ error: 'Link de recepção não encontrado.' }, 404);
      return jsonFn({ ok: true });
    }

    return jsonFn({ error: 'Método não permitido.' }, 405);
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'festi_admission_host_error',
        path: pathname,
        code: err instanceof Error ? err.message : 'unknown',
      }),
    );
    return jsonFn({ error: 'Erro interno no controle de acesso.' }, 500);
  }
}

export async function handlePublicReceptionRequest(
  request: Request,
  url: URL,
  env: AdmissionEnv,
  jsonFn: JsonFn,
): Promise<Response | null> {
  const { pathname } = url;
  const { method } = request;

  if (!pathname.startsWith('/api/v1/reception/')) return null;
  if (!hasDatabase(env)) {
    return jsonFn({ error: 'Serviço de recepção indisponível.' }, 503);
  }

  const staffToken = request.headers.get('X-Festi-Reception-Token')?.trim() ?? '';
  if (!TOKEN_FORMAT.test(staffToken)) {
    return jsonFn({ error: 'Link de recepção inválido ou revogado.' }, 401);
  }

  try {
    const staffDigest = await sha256Base64Url(staffToken);
    const clientIp = getClientIp(request);
    const rateKey = await sha256Base64Url(`reception:${method}:${clientIp}`);
    const limit = method === 'GET' ? RECEPTION_READ_RATE : RECEPTION_WRITE_RATE;

    // GET /api/v1/reception/session
    if (pathname === '/api/v1/reception/session' && method === 'GET') {
      const result = await withAnonymousTransaction(env, async (client) => {
        const rl = await client.query<{ allowed: boolean }>(
          'SELECT check_festi_public_rate_limit($1, $2, $3) AS allowed',
          [rateKey, limit, RATE_WINDOW_SECONDS],
        );
        if (!rl.rows[0]?.allowed) return { status: 'rate_limited' as const };
        const res = await client.query<{ data: ReceptionSessionView | null }>(
          'SELECT resolve_reception_session($1) AS data',
          [staffDigest],
        );
        if (!res.rows[0]?.data) return { status: 'unauthorized' as const };
        return { status: 'ok' as const, session: res.rows[0].data };
      });
      if (result.status === 'rate_limited') return jsonFn({ error: 'Muitas tentativas.' }, 429);
      if (result.status === 'unauthorized') {
        return jsonFn({ error: 'Link de recepção inválido ou revogado.' }, 401);
      }
      return jsonFn(result.session);
    }

    // POST /api/v1/reception/checkin
    if (pathname === '/api/v1/reception/checkin' && method === 'POST') {
      const body = await readJsonBody(request, jsonFn);
      if (!body.ok) return body.response;
      const rawToken = typeof body.data.token === 'string' ? body.data.token.trim() : '';
      const rawGuestId = typeof body.data.guestId === 'string' ? body.data.guestId.trim() : '';
      const tokenDigest =
        rawToken && TOKEN_FORMAT.test(rawToken) ? await sha256Base64Url(rawToken) : null;

      if (!tokenDigest && !isUuid(rawGuestId)) {
        return jsonFn(
          {
            ok: false,
            result: 'invalid',
            message: 'Código inválido ou convidado não selecionado.',
          },
          422,
        );
      }

      const result = await withAnonymousTransaction(env, async (client) => {
        const rl = await client.query<{ allowed: boolean }>(
          'SELECT check_festi_public_rate_limit($1, $2, $3) AS allowed',
          [rateKey, limit, RATE_WINDOW_SECONDS],
        );
        if (!rl.rows[0]?.allowed) return { status: 'rate_limited' as const };

        const res = tokenDigest
          ? await client.query<{ data: CheckinOutcome }>(
              'SELECT reception_checkin_by_token($1, $2) AS data',
              [staffDigest, tokenDigest],
            )
          : await client.query<{ data: CheckinOutcome }>(
              'SELECT reception_checkin_by_guest($1, $2) AS data',
              [staffDigest, rawGuestId],
            );
        return { status: 'ok' as const, outcome: res.rows[0]?.data };
      });
      if (result.status === 'rate_limited') return jsonFn({ error: 'Muitas tentativas.' }, 429);
      const outcome = result.outcome;
      if (!outcome) return jsonFn({ error: 'Falha ao validar entrada.' }, 500);
      const httpStatus = outcome.ok
        ? 200
        : outcome.result === 'invalid_staff'
          ? 401
          : outcome.result === 'already_used'
            ? 409
            : outcome.result === 'revoked'
              ? 410
              : 422;
      return jsonFn(outcome, httpStatus);
    }

    // POST /api/v1/reception/undo
    if (pathname === '/api/v1/reception/undo' && method === 'POST') {
      const body = await readJsonBody(request, jsonFn);
      if (!body.ok) return body.response;
      const guestId = typeof body.data.guestId === 'string' ? body.data.guestId.trim() : '';
      if (!isUuid(guestId)) return jsonFn({ error: 'Convidado inválido.' }, 400);
      const reasonRes = validateUndoReason(body.data.reason);
      if (!reasonRes.ok) return jsonFn({ error: reasonRes.message }, 422);

      const result = await withAnonymousTransaction(env, async (client) => {
        const rl = await client.query<{ allowed: boolean }>(
          'SELECT check_festi_public_rate_limit($1, $2, $3) AS allowed',
          [rateKey, limit, RATE_WINDOW_SECONDS],
        );
        if (!rl.rows[0]?.allowed) return { status: 'rate_limited' as const };
        const res = await client.query<{ data: CheckinOutcome }>(
          'SELECT reception_undo_checkin($1, $2, $3) AS data',
          [staffDigest, guestId, reasonRes.value],
        );
        return { status: 'ok' as const, outcome: res.rows[0]?.data };
      });
      if (result.status === 'rate_limited') return jsonFn({ error: 'Muitas tentativas.' }, 429);
      const outcome = result.outcome;
      if (!outcome) return jsonFn({ error: 'Falha ao estornar.' }, 500);
      return jsonFn(outcome, outcome.ok ? 200 : outcome.result === 'invalid_staff' ? 401 : 422);
    }

    return jsonFn({ error: 'Rota de recepção não encontrada.' }, 404);
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'festi_public_reception_error',
        path: pathname,
        code: err instanceof Error ? err.message : 'unknown',
      }),
    );
    return jsonFn({ error: 'Erro interno na recepção.' }, 500);
  }
}
