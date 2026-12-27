import type { AuthUser } from '../src/domain/events/types';
import { createDefaultWeddingTasks } from '../src/domain/wedding/defaults';
import { validateWeddingPlanInput } from '../src/domain/wedding/validation';
import { assertSameOrigin, verifySession, type AuthEnv } from './auth';
import { hasDatabase, isUuid, withUserTransaction, type DbEnv } from './db';

export type WeddingEnv = AuthEnv & DbEnv;

type JsonFn = (
  payload: unknown,
  status?: number,
  extraHeaders?: Readonly<Record<string, string>>,
) => Response;

const MAX_JSON_BYTES = 131_072;

export async function handleWeddingRequest(
  request: Request,
  url: URL,
  env: WeddingEnv,
  jsonFn: JsonFn,
): Promise<Response | null> {
  const match = url.pathname.match(/^\/api\/v1\/events\/([^/]+)\/wedding$/);
  if (!match) return null;

  const eventId = match[1];
  if (!eventId || !isUuid(eventId)) return jsonFn({ error: 'Evento inválido.' }, 400);

  if (!env.ACCOUNT_SERVICE || !hasDatabase(env)) {
    return jsonFn({ error: 'Serviço de casamento indisponível.' }, 503);
  }
  const user: AuthUser | null = await verifySession(request, env);
  if (!user) return jsonFn({ error: 'Autenticação necessária.' }, 401);

  if (request.method !== 'GET') {
    const csrfError = assertSameOrigin(request, url, jsonFn);
    if (csrfError) return csrfError;
  }

  try {
    if (request.method === 'GET') {
      const data = await withUserTransaction(env, user.id, async (client) => {
        const evtRes = await client.query<{
          id: string;
          title: string;
          event_date: string | Date | null;
        }>('SELECT id, title, event_date FROM festi_events WHERE id = $1 LIMIT 1', [eventId]);
        const evt = evtRes.rows[0];
        if (!evt) return null;

        const wRes = await client.query<{
          ceremony_location: string;
          reception_location: string;
          estimated_guests: number | null;
          budget_cents: string | number | null;
          tasks: unknown;
          vendors: unknown;
          version: number;
        }>(
          `SELECT ceremony_location, reception_location, estimated_guests, budget_cents, tasks, vendors, version
           FROM festi_wedding_plans WHERE event_id = $1 LIMIT 1`,
          [eventId],
        );
        const w = wRes.rows[0];
        const eventDate =
          evt.event_date instanceof Date
            ? evt.event_date.toISOString().slice(0, 10)
            : evt.event_date
              ? String(evt.event_date).slice(0, 10)
              : null;
        return {
          wedding: w
            ? {
                eventId,
                title: evt.title,
                eventDate,
                ceremonyLocation: w.ceremony_location,
                receptionLocation: w.reception_location,
                estimatedGuests: w.estimated_guests,
                budgetCents: w.budget_cents !== null ? Number(w.budget_cents) : null,
                tasks: Array.isArray(w.tasks) ? w.tasks : createDefaultWeddingTasks(),
                vendors: Array.isArray(w.vendors) ? w.vendors : [],
                version: Number(w.version),
              }
            : null,
          eventDefaults: { title: evt.title, eventDate },
        };
      });
      if (!data) return jsonFn({ error: 'Evento não encontrado.' }, 404);
      return jsonFn(data);
    }

    if (request.method === 'PUT') {
      const raw = await request.text();
      if (new TextEncoder().encode(raw).byteLength > MAX_JSON_BYTES) {
        return jsonFn({ error: 'Payload excede o limite.' }, 413);
      }
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return jsonFn({ error: 'JSON inválido.' }, 400);
      }
      const val = validateWeddingPlanInput(parsed);
      if (!val.ok) return jsonFn({ error: val.message }, 422);
      const expectedVersion =
        typeof parsed.expectedVersion === 'number' ? parsed.expectedVersion : null;

      const res = await withUserTransaction(env, user.id, async (client) => {
        const evtRes = await client.query<{ id: string }>(
          'SELECT id FROM festi_events WHERE id = $1 LIMIT 1',
          [eventId],
        );
        if (!evtRes.rows[0]) return { status: 'not_found' as const };

        const cur = await client.query<{ version: number }>(
          'SELECT version FROM festi_wedding_plans WHERE event_id = $1 FOR UPDATE',
          [eventId],
        );
        const existing = cur.rows[0];
        if (existing && expectedVersion !== null && existing.version !== expectedVersion) {
          return { status: 'conflict' as const, currentVersion: existing.version };
        }

        let nextVersion = 1;
        if (!existing) {
          await client.query(
            `INSERT INTO festi_wedding_plans (
               event_id, owner_user_id, ceremony_location, reception_location,
               estimated_guests, budget_cents, tasks, vendors, version
             ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, 1)`,
            [
              eventId,
              user.id,
              val.value.ceremonyLocation,
              val.value.receptionLocation,
              val.value.estimatedGuests,
              val.value.budgetCents,
              JSON.stringify(val.value.tasks),
              JSON.stringify(val.value.vendors),
            ],
          );
        } else {
          const upd = await client.query<{ version: number }>(
            `UPDATE festi_wedding_plans
             SET ceremony_location = $2,
                 reception_location = $3,
                 estimated_guests = $4,
                 budget_cents = $5,
                 tasks = $6::jsonb,
                 vendors = $7::jsonb,
                 version = version + 1
             WHERE event_id = $1 RETURNING version`,
            [
              eventId,
              val.value.ceremonyLocation,
              val.value.receptionLocation,
              val.value.estimatedGuests,
              val.value.budgetCents,
              JSON.stringify(val.value.tasks),
              JSON.stringify(val.value.vendors),
            ],
          );
          nextVersion = upd.rows[0]?.version ?? existing.version + 1;
        }

        await client.query(
          `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
           VALUES ($1, $2, 'wedding_saved', '{}'::jsonb)`,
          [user.id, eventId],
        );

        return { status: 'ok' as const, version: nextVersion };
      });

      if (res.status === 'not_found') return jsonFn({ error: 'Evento não encontrado.' }, 404);
      if (res.status === 'conflict') {
        return jsonFn(
          {
            error: 'Conflito: versão mais recente encontrada.',
            currentVersion: res.currentVersion,
          },
          409,
        );
      }
      return jsonFn({ ok: true, version: res.version });
    }

    return jsonFn({ error: 'Método não permitido.' }, 405);
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'festi_wedding_error',
        path: url.pathname,
        code: err instanceof Error ? err.message : 'unknown',
      }),
    );
    return jsonFn({ error: 'Erro interno no planejador de casamento.' }, 500);
  }
}
