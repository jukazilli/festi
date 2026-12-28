import type { AuthUser } from '../src/domain/events/types';
import { getStarterTasksForEventType } from '../src/domain/tasks/templates';
import type { HostTask, HostTaskStatus } from '../src/domain/tasks/types';
import {
  summarizeHostTasks,
  validateCreateHostTask,
  validateUpdateHostTask,
} from '../src/domain/tasks/validation';
import { assertSameOrigin, verifySession, type AuthEnv } from './auth';
import { hasDatabase, isUuid, withUserTransaction, type DbEnv } from './db';

export type TasksEnv = AuthEnv & DbEnv;

type JsonFn = (
  payload: unknown,
  status?: number,
  extraHeaders?: Readonly<Record<string, string>>,
) => Response;

const MAX_JSON_BYTES = 16_384;

function toIsoDate(value: string | Date | null): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function toIsoTs(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

type TaskDbRow = {
  readonly id: string;
  readonly event_id: string;
  readonly title: string;
  readonly category: string;
  readonly due_date: string | Date | null;
  readonly status: HostTaskStatus;
  readonly position: number;
  readonly created_at: string | Date;
  readonly updated_at: string | Date;
};

function mapTaskRow(row: TaskDbRow): HostTask {
  return {
    id: row.id,
    eventId: row.event_id,
    title: row.title,
    category: row.category,
    dueDate: toIsoDate(row.due_date),
    status: row.status,
    position: Number(row.position),
    createdAt: toIsoTs(row.created_at),
    updatedAt: toIsoTs(row.updated_at),
  };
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
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, response: jsonFn({ error: 'JSON inválido.' }, 400) };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, response: jsonFn({ error: 'JSON inválido.' }, 400) };
  }
}

async function requireUser(
  request: Request,
  env: TasksEnv,
  jsonFn: JsonFn,
): Promise<{ user: AuthUser } | { response: Response }> {
  if (!env.ACCOUNT_SERVICE || !hasDatabase(env)) {
    return { response: jsonFn({ error: 'Serviço de tarefas indisponível.' }, 503) };
  }
  const user = await verifySession(request, env);
  if (!user) return { response: jsonFn({ error: 'Autenticação necessária.' }, 401) };
  return { user };
}

export async function handleHostTasksRequest(
  request: Request,
  url: URL,
  env: TasksEnv,
  jsonFn: JsonFn,
): Promise<Response | null> {
  const { pathname } = url;
  const { method } = request;

  const listMatch = pathname.match(/^\/api\/v1\/events\/([^/]+)\/tasks$/);
  const seedMatch = pathname.match(/^\/api\/v1\/events\/([^/]+)\/tasks\/seed$/);
  const itemMatch = pathname.match(/^\/api\/v1\/events\/([^/]+)\/tasks\/([^/]+)$/);

  if (!listMatch && !seedMatch && !itemMatch) return null;

  const eventId = listMatch?.[1] ?? seedMatch?.[1] ?? itemMatch?.[1];
  if (!eventId || !isUuid(eventId)) return jsonFn({ error: 'Evento inválido.' }, 400);

  const auth = await requireUser(request, env, jsonFn);
  if ('response' in auth) return auth.response;
  const { user } = auth;

  if (method !== 'GET') {
    const csrfError = assertSameOrigin(request, url, jsonFn);
    if (csrfError) return csrfError;
  }

  try {
    // GET /api/v1/events/:id/tasks
    if (listMatch && method === 'GET') {
      const data = await withUserTransaction(env, user.id, async (client) => {
        const evtRes = await client.query<{ id: string }>(
          'SELECT id FROM festi_events WHERE id = $1 LIMIT 1',
          [eventId],
        );
        if (!evtRes.rows[0]) return null;

        const rowsRes = await client.query<TaskDbRow>(
          `SELECT id, event_id, title, category, due_date, status, position, created_at, updated_at
           FROM festi_event_tasks
           WHERE event_id = $1
           ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, position ASC, created_at ASC`,
          [eventId],
        );
        const tasks = rowsRes.rows.map(mapTaskRow);
        return { tasks, summary: summarizeHostTasks(tasks) };
      });
      if (!data) return jsonFn({ error: 'Evento não encontrado.' }, 404);
      return jsonFn(data);
    }

    // POST /api/v1/events/:id/tasks
    if (listMatch && method === 'POST') {
      const body = await readJsonBody(request, jsonFn);
      if (!body.ok) return body.response;
      const val = validateCreateHostTask(body.data);
      if (!val.ok) return jsonFn({ error: val.message }, 422);

      const created = await withUserTransaction(env, user.id, async (client) => {
        const evtRes = await client.query<{ id: string }>(
          'SELECT id FROM festi_events WHERE id = $1 LIMIT 1',
          [eventId],
        );
        if (!evtRes.rows[0]) return null;

        const posRes = await client.query<{ next_pos: number }>(
          'SELECT COALESCE(MAX(position), -1)::int + 1 AS next_pos FROM festi_event_tasks WHERE event_id = $1',
          [eventId],
        );
        const nextPos = posRes.rows[0]?.next_pos ?? 0;

        const ins = await client.query<TaskDbRow>(
          `INSERT INTO festi_event_tasks (event_id, owner_user_id, title, category, due_date, status, position)
           VALUES ($1, $2, $3, $4, $5, 'pending', $6)
           RETURNING id, event_id, title, category, due_date, status, position, created_at, updated_at`,
          [eventId, user.id, val.value.title, val.value.category, val.value.dueDate, nextPos],
        );
        const row = ins.rows[0];
        if (!row) return null;

        await client.query(
          `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
           VALUES ($1, $2, 'task_created', '{}'::jsonb)`,
          [user.id, eventId],
        );
        return mapTaskRow(row);
      });
      if (!created) return jsonFn({ error: 'Evento não encontrado.' }, 404);
      return jsonFn({ task: created }, 201);
    }

    // POST /api/v1/events/:id/tasks/seed
    if (seedMatch && method === 'POST') {
      const outcome = await withUserTransaction(env, user.id, async (client) => {
        const evtRes = await client.query<{ id: string; event_type: string }>(
          'SELECT id, event_type FROM festi_events WHERE id = $1 LIMIT 1',
          [eventId],
        );
        const evt = evtRes.rows[0];
        if (!evt) return { kind: 'not_found' as const };

        const cntRes = await client.query<{ c: number }>(
          'SELECT count(*)::int AS c FROM festi_event_tasks WHERE event_id = $1',
          [eventId],
        );
        if ((cntRes.rows[0]?.c ?? 0) > 0) {
          return { kind: 'already_has_tasks' as const };
        }

        const templates = getStarterTasksForEventType(evt.event_type);
        const inserted: HostTask[] = [];
        for (let i = 0; i < templates.length; i += 1) {
          const tpl = templates[i];
          if (!tpl) continue;
          const ins = await client.query<TaskDbRow>(
            `INSERT INTO festi_event_tasks (event_id, owner_user_id, title, category, due_date, status, position)
             VALUES ($1, $2, $3, $4, NULL, 'pending', $5)
             RETURNING id, event_id, title, category, due_date, status, position, created_at, updated_at`,
            [eventId, user.id, tpl.title, tpl.category, i],
          );
          if (ins.rows[0]) inserted.push(mapTaskRow(ins.rows[0]));
        }

        await client.query(
          `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
           VALUES ($1, $2, 'tasks_seeded', jsonb_build_object('count', $3::int))`,
          [user.id, eventId, inserted.length],
        );

        return {
          kind: 'ok' as const,
          tasks: inserted,
          summary: summarizeHostTasks(inserted),
        };
      });

      if (outcome.kind === 'not_found') return jsonFn({ error: 'Evento não encontrado.' }, 404);
      if (outcome.kind === 'already_has_tasks') {
        return jsonFn(
          { error: 'Este evento já possui tarefas. Adicione novas tarefas manualmente.' },
          409,
        );
      }
      return jsonFn({ tasks: outcome.tasks, summary: outcome.summary }, 201);
    }

    // PATCH /api/v1/events/:id/tasks/:taskId
    if (itemMatch && method === 'PATCH') {
      const taskId = itemMatch[2];
      if (!taskId || !isUuid(taskId)) return jsonFn({ error: 'Tarefa inválida.' }, 400);

      const body = await readJsonBody(request, jsonFn);
      if (!body.ok) return body.response;
      const val = validateUpdateHostTask(body.data);
      if (!val.ok) return jsonFn({ error: val.message }, 422);

      const updated = await withUserTransaction(env, user.id, async (client) => {
        const sets: string[] = [];
        const params: unknown[] = [eventId, taskId];
        if (val.value.title !== undefined) {
          params.push(val.value.title);
          sets.push(`title = $${params.length}`);
        }
        if (val.value.category !== undefined) {
          params.push(val.value.category);
          sets.push(`category = $${params.length}`);
        }
        if (val.value.dueDate !== undefined) {
          params.push(val.value.dueDate);
          sets.push(`due_date = $${params.length}`);
        }
        if (val.value.status !== undefined) {
          params.push(val.value.status);
          sets.push(`status = $${params.length}`);
        }

        const res = await client.query<TaskDbRow>(
          `UPDATE festi_event_tasks
           SET ${sets.join(', ')}
           WHERE event_id = $1 AND id = $2
           RETURNING id, event_id, title, category, due_date, status, position, created_at, updated_at`,
          params,
        );
        const row = res.rows[0];
        if (!row) return null;

        await client.query(
          `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
           VALUES ($1, $2, 'task_updated', '{}'::jsonb)`,
          [user.id, eventId],
        );
        return mapTaskRow(row);
      });
      if (!updated) return jsonFn({ error: 'Tarefa não encontrada.' }, 404);
      return jsonFn({ task: updated });
    }

    // DELETE /api/v1/events/:id/tasks/:taskId
    if (itemMatch && method === 'DELETE') {
      const taskId = itemMatch[2];
      if (!taskId || !isUuid(taskId)) return jsonFn({ error: 'Tarefa inválida.' }, 400);

      const deleted = await withUserTransaction(env, user.id, async (client) => {
        const res = await client.query<{ id: string }>(
          'DELETE FROM festi_event_tasks WHERE event_id = $1 AND id = $2 RETURNING id',
          [eventId, taskId],
        );
        if (!res.rows[0]) return false;
        await client.query(
          `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
           VALUES ($1, $2, 'task_deleted', '{}'::jsonb)`,
          [user.id, eventId],
        );
        return true;
      });
      if (!deleted) return jsonFn({ error: 'Tarefa não encontrada.' }, 404);
      return jsonFn({ ok: true });
    }

    return jsonFn({ error: 'Método não permitido.' }, 405);
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'festi_tasks_error',
        path: pathname,
        code: err instanceof Error ? err.message : 'unknown',
      }),
    );
    return jsonFn({ error: 'Erro interno ao gerenciar tarefas.' }, 500);
  }
}
