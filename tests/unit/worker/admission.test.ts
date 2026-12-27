import { describe, expect, it } from 'vitest';
import type { CheckinOutcome } from '../../../src/domain/admission/types';
import { sha256Base64Url } from '../../../worker/auth';
import type { QueryableClient } from '../../../worker/db';
import worker, { type FestiEnv } from '../../../worker/index';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const EVENT_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const EVENT_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const GUEST_A = '10000000-0000-4000-8000-000000000001';
const SESS_A = 'sess_a_'.padEnd(40, 'a');
const SESS_B = 'sess_b_'.padEnd(40, 'b');

function makeAssets(): FestiEnv['ASSETS'] {
  return { fetch: async () => new Response('ok', { headers: { 'Content-Type': 'text/html' } }) };
}

function makeAccountService(): NonNullable<FestiEnv['ACCOUNT_SERVICE']> {
  const map: Record<string, string> = { [SESS_A]: USER_A, [SESS_B]: USER_B };
  return {
    fetch: async (_input, init) => {
      const body = init?.body ? (JSON.parse(String(init.body)) as { token?: string }) : {};
      const uid = map[body.token ?? ''];
      if (!uid) return new Response(JSON.stringify({ authenticated: false }), { status: 401 });
      return new Response(
        JSON.stringify({
          authenticated: true,
          user: { id: uid, email: `${uid}@example.com`, displayName: 'Host' },
        }),
        { status: 200 },
      );
    },
  };
}

function createAdmissionHarness() {
  const events = new Map([
    [EVENT_A, { owner: USER_A, enabled: false }],
    [EVENT_B, { owner: USER_B, enabled: true }],
  ]);
  const guests = new Map([
    [GUEST_A, { id: GUEST_A, eventId: EVENT_A, owner: USER_A, name: 'Ana', status: 'confirmed' }],
  ]);
  const creds: Array<{
    id: string;
    eventId: string;
    owner: string;
    guestId: string;
    publicToken: string;
    tokenDigest: string;
    status: 'active' | 'revoked';
    checkedInAt: string | null;
    checkedInBy: string | null;
  }> = [];
  const staffTokens = new Map<
    string,
    { id: string; eventId: string; owner: string; label: string; revokedAt: string | null }
  >();

  const makeClient = (uid: string | null): QueryableClient => ({
    query: async <R extends Record<string, unknown>>(
      sql: string,
      params: readonly unknown[] = [],
    ) => {
      const s = sql.trim();

      if (s.includes('check_festi_public_rate_limit')) {
        return { rows: [{ allowed: true } as unknown as R] };
      }
      if (s.startsWith('UPDATE festi_events SET access_control_enabled')) {
        const id = String(params[0]);
        const evt = events.get(id);
        if (!evt || evt.owner !== uid) return { rows: [], rowCount: 0 };
        evt.enabled = Boolean(params[1]);
        return { rows: [{ id } as unknown as R], rowCount: 1 };
      }
      if (s.startsWith('SELECT id FROM festi_events')) {
        const id = String(params[0]);
        const evt = events.get(id);
        if (!evt || evt.owner !== uid) return { rows: [], rowCount: 0 };
        return { rows: [{ id } as unknown as R], rowCount: 1 };
      }
      if (s.startsWith('SELECT fg.id') && s.includes('FROM festi_guests fg')) {
        const eventId = String(params[0]);
        const missing = Array.from(guests.values()).filter(
          (g) =>
            g.eventId === eventId &&
            g.owner === uid &&
            g.status === 'confirmed' &&
            !creds.some((c) => c.guestId === g.id && c.status === 'active'),
        );
        return { rows: missing.map((g) => ({ id: g.id })) as unknown as R[] };
      }
      if (s.startsWith('INSERT INTO festi_access_credentials')) {
        creds.push({
          id: crypto.randomUUID(),
          eventId: String(params[0]),
          owner: String(params[1]),
          guestId: String(params[2]),
          publicToken: String(params[3]),
          tokenDigest: String(params[4]),
          status: 'active',
          checkedInAt: null,
          checkedInBy: null,
        });
        return { rows: [], rowCount: 1 };
      }
      if (s.startsWith('SELECT id, status FROM festi_guests')) {
        const g = guests.get(String(params[1]));
        if (!g || g.eventId !== params[0] || g.owner !== uid) return { rows: [] };
        return { rows: [{ id: g.id, status: g.status } as unknown as R] };
      }
      if (s.startsWith('UPDATE festi_access_credentials') && s.includes("SET status = 'revoked'")) {
        for (const c of creds) {
          if (
            c.eventId === params[0] &&
            c.guestId === params[1] &&
            c.owner === uid &&
            c.status === 'active'
          ) {
            c.status = 'revoked';
          }
        }
        return { rows: [], rowCount: 1 };
      }
      if (s.startsWith('INSERT INTO festi_reception_tokens')) {
        const row = {
          id: crypto.randomUUID(),
          eventId: String(params[0]),
          owner: String(params[1]),
          label: String(params[2]),
          revokedAt: null,
        };
        staffTokens.set(String(params[3]), row);
        return {
          rows: [
            { id: row.id, label: row.label, created_at: new Date().toISOString() } as unknown as R,
          ],
        };
      }
      if (s.includes('atomic_festi_checkin')) {
        const eventId = String(params[0]);
        const digest = String(params[1]);
        const evt = events.get(eventId);
        if (!evt?.enabled) {
          return {
            rows: [
              {
                data: {
                  ok: false,
                  result: 'access_disabled',
                  message: 'Desativado',
                } satisfies CheckinOutcome,
              } as unknown as R,
            ],
          };
        }
        const c = creds.find((x) => x.tokenDigest === digest);
        if (!c)
          return {
            rows: [
              {
                data: {
                  ok: false,
                  result: 'invalid',
                  message: 'Inválido',
                } satisfies CheckinOutcome,
              } as unknown as R,
            ],
          };
        if (c.eventId !== eventId)
          return {
            rows: [
              {
                data: {
                  ok: false,
                  result: 'wrong_event',
                  message: 'Outro evento',
                } satisfies CheckinOutcome,
              } as unknown as R,
            ],
          };
        if (c.status !== 'active')
          return {
            rows: [
              {
                data: {
                  ok: false,
                  result: 'revoked',
                  message: 'Revogado',
                } satisfies CheckinOutcome,
              } as unknown as R,
            ],
          };
        if (c.checkedInAt)
          return {
            rows: [
              {
                data: {
                  ok: false,
                  result: 'already_used',
                  message: 'Já usado',
                  guestName: 'Ana',
                } satisfies CheckinOutcome,
              } as unknown as R,
            ],
          };
        c.checkedInAt = new Date().toISOString();
        c.checkedInBy = String(params[2]);
        return {
          rows: [
            {
              data: {
                ok: true,
                result: 'authorized',
                message: 'OK',
                guestName: 'Ana',
                guestId: c.guestId,
              } satisfies CheckinOutcome,
            } as unknown as R,
          ],
        };
      }
      if (s.includes('reception_checkin_by_token')) {
        const tok = staffTokens.get(String(params[0]));
        if (!tok || tok.revokedAt) {
          return {
            rows: [
              {
                data: {
                  ok: false,
                  result: 'invalid_staff',
                  message: 'Inválido',
                } satisfies CheckinOutcome,
              } as unknown as R,
            ],
          };
        }
        const c = creds.find((x) => x.tokenDigest === params[1]);
        if (!c)
          return {
            rows: [
              {
                data: {
                  ok: false,
                  result: 'invalid',
                  message: 'Inválido',
                } satisfies CheckinOutcome,
              } as unknown as R,
            ],
          };
        if (c.eventId !== tok.eventId)
          return {
            rows: [
              {
                data: {
                  ok: false,
                  result: 'wrong_event',
                  message: 'Outro evento',
                } satisfies CheckinOutcome,
              } as unknown as R,
            ],
          };
        if (c.checkedInAt)
          return {
            rows: [
              {
                data: {
                  ok: false,
                  result: 'already_used',
                  message: 'Já usado',
                } satisfies CheckinOutcome,
              } as unknown as R,
            ],
          };
        c.checkedInAt = new Date().toISOString();
        return {
          rows: [
            {
              data: { ok: true, result: 'authorized', message: 'OK' } satisfies CheckinOutcome,
            } as unknown as R,
          ],
        };
      }
      if (s.startsWith('SELECT id, checked_in_at FROM festi_access_credentials')) {
        const c = creds.find(
          (x) =>
            x.eventId === params[0] &&
            x.guestId === params[1] &&
            x.owner === uid &&
            x.status === 'active',
        );
        return { rows: c ? ([{ id: c.id, checked_in_at: c.checkedInAt }] as unknown as R[]) : [] };
      }
      if (s.startsWith('UPDATE festi_access_credentials SET checked_in_at = NULL')) {
        const c = creds.find((x) => x.id === params[0]);
        if (c) {
          c.checkedInAt = null;
          c.checkedInBy = null;
        }
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
  });

  const env: FestiEnv = {
    ASSETS: makeAssets(),
    ACCOUNT_SERVICE: makeAccountService(),
    __dbRunner: async (uid, fn) => fn(makeClient(uid)),
  };

  return { env, creds, staffTokens, sha256Base64Url };
}

describe('Worker API de Controle de Acesso QR (Fatia 4)', () => {
  it('ativa controle, impede entrada duplicada simultânea, reemite invalidando QR antigo e exige motivo no estorno', async () => {
    const { env, creds } = createAdmissionHarness();

    // Host B (IDOR) não pode ativar controle no evento A
    const idor = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/admission/toggle`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_B}`,
        },
        body: JSON.stringify({ enabled: true }),
      }),
      env,
    );
    expect(idor.status).toBe(404);

    // Host A ativa controle -> emite credencial para Ana
    const toggleRes = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/admission/toggle`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
        body: JSON.stringify({ enabled: true }),
      }),
      env,
    );
    expect(toggleRes.status).toBe(200);
    expect(creds).toHaveLength(1);
    const token1 = creds[0]?.publicToken ?? '';

    // Duas leituras simultâneas -> exatamente 1 autorizada (200) e 1 rejeitada (409)
    const [scan1, scan2] = await Promise.all([
      worker.fetch(
        new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/admission/checkin`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://festi.satortenet.com',
            Cookie: `__Host-satortenet_session=${SESS_A}`,
          },
          body: JSON.stringify({ token: token1 }),
        }),
        env,
      ),
      worker.fetch(
        new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/admission/checkin`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://festi.satortenet.com',
            Cookie: `__Host-satortenet_session=${SESS_A}`,
          },
          body: JSON.stringify({ token: token1 }),
        }),
        env,
      ),
    ]);
    const statuses = [scan1.status, scan2.status].sort();
    expect(statuses).toEqual([200, 409]);

    // Estorno sem motivo -> 422; com motivo -> 200
    const badUndo = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/admission/undo`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
        body: JSON.stringify({ guestId: GUEST_A, reason: 'x' }),
      }),
      env,
    );
    expect(badUndo.status).toBe(422);

    const goodUndo = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/admission/undo`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
        body: JSON.stringify({ guestId: GUEST_A, reason: 'Convidada precisou sair' }),
      }),
      env,
    );
    expect(goodUndo.status).toBe(200);

    // Reemitir -> QR anterior retorna 410 (revoked)
    const reissueRes = await worker.fetch(
      new Request(
        `https://festi.satortenet.com/api/v1/events/${EVENT_A}/admission/credentials/${GUEST_A}/reissue`,
        {
          method: 'POST',
          headers: {
            Origin: 'https://festi.satortenet.com',
            Cookie: `__Host-satortenet_session=${SESS_A}`,
          },
        },
      ),
      env,
    );
    expect(reissueRes.status).toBe(200);

    const oldScan = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/admission/checkin`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
        body: JSON.stringify({ token: token1 }),
      }),
      env,
    );
    expect(oldScan.status).toBe(410);
  });

  it('escopo de link de recepção rejeita token de outro evento', async () => {
    const { env, creds } = createAdmissionHarness();

    await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/admission/toggle`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
        body: JSON.stringify({ enabled: true }),
      }),
      env,
    );
    const tokenA = creds[0]?.publicToken ?? '';

    const linkRes = await worker.fetch(
      new Request(
        `https://festi.satortenet.com/api/v1/events/${EVENT_B}/admission/reception-links`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://festi.satortenet.com',
            Cookie: `__Host-satortenet_session=${SESS_B}`,
          },
          body: JSON.stringify({ label: 'Portaria B' }),
        },
      ),
      env,
    );
    const staffTokenB = ((await linkRes.json()) as { staffToken: string }).staffToken;

    const wrong = await worker.fetch(
      new Request('https://festi.satortenet.com/api/v1/reception/checkin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Festi-Reception-Token': staffTokenB,
        },
        body: JSON.stringify({ token: tokenA }),
      }),
      env,
    );
    expect(wrong.status).toBe(422);
    const body = (await wrong.json()) as { result: string };
    expect(body.result).toBe('wrong_event');
  });
});
