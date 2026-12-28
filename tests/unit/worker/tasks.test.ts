import { describe, expect, it } from 'vitest';
import type { QueryableClient } from '../../../worker/db';
import worker, { type FestiEnv } from '../../../worker/index';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const EVENT_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SESS_A = 'sess_a_'.padEnd(40, 'a');
const SESS_B = 'sess_b_'.padEnd(40, 'b');

function makeEnv() {
  const tasks = new Map<
    string,
    {
      id: string;
      event_id: string;
      owner_user_id: string;
      title: string;
      category: string;
      due_date: string | null;
      status: 'pending' | 'done';
      position: number;
      created_at: string;
      updated_at: string;
    }
  >();

  const makeClient = (uid: string | null): QueryableClient => ({
    query: async <R extends Record<string, unknown>>(
      sql: string,
      params: readonly unknown[] = [],
    ) => {
      const s = sql.trim();
      if (s.startsWith('SELECT id FROM festi_events') || s.startsWith('SELECT id, event_type')) {
        if (params[0] === EVENT_A && uid === USER_A) {
          return { rows: [{ id: EVENT_A, event_type: 'Churrasco' } as unknown as R] };
        }
        return { rows: [] };
      }
      if (s.startsWith('SELECT count(*)::int AS c FROM festi_event_tasks')) {
        const list = Array.from(tasks.values()).filter(
          (t) => t.event_id === params[0] && t.owner_user_id === uid,
        );
        return { rows: [{ c: list.length } as unknown as R] };
      }
      if (s.startsWith('SELECT COALESCE(MAX(position)')) {
        const list = Array.from(tasks.values()).filter(
          (t) => t.event_id === params[0] && t.owner_user_id === uid,
        );
        const maxPos = list.reduce((m, t) => Math.max(m, t.position), -1);
        return { rows: [{ next_pos: maxPos + 1 } as unknown as R] };
      }
      if (s.startsWith('SELECT id, event_id, title, category, due_date, status')) {
        const list = Array.from(tasks.values()).filter(
          (t) => t.event_id === params[0] && t.owner_user_id === uid,
        );
        return { rows: list as unknown as R[] };
      }
      if (s.startsWith('INSERT INTO festi_event_tasks')) {
        const id = crypto.randomUUID();
        const now = new Date().toISOString();
        const hasDueParam = params.length === 6;
        const row = {
          id,
          event_id: String(params[0]),
          owner_user_id: String(params[1]),
          title: String(params[2]),
          category: String(params[3]),
          due_date: hasDueParam ? (params[4] as string | null) : null,
          status: 'pending' as const,
          position: Number(hasDueParam ? params[5] : params[4]),
          created_at: now,
          updated_at: now,
        };
        tasks.set(id, row);
        return { rows: [row as unknown as R] };
      }
      if (s.startsWith('UPDATE festi_event_tasks')) {
        const t = tasks.get(String(params[1]));
        if (!t || t.event_id !== params[0] || t.owner_user_id !== uid) return { rows: [] };
        if (s.includes('status = $')) t.status = 'done';
        return { rows: [t as unknown as R] };
      }
      if (s.startsWith('DELETE FROM festi_event_tasks')) {
        const t = tasks.get(String(params[1]));
        if (!t || t.event_id !== params[0] || t.owner_user_id !== uid) return { rows: [] };
        tasks.delete(t.id);
        return { rows: [{ id: t.id } as unknown as R] };
      }
      return { rows: [], rowCount: 0 };
    },
  });

  const env: FestiEnv = {
    ASSETS: { fetch: async () => new Response('ok') },
    ACCOUNT_SERVICE: {
      fetch: async (_input, init) => {
        const body = init?.body ? (JSON.parse(String(init.body)) as { token?: string }) : {};
        const uid = body.token === SESS_A ? USER_A : body.token === SESS_B ? USER_B : null;
        if (!uid) return new Response(JSON.stringify({ authenticated: false }), { status: 401 });
        return new Response(
          JSON.stringify({
            authenticated: true,
            user: { id: uid, email: 'a@b.com', displayName: 'Ana' },
          }),
          { status: 200 },
        );
      },
    },
    __dbRunner: async (uid, fn) => fn(makeClient(uid)),
  };
  return env;
}

describe('Worker API de Tarefas do Anfitrião (Fatia 6)', () => {
  it('bloqueia não autenticado (401), CSRF cross-origin (403) e payload inválido (422)', async () => {
    const env = makeEnv();

    const unauth = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/tasks`),
      env,
    );
    expect(unauth.status).toBe(401);

    const csrf = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/tasks`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://evil.example',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
        body: JSON.stringify({ title: 'Teste' }),
      }),
      env,
    );
    expect(csrf.status).toBe(403);

    const bad = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/tasks`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
        body: JSON.stringify({ title: '   ' }),
      }),
      env,
    );
    expect(bad.status).toBe(422);
  });

  it('permite seed único (409 no segundo), CRUD completo e isola outro usuário (404)', async () => {
    const env = makeEnv();

    const seed1 = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/tasks/seed`, {
        method: 'POST',
        headers: {
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
      }),
      env,
    );
    expect(seed1.status).toBe(201);
    const seedBody = (await seed1.json()) as {
      tasks: Array<{ id: string }>;
      summary: { total: number };
    };
    expect(seedBody.summary.total).toBeGreaterThanOrEqual(6);

    const seed2 = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/tasks/seed`, {
        method: 'POST',
        headers: {
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
      }),
      env,
    );
    expect(seed2.status).toBe(409);

    const idor = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/tasks`, {
        headers: { Cookie: `__Host-satortenet_session=${SESS_B}` },
      }),
      env,
    );
    expect(idor.status).toBe(404);

    const created = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/tasks`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
        body: JSON.stringify({
          title: 'Levar gelo extra',
          category: 'Dia da festa',
          dueDate: '2027-04-12',
        }),
      }),
      env,
    );
    expect(created.status).toBe(201);
    const taskId = ((await created.json()) as { task: { id: string } }).task.id;

    const patched = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/tasks/${taskId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
        body: JSON.stringify({ status: 'done' }),
      }),
      env,
    );
    expect(patched.status).toBe(200);
    expect(((await patched.json()) as { task: { status: string } }).task.status).toBe('done');

    const del = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/tasks/${taskId}`, {
        method: 'DELETE',
        headers: {
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
      }),
      env,
    );
    expect(del.status).toBe(200);
  });
});
