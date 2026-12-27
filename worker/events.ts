import type { AuthUser, CountSource, FestiEvent } from '../src/domain/events/types';
import {
  validateCreateEventInput,
  validatePlanPayload,
  validateUpdateEventInput,
} from '../src/domain/events/validation';
import type { EventType, PartyPlan } from '../src/domain/planning/types';
import { assertSameOrigin, verifySession, type AuthEnv } from './auth';
import { hasDatabase, isUuid, withUserTransaction, type DbEnv } from './db';

export type EventsEnv = AuthEnv & DbEnv;

type JsonFn = (
  payload: unknown,
  status?: number,
  extraHeaders?: Readonly<Record<string, string>>,
) => Response;

const MAX_JSON_BYTES = 262_144; // 256 KB

interface DbEventRow extends Record<string, unknown> {
  id: string;
  kind: 'party' | 'wedding';
  title: string;
  event_type: EventType;
  event_date: string | Date | null;
  rsvp_deadline: string | Date | null;
  timezone: string;
  location: string;
  estimated_adults: number;
  estimated_kids: number;
  access_control_enabled: boolean;
  status: 'active' | 'archived';
  version: number;
  created_at: string | Date;
  updated_at: string | Date;
  plan_version: number | null;
}

interface DbPlanRow extends Record<string, unknown> {
  event_id: string;
  plan_snapshot: PartyPlan;
  version: number;
  count_source: CountSource;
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

function mapEventRow(row: DbEventRow): FestiEvent {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    eventType: row.event_type,
    eventDate: toIsoDate(row.event_date),
    rsvpDeadline: toIsoDate(row.rsvp_deadline),
    timezone: row.timezone,
    location: row.location,
    estimatedAdults: Number(row.estimated_adults),
    estimatedKids: Number(row.estimated_kids),
    accessControlEnabled: Boolean(row.access_control_enabled),
    status: row.status,
    version: Number(row.version),
    createdAt: toIsoTimestamp(row.created_at),
    updatedAt: toIsoTimestamp(row.updated_at),
    hasPlan: row.plan_version !== null && row.plan_version !== undefined,
    planVersion:
      row.plan_version !== null && row.plan_version !== undefined ? Number(row.plan_version) : null,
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
  env: EventsEnv,
  jsonFn: JsonFn,
): Promise<{ user: AuthUser } | { response: Response }> {
  if (!env.ACCOUNT_SERVICE || !hasDatabase(env)) {
    return {
      response: jsonFn({ error: 'Serviço de conta/eventos indisponível neste ambiente.' }, 503),
    };
  }
  const user = await verifySession(request, env);
  if (!user) {
    return { response: jsonFn({ error: 'Autenticação necessária.' }, 401) };
  }
  return { user };
}

export async function handleEventsRequest(
  request: Request,
  requestUrl: URL,
  env: EventsEnv,
  jsonFn: JsonFn,
): Promise<Response | null> {
  const { pathname } = requestUrl;
  const { method } = request;

  if (pathname !== '/api/v1/events' && !pathname.startsWith('/api/v1/events/')) {
    return null;
  }

  const auth = await requireUser(request, env, jsonFn);
  if ('response' in auth) return auth.response;
  const { user } = auth;

  // GET /api/v1/events
  if (pathname === '/api/v1/events' && method === 'GET') {
    const events = await withUserTransaction(env, user.id, async (client) => {
      const res = await client.query<DbEventRow>(
        `SELECT e.id, e.kind, e.title, e.event_type, e.event_date, e.rsvp_deadline,
                e.timezone, e.location, e.estimated_adults, e.estimated_kids,
                e.access_control_enabled, e.status, e.version, e.created_at, e.updated_at,
                p.version AS plan_version
           FROM festi_events e
           LEFT JOIN festi_event_plans p ON p.event_id = e.id
          WHERE e.status = 'active'
          ORDER BY e.updated_at DESC
          LIMIT 100`,
      );
      return res.rows.map(mapEventRow);
    });
    return jsonFn({ events });
  }

  // POST /api/v1/events (idempotente por idempotencyKey + conversão opcional de cálculo em evento)
  if (pathname === '/api/v1/events' && method === 'POST') {
    const csrfErr = assertSameOrigin(request, requestUrl, jsonFn);
    if (csrfErr) return csrfErr;

    const bodyRes = await readJsonBody(request, jsonFn);
    if (!bodyRes.ok) return bodyRes.response;

    const validation = validateCreateEventInput(bodyRes.data);
    if (!validation.ok) {
      return jsonFn({ error: validation.message, code: validation.code }, 400);
    }
    const input = validation.value;

    const outcome = await withUserTransaction(env, user.id, async (client) => {
      if (input.idempotencyKey) {
        const existingRes = await client.query<DbEventRow>(
          `SELECT e.id, e.kind, e.title, e.event_type, e.event_date, e.rsvp_deadline,
                  e.timezone, e.location, e.estimated_adults, e.estimated_kids,
                  e.access_control_enabled, e.status, e.version, e.created_at, e.updated_at,
                  p.version AS plan_version
             FROM festi_events e
             LEFT JOIN festi_event_plans p ON p.event_id = e.id
            WHERE e.owner_user_id = $1 AND e.idempotency_key = $2
            LIMIT 1`,
          [user.id, input.idempotencyKey],
        );
        if (existingRes.rows[0]) {
          return { created: false, event: mapEventRow(existingRes.rows[0]) };
        }
      }

      const insertRes = await client.query<DbEventRow>(
        `INSERT INTO festi_events (
           owner_user_id, kind, title, event_type, event_date, rsvp_deadline,
           timezone, location, estimated_adults, estimated_kids, idempotency_key
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING id, kind, title, event_type, event_date, rsvp_deadline,
                   timezone, location, estimated_adults, estimated_kids,
                   access_control_enabled, status, version, created_at, updated_at,
                   NULL::integer AS plan_version`,
        [
          user.id,
          input.kind ?? 'party',
          input.title,
          input.eventType,
          input.eventDate,
          input.rsvpDeadline,
          input.timezone ?? 'America/Sao_Paulo',
          input.location,
          input.estimatedAdults,
          input.estimatedKids,
          input.idempotencyKey ?? null,
        ],
      );
      const row = insertRes.rows[0];
      if (!row) {
        throw new Error('insert_event_failed');
      }

      await client.query(
        `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
         VALUES ($1, $2, 'event_created', $3::jsonb)`,
        [user.id, row.id, JSON.stringify({ hasInitialPlan: Boolean(input.initialPlan) })],
      );

      let planVersion: number | null = null;
      if (input.initialPlan) {
        const snapshot: PartyPlan = {
          ...input.initialPlan,
          id: row.id,
          title: input.title,
          eventType: input.eventType,
          eventDate: input.eventDate,
        };
        const planRes = await client.query<{ version: number }>(
          `INSERT INTO festi_event_plans (
             event_id, owner_user_id, service_mode, adults, kids,
             count_source, target_budget_cents, version, plan_snapshot
           ) VALUES ($1, $2, $3, $4, $5, 'estimated', $6, 1, $7::jsonb)
           RETURNING version`,
          [
            row.id,
            user.id,
            snapshot.serviceMode,
            snapshot.adults,
            snapshot.kids,
            snapshot.targetBudgetCents,
            JSON.stringify(snapshot),
          ],
        );
        planVersion = planRes.rows[0]?.version ?? 1;
        await client.query(
          `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
           VALUES ($1, $2, 'plan_imported', $3::jsonb)`,
          [user.id, row.id, JSON.stringify({ itemCount: snapshot.items.length })],
        );
      }

      return {
        created: true,
        event: mapEventRow({ ...row, plan_version: planVersion }),
      };
    });

    return jsonFn(
      { event: outcome.event, duplicate: !outcome.created },
      outcome.created ? 201 : 200,
    );
  }

  // Rotas por ID: /api/v1/events/:id e /api/v1/events/:id/plan
  const planMatch = /^\/api\/v1\/events\/([^/]+)\/plan$/.exec(pathname);
  const eventMatch = /^\/api\/v1\/events\/([^/]+)$/.exec(pathname);
  const eventId = planMatch?.[1] ?? eventMatch?.[1] ?? '';

  if (!isUuid(eventId)) {
    return jsonFn({ error: 'Identificador de evento inválido.' }, 400);
  }

  // GET /api/v1/events/:id
  if (eventMatch && method === 'GET') {
    const result = await withUserTransaction(env, user.id, async (client) => {
      const evRes = await client.query<DbEventRow>(
        `SELECT e.id, e.kind, e.title, e.event_type, e.event_date, e.rsvp_deadline,
                e.timezone, e.location, e.estimated_adults, e.estimated_kids,
                e.access_control_enabled, e.status, e.version, e.created_at, e.updated_at,
                p.version AS plan_version
           FROM festi_events e
           LEFT JOIN festi_event_plans p ON p.event_id = e.id
          WHERE e.id = $1
          LIMIT 1`,
        [eventId],
      );
      const evRow = evRes.rows[0];
      if (!evRow) return null;

      const planRes = await client.query<DbPlanRow>(
        `SELECT event_id, plan_snapshot, version, count_source
           FROM festi_event_plans
          WHERE event_id = $1
          LIMIT 1`,
        [eventId],
      );
      const planRow = planRes.rows[0];
      return {
        event: mapEventRow(evRow),
        plan: planRow?.plan_snapshot ?? null,
        planVersion: planRow ? Number(planRow.version) : null,
        countSource: planRow?.count_source ?? null,
      };
    });

    if (!result) {
      return jsonFn({ error: 'Evento não encontrado.' }, 404);
    }
    return jsonFn(result);
  }

  // PATCH /api/v1/events/:id (concorrência otimista por expectedVersion)
  if (eventMatch && method === 'PATCH') {
    const csrfErr = assertSameOrigin(request, requestUrl, jsonFn);
    if (csrfErr) return csrfErr;

    const bodyRes = await readJsonBody(request, jsonFn);
    if (!bodyRes.ok) return bodyRes.response;

    const validation = validateUpdateEventInput(bodyRes.data);
    if (!validation.ok) {
      return jsonFn({ error: validation.message, code: validation.code }, 400);
    }
    const patch = validation.value;

    const outcome = await withUserTransaction(env, user.id, async (client) => {
      const currentRes = await client.query<DbEventRow>(
        `SELECT e.id, e.kind, e.title, e.event_type, e.event_date, e.rsvp_deadline,
                e.timezone, e.location, e.estimated_adults, e.estimated_kids,
                e.access_control_enabled, e.status, e.version, e.created_at, e.updated_at,
                p.version AS plan_version
           FROM festi_events e
           LEFT JOIN festi_event_plans p ON p.event_id = e.id
          WHERE e.id = $1
          LIMIT 1`,
        [eventId],
      );
      const current = currentRes.rows[0];
      if (!current) return { status: 'not_found' as const };

      if (Number(current.version) !== patch.expectedVersion) {
        return { status: 'conflict' as const, event: mapEventRow(current) };
      }

      const nextDate =
        patch.eventDate !== undefined ? patch.eventDate : toIsoDate(current.event_date);
      const nextDeadline =
        patch.rsvpDeadline !== undefined ? patch.rsvpDeadline : toIsoDate(current.rsvp_deadline);
      if (nextDeadline && nextDate && nextDeadline > nextDate) {
        return {
          status: 'invalid' as const,
          message: 'O prazo de confirmação deve ser até a data do evento.',
        };
      }

      const nextAdults = patch.estimatedAdults ?? Number(current.estimated_adults);
      const nextKids = patch.estimatedKids ?? Number(current.estimated_kids);
      if (nextAdults + nextKids > 10_000) {
        return {
          status: 'invalid' as const,
          message: 'A soma de adultos e crianças previstos não pode ultrapassar 10.000.',
        };
      }

      const updRes = await client.query<DbEventRow>(
        `UPDATE festi_events
            SET title = $2,
                event_type = $3,
                event_date = $4,
                rsvp_deadline = $5,
                location = $6,
                estimated_adults = $7,
                estimated_kids = $8,
                status = $9,
                version = version + 1
          WHERE id = $1 AND version = $10
          RETURNING id, kind, title, event_type, event_date, rsvp_deadline,
                    timezone, location, estimated_adults, estimated_kids,
                    access_control_enabled, status, version, created_at, updated_at,
                    $11::integer AS plan_version`,
        [
          eventId,
          patch.title ?? current.title,
          patch.eventType ?? current.event_type,
          nextDate,
          nextDeadline,
          patch.location ?? current.location,
          nextAdults,
          nextKids,
          patch.status ?? current.status,
          patch.expectedVersion,
          current.plan_version,
        ],
      );
      const updated = updRes.rows[0];
      if (!updated) {
        return { status: 'conflict' as const, event: mapEventRow(current) };
      }

      await client.query(
        `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
         VALUES ($1, $2, 'event_updated', $3::jsonb)`,
        [user.id, eventId, JSON.stringify({ version: updated.version })],
      );

      return { status: 'ok' as const, event: mapEventRow(updated) };
    });

    if (outcome.status === 'not_found') return jsonFn({ error: 'Evento não encontrado.' }, 404);
    if (outcome.status === 'invalid') return jsonFn({ error: outcome.message }, 400);
    if (outcome.status === 'conflict') {
      return jsonFn(
        {
          error: 'O evento foi alterado em outra aba ou dispositivo. Recarregue para revisar.',
          code: 'VERSION_CONFLICT',
          currentEvent: outcome.event,
        },
        409,
      );
    }
    return jsonFn({ event: outcome.event });
  }

  // PUT /api/v1/events/:id/plan (validação runtime + concorrência otimista)
  if (planMatch && method === 'PUT') {
    const csrfErr = assertSameOrigin(request, requestUrl, jsonFn);
    if (csrfErr) return csrfErr;

    const bodyRes = await readJsonBody(request, jsonFn);
    if (!bodyRes.ok) return bodyRes.response;

    if (!bodyRes.data || typeof bodyRes.data !== 'object' || Array.isArray(bodyRes.data)) {
      return jsonFn({ error: 'Payload de plano inválido.' }, 400);
    }
    const body = bodyRes.data as Record<string, unknown>;
    const expectedVersion =
      body.expectedVersion === null || body.expectedVersion === undefined
        ? null
        : Number(body.expectedVersion);
    if (expectedVersion !== null && (!Number.isInteger(expectedVersion) || expectedVersion < 1)) {
      return jsonFn({ error: 'expectedVersion inválido.' }, 400);
    }

    const planValidation = validatePlanPayload(body.plan);
    if (!planValidation.ok) {
      return jsonFn({ error: planValidation.message, code: planValidation.code }, 400);
    }
    const countSource: CountSource = body.countSource === 'confirmed' ? 'confirmed' : 'estimated';
    const nextPlan: PartyPlan = { ...planValidation.value, id: eventId };

    const outcome = await withUserTransaction(env, user.id, async (client) => {
      const evCheck = await client.query<{ id: string }>(
        'SELECT id FROM festi_events WHERE id = $1 LIMIT 1',
        [eventId],
      );
      if (!evCheck.rows[0]) {
        return { status: 'not_found' as const };
      }

      const existingPlanRes = await client.query<DbPlanRow>(
        `SELECT event_id, plan_snapshot, version, count_source
           FROM festi_event_plans
          WHERE event_id = $1
          LIMIT 1`,
        [eventId],
      );
      const existingPlan = existingPlanRes.rows[0];

      if (!existingPlan) {
        const ins = await client.query<{ version: number }>(
          `INSERT INTO festi_event_plans (
             event_id, owner_user_id, service_mode, adults, kids,
             count_source, target_budget_cents, version, plan_snapshot
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, 1, $8::jsonb)
           RETURNING version`,
          [
            eventId,
            user.id,
            nextPlan.serviceMode,
            nextPlan.adults,
            nextPlan.kids,
            countSource,
            nextPlan.targetBudgetCents,
            JSON.stringify(nextPlan),
          ],
        );
        await client.query(
          `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
           VALUES ($1, $2, 'plan_saved', $3::jsonb)`,
          [user.id, eventId, JSON.stringify({ version: 1, itemCount: nextPlan.items.length })],
        );
        return {
          status: 'ok' as const,
          plan: nextPlan,
          planVersion: Number(ins.rows[0]?.version ?? 1),
          countSource,
        };
      }

      if (expectedVersion === null || Number(existingPlan.version) !== expectedVersion) {
        return {
          status: 'conflict' as const,
          currentPlan: existingPlan.plan_snapshot,
          currentVersion: Number(existingPlan.version),
        };
      }

      const upd = await client.query<{ version: number }>(
        `UPDATE festi_event_plans
            SET service_mode = $2,
                adults = $3,
                kids = $4,
                count_source = $5,
                target_budget_cents = $6,
                version = version + 1,
                plan_snapshot = $7::jsonb
          WHERE event_id = $1 AND version = $8
          RETURNING version`,
        [
          eventId,
          nextPlan.serviceMode,
          nextPlan.adults,
          nextPlan.kids,
          countSource,
          nextPlan.targetBudgetCents,
          JSON.stringify(nextPlan),
          expectedVersion,
        ],
      );
      if (!upd.rows[0]) {
        return {
          status: 'conflict' as const,
          currentPlan: existingPlan.plan_snapshot,
          currentVersion: Number(existingPlan.version),
        };
      }
      const nextVersion = Number(upd.rows[0].version);
      await client.query(
        `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
         VALUES ($1, $2, 'plan_saved', $3::jsonb)`,
        [
          user.id,
          eventId,
          JSON.stringify({ version: nextVersion, itemCount: nextPlan.items.length }),
        ],
      );
      return { status: 'ok' as const, plan: nextPlan, planVersion: nextVersion, countSource };
    });

    if (outcome.status === 'not_found') return jsonFn({ error: 'Evento não encontrado.' }, 404);
    if (outcome.status === 'conflict') {
      return jsonFn(
        {
          error:
            'O planejamento foi atualizado em outra aba ou dispositivo. Compare antes de salvar.',
          code: 'VERSION_CONFLICT',
          currentPlan: outcome.currentPlan,
          currentVersion: outcome.currentVersion,
        },
        409,
      );
    }
    return jsonFn({
      plan: outcome.plan,
      planVersion: outcome.planVersion,
      countSource: outcome.countSource,
    });
  }

  // DELETE /api/v1/events/:id
  if (eventMatch && method === 'DELETE') {
    const csrfErr = assertSameOrigin(request, requestUrl, jsonFn);
    if (csrfErr) return csrfErr;

    const deleted = await withUserTransaction(env, user.id, async (client) => {
      const res = await client.query<{ id: string }>(
        'DELETE FROM festi_events WHERE id = $1 RETURNING id',
        [eventId],
      );
      return Boolean(res.rows[0]);
    });
    if (!deleted) {
      return jsonFn({ error: 'Evento não encontrado.' }, 404);
    }
    return jsonFn({ ok: true });
  }

  return jsonFn({ error: 'Método não permitido.' }, 405);
}
