import { describe, expect, it } from 'vitest';
import { createEmptyPlan, createPlanItem } from '../../../src/domain/planning';
import {
  OIDC_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  sanitizeReturnTo,
  sha256Base64Url,
} from '../../../worker/auth';
import type { QueryableClient } from '../../../worker/db';
import worker, { type FestiEnv } from '../../../worker/index';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const TOKEN_A = 'tok_user_a_'.padEnd(40, 'a');
const TOKEN_B = 'tok_user_b_'.padEnd(40, 'b');

function makeAssets(): FestiEnv['ASSETS'] {
  return {
    fetch: async () =>
      new Response('<html>ok</html>', { headers: { 'Content-Type': 'text/html' } }),
  };
}

interface StoredEvent {
  id: string;
  owner_user_id: string;
  kind: 'party' | 'wedding';
  title: string;
  event_type: string;
  event_date: string | null;
  rsvp_deadline: string | null;
  timezone: string;
  location: string;
  estimated_adults: number;
  estimated_kids: number;
  access_control_enabled: boolean;
  status: 'active' | 'archived';
  version: number;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

interface StoredPlan {
  event_id: string;
  owner_user_id: string;
  service_mode: string;
  adults: number;
  kids: number;
  count_source: string;
  target_budget_cents: number | null;
  version: number;
  plan_snapshot: unknown;
}

/**
 * Harness de teste em memória que simula isolamento RLS por owner_user_id
 * e valida contratos de SQL/transação do Worker. Usado apenas em testes unitários.
 */
function createTestHarness() {
  const events: StoredEvent[] = [];
  const plans: StoredPlan[] = [];
  const auditLogs: Array<{ owner_user_id: string; event_id: string; action: string }> = [];
  const revokedTokens: string[] = [];
  let seq = 1;

  const accountService: NonNullable<FestiEnv['ACCOUNT_SERVICE']> = {
    fetch: async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, string>) : {};
      if (url.endsWith('/sessions/exchange')) {
        if (body.code === 'valid-code' && body.codeVerifier) {
          return new Response(JSON.stringify({ sessionToken: TOKEN_A, expiresIn: 3600 }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ error: 'invalid_code' }), { status: 400 });
      }
      if (url.endsWith('/sessions/verify')) {
        if (body.token === TOKEN_A) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              user: {
                id: USER_A,
                email: 'ana@example.com',
                displayName: 'Ana',
                emailVerified: true,
              },
            }),
            { status: 200 },
          );
        }
        if (body.token === TOKEN_B) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              user: {
                id: USER_B,
                email: 'beto@example.com',
                displayName: 'Beto',
                emailVerified: true,
              },
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ authenticated: false, user: null }), { status: 200 });
      }
      if (url.endsWith('/sessions/revoke')) {
        if (body.token) revokedTokens.push(body.token);
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    },
  };

  const dbRunner: NonNullable<FestiEnv['__dbRunner']> = async (userId, fn) => {
    const client: QueryableClient = {
      async query<R extends Record<string, unknown>>(sql: string, params: readonly unknown[] = []) {
        const q = sql.replace(/\s+/g, ' ').trim();

        if (q.includes('SELECT 1 AS ok')) {
          return { rows: [{ ok: 1, role_name: 'festi_app' } as unknown as R], rowCount: 1 };
        }
        // RLS enforcement: no rows for null userId
        if (!userId) {
          return { rows: [], rowCount: 0 };
        }

        if (
          q.startsWith('SELECT') &&
          q.includes('FROM festi_events e') &&
          q.includes('e.idempotency_key = $2')
        ) {
          const found = events.find(
            (e) => e.owner_user_id === userId && e.idempotency_key === params[1],
          );
          if (!found) return { rows: [], rowCount: 0 };
          const plan = plans.find((p) => p.event_id === found.id && p.owner_user_id === userId);
          return {
            rows: [{ ...found, plan_version: plan?.version ?? null } as unknown as R],
            rowCount: 1,
          };
        }

        if (
          q.startsWith('SELECT') &&
          q.includes('FROM festi_events e') &&
          q.includes('WHERE e.id = $1')
        ) {
          const found = events.find((e) => e.owner_user_id === userId && e.id === params[0]);
          if (!found) return { rows: [], rowCount: 0 };
          const plan = plans.find((p) => p.event_id === found.id && p.owner_user_id === userId);
          return {
            rows: [{ ...found, plan_version: plan?.version ?? null } as unknown as R],
            rowCount: 1,
          };
        }

        if (
          q.startsWith('SELECT') &&
          q.includes('FROM festi_events e') &&
          q.includes("WHERE e.status = 'active'")
        ) {
          const rows = events
            .filter((e) => e.owner_user_id === userId && e.status === 'active')
            .map((e) => ({
              ...e,
              plan_version:
                plans.find((p) => p.event_id === e.id && p.owner_user_id === userId)?.version ??
                null,
            }));
          return { rows: rows as unknown as R[], rowCount: rows.length };
        }

        if (q.startsWith('INSERT INTO festi_events')) {
          const id = `00000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`;
          const now = new Date().toISOString();
          const row: StoredEvent = {
            id,
            owner_user_id: String(params[0]),
            kind: params[1] as 'party' | 'wedding',
            title: String(params[2]),
            event_type: String(params[3]),
            event_date: (params[4] as string | null) ?? null,
            rsvp_deadline: (params[5] as string | null) ?? null,
            timezone: String(params[6]),
            location: String(params[7]),
            estimated_adults: Number(params[8]),
            estimated_kids: Number(params[9]),
            access_control_enabled: false,
            status: 'active',
            version: 1,
            idempotency_key: (params[10] as string | null) ?? null,
            created_at: now,
            updated_at: now,
          };
          events.push(row);
          return { rows: [{ ...row, plan_version: null } as unknown as R], rowCount: 1 };
        }

        if (q.startsWith('UPDATE festi_events')) {
          const found = events.find(
            (e) => e.id === params[0] && e.owner_user_id === userId && e.version === params[9],
          );
          if (!found) return { rows: [], rowCount: 0 };
          found.title = String(params[1]);
          found.event_type = String(params[2]);
          found.event_date = (params[3] as string | null) ?? null;
          found.rsvp_deadline = (params[4] as string | null) ?? null;
          found.location = String(params[5]);
          found.estimated_adults = Number(params[6]);
          found.estimated_kids = Number(params[7]);
          found.status = params[8] as 'active' | 'archived';
          found.version += 1;
          found.updated_at = new Date().toISOString();
          return {
            rows: [{ ...found, plan_version: params[10] ?? null } as unknown as R],
            rowCount: 1,
          };
        }

        if (q.startsWith('DELETE FROM festi_events')) {
          const idx = events.findIndex((e) => e.id === params[0] && e.owner_user_id === userId);
          if (idx === -1) return { rows: [], rowCount: 0 };
          events.splice(idx, 1);
          return { rows: [{ id: params[0] } as unknown as R], rowCount: 1 };
        }

        if (q.startsWith('SELECT id FROM festi_events')) {
          const found = events.find((e) => e.id === params[0] && e.owner_user_id === userId);
          return {
            rows: found ? ([{ id: found.id }] as unknown as R[]) : [],
            rowCount: found ? 1 : 0,
          };
        }

        if (
          q.startsWith(
            'SELECT event_id, plan_snapshot, version, count_source FROM festi_event_plans',
          )
        ) {
          const found = plans.find((p) => p.event_id === params[0] && p.owner_user_id === userId);
          return { rows: found ? ([found] as unknown as R[]) : [], rowCount: found ? 1 : 0 };
        }

        if (q.startsWith('INSERT INTO festi_event_plans')) {
          const row: StoredPlan = {
            event_id: String(params[0]),
            owner_user_id: String(params[1]),
            service_mode: String(params[2]),
            adults: Number(params[3]),
            kids: Number(params[4]),
            count_source: String(params[5] === 'confirmed' ? 'confirmed' : 'estimated'),
            target_budget_cents:
              typeof params[5] === 'number' || params[5] === null
                ? (params[5] as number | null)
                : null,
            version: 1,
            plan_snapshot: JSON.parse(String(params.length >= 8 ? params[7] : params[6])),
          };
          plans.push(row);
          return { rows: [{ version: 1 } as unknown as R], rowCount: 1 };
        }

        if (q.startsWith('UPDATE festi_event_plans')) {
          const found = plans.find(
            (p) =>
              p.event_id === params[0] && p.owner_user_id === userId && p.version === params[7],
          );
          if (!found) return { rows: [], rowCount: 0 };
          found.service_mode = String(params[1]);
          found.adults = Number(params[2]);
          found.kids = Number(params[3]);
          found.count_source = String(params[4]);
          found.target_budget_cents = (params[5] as number | null) ?? null;
          found.version += 1;
          found.plan_snapshot = JSON.parse(String(params[6]));
          return { rows: [{ version: found.version } as unknown as R], rowCount: 1 };
        }

        if (q.startsWith('INSERT INTO festi_event_audit_logs')) {
          const actionMatch = /VALUES \(\$1, \$2, '([^']+)'/.exec(q);
          auditLogs.push({
            owner_user_id: String(params[0]),
            event_id: String(params[1]),
            action: actionMatch?.[1] ?? 'unknown',
          });
          return { rows: [], rowCount: 1 };
        }

        throw new Error(`Query não simulada no harness de teste: ${q}`);
      },
    };
    return fn(client);
  };

  const env: FestiEnv = {
    ASSETS: makeAssets(),
    ACCOUNT_SERVICE: accountService,
    ACCOUNT_URL: 'https://account.satortenet.com',
    PRODUCT_ID: 'festi',
    __dbRunner: dbRunner,
  };

  return { env, events, plans, auditLogs, revokedTokens };
}

describe('Worker SSO OIDC/PKCE (SATORTENET_APP_CONTRACT)', () => {
  it('bloqueia open redirects em sanitizeReturnTo', () => {
    expect(sanitizeReturnTo('//evil.com')).toBe('/eventos');
    expect(sanitizeReturnTo('https://evil.com')).toBe('/eventos');
    expect(sanitizeReturnTo('/\\evil.com')).toBe('/eventos');
    expect(sanitizeReturnTo('/api/v1/events')).toBe('/eventos');
    expect(sanitizeReturnTo('/eventos?importDraft=1')).toBe('/eventos?importDraft=1');
  });

  it('gera challenge PKCE S256 e cookie host-only no login, valida state no callback e revoga no logout', async () => {
    const h = createTestHarness();
    const loginRes = await worker.fetch(
      new Request('https://festi.satortenet.com/api/v1/auth/sso/login?returnTo=/eventos'),
      h.env,
    );
    expect(loginRes.status).toBe(302);
    const loc = new URL(loginRes.headers.get('Location') ?? '');
    expect(loc.origin).toBe('https://account.satortenet.com');
    expect(loc.searchParams.get('client_id')).toBe('festi');
    const state = loc.searchParams.get('state') ?? '';
    const challenge = loc.searchParams.get('code_challenge') ?? '';
    const oidcCookie = loginRes.headers.get('Set-Cookie') ?? '';
    expect(oidcCookie).toContain(`${OIDC_COOKIE_NAME}=`);
    expect(oidcCookie).toContain('HttpOnly');
    expect(oidcCookie).toContain('Secure');
    expect(oidcCookie).not.toContain('Domain=');

    const cookieVal = oidcCookie.split(';')[0] ?? '';
    const parsed = JSON.parse(decodeURIComponent(cookieVal.split('=')[1] ?? '')) as {
      verifier: string;
      state: string;
    };
    expect(await sha256Base64Url(parsed.verifier)).toBe(challenge);

    // State divergente -> erro sem sessão
    const mismatchRes = await worker.fetch(
      new Request(
        'https://festi.satortenet.com/api/v1/auth/sso/callback?code=valid-code&state=errado',
        {
          headers: { Cookie: cookieVal },
        },
      ),
      h.env,
    );
    expect(mismatchRes.status).toBe(302);
    expect(mismatchRes.headers.get('Location')).toBe('/entrar?auth=state_mismatch');

    // Callback válido -> seta cookie __Host- host-only
    const cbRes = await worker.fetch(
      new Request(
        `https://festi.satortenet.com/api/v1/auth/sso/callback?code=valid-code&state=${encodeURIComponent(state)}`,
        { headers: { Cookie: cookieVal } },
      ),
      h.env,
    );
    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.get('Location')).toBe('/eventos');
    const setCookies = cbRes.headers.getSetCookie().join(' | ');
    expect(setCookies).toContain(`${SESSION_COOKIE_NAME}=${TOKEN_A}`);
    expect(setCookies).not.toContain('Domain=');

    // Logout exige CSRF same-origin e revoga sessão
    const csrfBlocked = await worker.fetch(
      new Request('https://festi.satortenet.com/api/v1/auth/logout', {
        method: 'POST',
        headers: {
          Origin: 'https://evil.example',
          Cookie: `${SESSION_COOKIE_NAME}=${TOKEN_A}`,
        },
      }),
      h.env,
    );
    expect(csrfBlocked.status).toBe(403);

    const logoutRes = await worker.fetch(
      new Request('https://festi.satortenet.com/api/v1/auth/logout', {
        method: 'POST',
        headers: {
          Origin: 'https://festi.satortenet.com',
          Cookie: `${SESSION_COOKIE_NAME}=${TOKEN_A}`,
        },
      }),
      h.env,
    );
    expect(logoutRes.status).toBe(200);
    expect(h.revokedTokens).toContain(TOKEN_A);
  });
});

describe('Worker API de eventos: autorização, IDOR, idempotência e concorrência', () => {
  it('rejeita acesso sem sessão (401) e CSRF cross-origin (403)', async () => {
    const h = createTestHarness();
    const unauth = await worker.fetch(
      new Request('https://festi.satortenet.com/api/v1/events'),
      h.env,
    );
    expect(unauth.status).toBe(401);

    const csrf = await worker.fetch(
      new Request('https://festi.satortenet.com/api/v1/events', {
        method: 'POST',
        headers: {
          Origin: 'https://atacante.example',
          'Content-Type': 'application/json',
          Cookie: `${SESSION_COOKIE_NAME}=${TOKEN_A}`,
        },
        body: JSON.stringify({ title: 'X' }),
      }),
      h.env,
    );
    expect(csrf.status).toBe(403);
  });

  it('cria evento com plano importado (idempotente), isola Usuário A vs B e detecta 409 Conflict', async () => {
    const h = createTestHarness();
    const initialPlan = {
      ...createEmptyPlan({ title: 'Festa da Ana', adults: 20, kids: 5 }),
      items: [
        createPlanItem({ id: 'i1', name: 'Coxinha', category: 'Salgados fritos', unit: 'un' }),
      ],
    };

    const createReq = () =>
      new Request('https://festi.satortenet.com/api/v1/events', {
        method: 'POST',
        headers: {
          Origin: 'https://festi.satortenet.com',
          'Content-Type': 'application/json',
          Cookie: `${SESSION_COOKIE_NAME}=${TOKEN_A}`,
        },
        body: JSON.stringify({
          title: 'Festa da Ana',
          eventType: 'Aniversário',
          eventDate: '2027-03-10',
          rsvpDeadline: '2027-03-05',
          location: 'Salão',
          estimatedAdults: 20,
          estimatedKids: 5,
          idempotencyKey: 'idem-ana-1',
          initialPlan,
        }),
      });

    const created = await worker.fetch(createReq(), h.env);
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as {
      event: { id: string; version: number; hasPlan: boolean };
    };
    expect(createdBody.event.hasPlan).toBe(true);
    const eventId = createdBody.event.id;

    // Repetição idempotente retorna 200 sem duplicar
    const dup = await worker.fetch(createReq(), h.env);
    expect(dup.status).toBe(200);
    expect(h.events.length).toBe(1);

    // Usuário B não consegue ler, editar nem excluir evento de A (IDOR bloqueado)
    const idorGet = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${eventId}`, {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${TOKEN_B}` },
      }),
      h.env,
    );
    expect(idorGet.status).toBe(404);

    const idorDel = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${eventId}`, {
        method: 'DELETE',
        headers: {
          Origin: 'https://festi.satortenet.com',
          Cookie: `${SESSION_COOKIE_NAME}=${TOKEN_B}`,
        },
      }),
      h.env,
    );
    expect(idorDel.status).toBe(404);

    // Salvamento do plano v1 -> v2 e conflito 409 com expectedVersion desatualizado
    const putOk = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${eventId}/plan`, {
        method: 'PUT',
        headers: {
          Origin: 'https://festi.satortenet.com',
          'Content-Type': 'application/json',
          Cookie: `${SESSION_COOKIE_NAME}=${TOKEN_A}`,
        },
        body: JSON.stringify({
          expectedVersion: 1,
          countSource: 'estimated',
          plan: { ...initialPlan, id: eventId, adults: 22 },
        }),
      }),
      h.env,
    );
    expect(putOk.status).toBe(200);
    expect(((await putOk.json()) as { planVersion: number }).planVersion).toBe(2);

    const putConflict = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${eventId}/plan`, {
        method: 'PUT',
        headers: {
          Origin: 'https://festi.satortenet.com',
          'Content-Type': 'application/json',
          Cookie: `${SESSION_COOKIE_NAME}=${TOKEN_A}`,
        },
        body: JSON.stringify({
          expectedVersion: 1,
          countSource: 'estimated',
          plan: { ...initialPlan, id: eventId, adults: 30 },
        }),
      }),
      h.env,
    );
    expect(putConflict.status).toBe(409);

    // Auditoria contém apenas eventos sanitizados (sem PII)
    expect(h.auditLogs.map((l) => l.action)).toEqual([
      'event_created',
      'plan_imported',
      'plan_saved',
    ]);
  });
});
