import { describe, expect, it } from 'vitest';
import type { QueryableClient } from '../../../worker/db';
import worker, { type FestiEnv } from '../../../worker/index';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const EVENT_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ITEM_1 = '20000000-0000-4000-8000-000000000001';
const SESS_A = 'sess_a_'.padEnd(40, 'a');
const SESS_B = 'sess_b_'.padEnd(40, 'b');

function makeEnv() {
  const lists = new Map<
    string,
    {
      eventId: string;
      owner: string;
      publicToken: string;
      tokenDigest: string;
      title: string;
      isActive: boolean;
    }
  >();
  const items = new Map<
    string,
    {
      id: string;
      eventId: string;
      owner: string;
      name: string;
      desiredQty: number;
      reservedQty: number;
    }
  >();
  const reservations = new Map<
    string,
    {
      id: string;
      itemId: string;
      eventId: string;
      cancelDigest: string;
      name: string;
      qty: number;
      status: 'active' | 'cancelled';
    }
  >();
  const wedding = new Map<string, { owner: string; version: number }>();

  const makeClient = (uid: string | null): QueryableClient => ({
    query: async <R extends Record<string, unknown>>(
      sql: string,
      params: readonly unknown[] = [],
    ) => {
      const s = sql.trim();
      if (s.includes('check_festi_public_rate_limit'))
        return { rows: [{ allowed: true } as unknown as R] };
      if (s.startsWith('SELECT id FROM festi_events') || s.startsWith('SELECT id, title')) {
        if (params[0] === EVENT_A && uid === USER_A)
          return {
            rows: [{ id: EVENT_A, title: 'Casamento', event_date: '2027-05-01' } as unknown as R],
          };
        return { rows: [] };
      }
      if (s.startsWith('SELECT event_id FROM festi_gift_lists')) {
        const l = lists.get(String(params[0]));
        return { rows: l && l.owner === uid ? ([{ event_id: l.eventId }] as unknown as R[]) : [] };
      }
      if (s.startsWith('INSERT INTO festi_gift_lists')) {
        const row = {
          event_id: String(params[0]),
          public_token: String(params[2]),
          title: String(params[4]),
          description: String(params[5]),
          is_active: Boolean(params[6]),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        lists.set(row.event_id, {
          eventId: row.event_id,
          owner: String(params[1]),
          publicToken: row.public_token,
          tokenDigest: String(params[3]),
          title: row.title,
          isActive: row.is_active,
        });
        return { rows: [row as unknown as R] };
      }
      if (s.startsWith('INSERT INTO festi_gift_items')) {
        const item = {
          id: ITEM_1,
          event_id: String(params[0]),
          name: String(params[2]),
          product_url: String(params[3]),
          notes: String(params[4]),
          desired_qty: Number(params[5]),
          reserved_qty: 0,
        };
        items.set(item.id, {
          id: item.id,
          eventId: item.event_id,
          owner: String(params[1]),
          name: item.name,
          desiredQty: item.desired_qty,
          reservedQty: 0,
        });
        return { rows: [item as unknown as R] };
      }
      if (s.includes('reserve_public_gift_item')) {
        const l = Array.from(lists.values()).find((x) => x.tokenDigest === params[0]);
        if (!l)
          return { rows: [{ data: { ok: false, errorCode: 'list_not_found' } } as unknown as R] };
        const it = items.get(String(params[1]));
        if (!it || it.eventId !== l.eventId)
          return { rows: [{ data: { ok: false, errorCode: 'item_not_found' } } as unknown as R] };
        const qty = Number(params[3]);
        if (it.reservedQty + qty > it.desiredQty) {
          return {
            rows: [
              {
                data: {
                  ok: false,
                  errorCode: 'insufficient_qty',
                  availableQty: Math.max(0, it.desiredQty - it.reservedQty),
                },
              } as unknown as R,
            ],
          };
        }
        it.reservedQty += qty;
        const id = crypto.randomUUID();
        reservations.set(id, {
          id,
          itemId: it.id,
          eventId: l.eventId,
          cancelDigest: String(params[4]),
          name: String(params[2]),
          qty,
          status: 'active',
        });
        return { rows: [{ data: { ok: true, itemName: it.name, qty } } as unknown as R] };
      }
      if (s.includes('cancel_public_gift_reservation')) {
        const l = Array.from(lists.values()).find((x) => x.tokenDigest === params[0]);
        const r = l
          ? Array.from(reservations.values()).find(
              (x) =>
                x.eventId === l.eventId && x.cancelDigest === params[1] && x.status === 'active',
            )
          : undefined;
        if (!r)
          return {
            rows: [{ data: { ok: false, errorCode: 'reservation_not_found' } } as unknown as R],
          };
        r.status = 'cancelled';
        const it = items.get(r.itemId);
        if (it) it.reservedQty = Math.max(0, it.reservedQty - r.qty);
        return { rows: [{ data: { ok: true, qty: r.qty } } as unknown as R] };
      }
      if (s.startsWith('SELECT version FROM festi_wedding_plans')) {
        const w = wedding.get(String(params[0]));
        return { rows: w && w.owner === uid ? ([{ version: w.version }] as unknown as R[]) : [] };
      }
      if (s.startsWith('INSERT INTO festi_wedding_plans')) {
        wedding.set(String(params[0]), { owner: String(params[1]), version: 1 });
        return { rows: [], rowCount: 1 };
      }
      if (s.startsWith('UPDATE festi_wedding_plans')) {
        const w = wedding.get(String(params[0]));
        if (!w || w.owner !== uid) return { rows: [] };
        w.version += 1;
        return { rows: [{ version: w.version } as unknown as R] };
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

describe('Worker API de Presentes e Casamento (Fatia 5)', () => {
  it('bloqueia URL insegura, previne reserva dupla da última unidade e libera no cancelamento', async () => {
    const env = makeEnv();

    const listRes = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/gifts`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
        body: JSON.stringify({ title: 'Lista Oficial' }),
      }),
      env,
    );
    expect(listRes.status).toBe(200);
    const listToken = ((await listRes.json()) as { giftList: { publicToken: string } }).giftList
      .publicToken;

    const badUrl = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/gifts/items`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
        body: JSON.stringify({ name: 'XSS', productUrl: 'javascript:alert(1)', desiredQty: 1 }),
      }),
      env,
    );
    expect(badUrl.status).toBe(422);

    const addRes = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/gifts/items`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
        body: JSON.stringify({
          name: 'Cafeteira',
          productUrl: 'https://loja.exemplo.com',
          desiredQty: 1,
        }),
      }),
      env,
    );
    expect(addRes.status).toBe(201);

    const [r1, r2] = await Promise.all([
      worker.fetch(
        new Request(`https://festi.satortenet.com/api/v1/public/gifts/${listToken}/reserve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ itemId: ITEM_1, reserverName: 'Maria', qty: 1 }),
        }),
        env,
      ),
      worker.fetch(
        new Request(`https://festi.satortenet.com/api/v1/public/gifts/${listToken}/reserve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ itemId: ITEM_1, reserverName: 'João', qty: 1 }),
        }),
        env,
      ),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);
    const okResp = r1.status === 201 ? r1 : r2;
    const cancelToken = ((await okResp.json()) as { cancelToken: string }).cancelToken;

    const cancelRes = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/public/gifts/${listToken}/cancel`, {
        method: 'POST',
        headers: { 'X-Festi-Gift-Cancel-Token': cancelToken },
      }),
      env,
    );
    expect(cancelRes.status).toBe(200);
  });

  it('protege casamento contra conflito de versão (409) e IDOR', async () => {
    const env = makeEnv();

    const idor = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/wedding`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_B}`,
        },
        body: JSON.stringify({ ceremonyLocation: 'Igreja' }),
      }),
      env,
    );
    expect(idor.status).toBe(404);

    const w1 = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/wedding`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
        body: JSON.stringify({ ceremonyLocation: 'Igreja', expectedVersion: null }),
      }),
      env,
    );
    expect(w1.status).toBe(200);

    const stale = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/wedding`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
        body: JSON.stringify({ ceremonyLocation: 'Praia', expectedVersion: 99 }),
      }),
      env,
    );
    expect(stale.status).toBe(409);
  });
});
