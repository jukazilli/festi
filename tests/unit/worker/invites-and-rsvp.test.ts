import { describe, expect, it } from 'vitest';
import type { PublicInviteView, RsvpGroupMember } from '../../../src/domain/invites/types';
import { sha256Base64Url } from '../../../worker/auth';
import type { QueryableClient } from '../../../worker/db';
import worker, { type FestiEnv } from '../../../worker/index';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const EVENT_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SESS_A = 'sess_a_'.padEnd(40, 'a');
const SESS_B = 'sess_b_'.padEnd(40, 'b');

function makeMockAssets(): FestiEnv['ASSETS'] {
  return {
    fetch: async () => new Response('ok', { headers: { 'Content-Type': 'text/html' } }),
  };
}

function makeAccountService(
  sessionMap: Record<string, string>,
): NonNullable<FestiEnv['ACCOUNT_SERVICE']> {
  return {
    fetch: async (input, init) => {
      const url = new URL(
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      );
      if (url.pathname === '/api/v1/internal/sessions/verify') {
        const body = init?.body ? (JSON.parse(String(init.body)) as { token?: string }) : {};
        const token = body.token ?? '';
        const uid = sessionMap[token];
        if (!uid) {
          return new Response(JSON.stringify({ authenticated: false }), { status: 401 });
        }
        return new Response(
          JSON.stringify({
            authenticated: true,
            user: { id: uid, email: `${uid}@example.com`, name: 'Organizador' },
          }),
          { status: 200 },
        );
      }
      return new Response('not found', { status: 404 });
    },
  };
}

interface StoredInvite {
  event_id: string;
  owner_user_id: string;
  public_token: string;
  token_digest: string;
  title: string;
  message: string;
  location: string;
  event_date: string | null;
  rsvp_deadline: string | null;
  rsvp_closed: boolean;
  theme: 'party' | 'romance' | 'nature' | 'night' | 'photo';
  max_guests_per_group: number;
  version: number;
  created_at: string;
  updated_at: string;
}

interface StoredGroup {
  id: string;
  event_id: string;
  owner_user_id: string;
  manage_token_digest: string;
  idempotency_key: string | null;
}

interface StoredGuest {
  id: string;
  event_id: string;
  owner_user_id: string;
  group_id: string | null;
  name: string;
  age_group: 'adult' | 'kid' | 'unknown';
  status: 'pending' | 'confirmed' | 'declined';
  source: 'host' | 'rsvp';
  created_at: string;
  updated_at: string;
}

function createInMemoryInviteEnv(options: { readonly rateLimitMax?: number } = {}) {
  const invites = new Map<string, StoredInvite>();
  const groups = new Map<string, StoredGroup>();
  const guests = new Map<string, StoredGuest>();
  const rateCounts = new Map<string, number>();
  const eventOwners = new Map<
    string,
    { owner: string; timezone: string; status: 'active' | 'archived' }
  >([[EVENT_A, { owner: USER_A, timezone: 'America/Sao_Paulo', status: 'active' }]]);

  const makeClient = (userId: string | null): QueryableClient => ({
    query: async <R extends Record<string, unknown>>(
      sql: string,
      params: readonly unknown[] = [],
    ) => {
      const s = sql.trim();

      if (s.includes('check_festi_public_rate_limit')) {
        const key = String(params[0]);
        const limit = options.rateLimitMax ?? Number(params[1]);
        const next = (rateCounts.get(key) ?? 0) + 1;
        rateCounts.set(key, next);
        return { rows: [{ allowed: next <= limit } as unknown as R], rowCount: 1 };
      }

      if (s.includes('resolve_public_invite')) {
        const digest = String(params[0]);
        const inv = Array.from(invites.values()).find((i) => i.token_digest === digest);
        if (!inv) return { rows: [{ data: null } as unknown as R], rowCount: 1 };
        const evt = eventOwners.get(inv.event_id);
        const closedReason =
          evt?.status === 'archived'
            ? 'event_archived'
            : inv.rsvp_closed
              ? 'manual'
              : inv.rsvp_deadline && inv.rsvp_deadline < '2026-12-27'
                ? 'deadline_passed'
                : null;
        const view: PublicInviteView = {
          title: inv.title,
          message: inv.message,
          location: inv.location,
          eventDate: inv.event_date,
          rsvpDeadline: inv.rsvp_deadline,
          rsvpClosed: inv.rsvp_closed,
          theme: inv.theme,
          maxGuestsPerGroup: inv.max_guests_per_group,
          timezone: evt?.timezone ?? 'America/Sao_Paulo',
          eventType: 'Aniversário',
          isOpen: closedReason === null,
          closedReason,
        };
        return { rows: [{ data: view } as unknown as R], rowCount: 1 };
      }

      if (s.includes('resolve_rsvp_group')) {
        const invDigest = String(params[0]);
        const grpDigest = String(params[1]);
        const inv = Array.from(invites.values()).find((i) => i.token_digest === invDigest);
        if (!inv) return { rows: [{ data: null } as unknown as R], rowCount: 1 };
        const grp = Array.from(groups.values()).find(
          (g) => g.event_id === inv.event_id && g.manage_token_digest === grpDigest,
        );
        if (!grp) return { rows: [{ data: null } as unknown as R], rowCount: 1 };
        const members: RsvpGroupMember[] = Array.from(guests.values())
          .filter((g) => g.group_id === grp.id)
          .map((g) => ({
            id: g.id,
            name: g.name,
            ageGroup: g.age_group === 'kid' ? 'kid' : 'adult',
            status: g.status === 'declined' ? 'declined' : 'confirmed',
          }));
        return { rows: [{ data: members } as unknown as R], rowCount: 1 };
      }

      if (s.includes('submit_public_rsvp')) {
        const invDigest = String(params[0]);
        const manageIn = params[1] ? String(params[1]) : null;
        const newManage = params[2] ? String(params[2]) : null;
        const idemKey = params[3] ? String(params[3]) : null;
        const incoming = JSON.parse(String(params[4])) as Array<{
          name: string;
          ageGroup: 'adult' | 'kid';
          status: 'confirmed' | 'declined';
        }>;
        const inv = Array.from(invites.values()).find((i) => i.token_digest === invDigest);
        if (!inv) {
          return { rows: [{ data: { ok: false, errorCode: 'invite_not_found' } } as unknown as R] };
        }
        if (inv.rsvp_closed) {
          return {
            rows: [
              { data: { ok: false, errorCode: 'rsvp_closed', reason: 'manual' } } as unknown as R,
            ],
          };
        }
        if (inv.rsvp_deadline && inv.rsvp_deadline < '2026-12-27') {
          return {
            rows: [
              {
                data: { ok: false, errorCode: 'rsvp_closed', reason: 'deadline_passed' },
              } as unknown as R,
            ],
          };
        }
        if (incoming.length < 1 || incoming.length > inv.max_guests_per_group) {
          return {
            rows: [{ data: { ok: false, errorCode: 'guest_limit_exceeded' } } as unknown as R],
          };
        }

        let targetGroup: StoredGroup | undefined;
        let created = false;
        if (manageIn) {
          targetGroup = Array.from(groups.values()).find(
            (g) => g.event_id === inv.event_id && g.manage_token_digest === manageIn,
          );
          if (!targetGroup) {
            return {
              rows: [{ data: { ok: false, errorCode: 'group_not_found' } } as unknown as R],
            };
          }
          for (const [gid, g] of guests.entries()) {
            if (g.group_id === targetGroup.id) guests.delete(gid);
          }
        } else {
          if (idemKey) {
            targetGroup = Array.from(groups.values()).find(
              (g) => g.event_id === inv.event_id && g.idempotency_key === idemKey,
            );
          }
          if (!targetGroup) {
            targetGroup = {
              id: crypto.randomUUID(),
              event_id: inv.event_id,
              owner_user_id: inv.owner_user_id,
              manage_token_digest: newManage ?? '',
              idempotency_key: idemKey,
            };
            groups.set(targetGroup.id, targetGroup);
            created = true;
          }
        }

        const nowIso = new Date().toISOString();
        if (created || manageIn) {
          for (const m of incoming) {
            const id = crypto.randomUUID();
            guests.set(id, {
              id,
              event_id: inv.event_id,
              owner_user_id: inv.owner_user_id,
              group_id: targetGroup.id,
              name: m.name,
              age_group: m.ageGroup,
              status: m.status,
              source: 'rsvp',
              created_at: nowIso,
              updated_at: nowIso,
            });
          }
        }

        const members = Array.from(guests.values())
          .filter((g) => g.group_id === targetGroup?.id)
          .map((g) => ({
            id: g.id,
            name: g.name,
            ageGroup: g.age_group,
            status: g.status,
          }));
        return {
          rows: [{ data: { ok: true, created, replayed: false, members } } as unknown as R],
        };
      }

      if (
        s.startsWith('SELECT id, timezone FROM festi_events') ||
        s.startsWith('SELECT id FROM festi_events')
      ) {
        const id = String(params[0]);
        const evt = eventOwners.get(id);
        if (!evt || evt.owner !== userId) return { rows: [], rowCount: 0 };
        return { rows: [{ id, timezone: evt.timezone } as unknown as R], rowCount: 1 };
      }

      if (s.startsWith('SELECT event_id, version FROM festi_invites')) {
        const id = String(params[0]);
        const inv = invites.get(id);
        if (!inv || inv.owner_user_id !== userId) return { rows: [], rowCount: 0 };
        return {
          rows: [{ event_id: inv.event_id, version: inv.version } as unknown as R],
          rowCount: 1,
        };
      }

      if (s.startsWith('INSERT INTO festi_invites')) {
        const nowIso = new Date().toISOString();
        const row: StoredInvite = {
          event_id: String(params[0]),
          owner_user_id: String(params[1]),
          public_token: String(params[2]),
          token_digest: String(params[3]),
          title: String(params[4]),
          message: String(params[5]),
          location: String(params[6]),
          event_date: (params[7] as string | null) ?? null,
          rsvp_deadline: (params[8] as string | null) ?? null,
          rsvp_closed: Boolean(params[9]),
          theme: params[10] as StoredInvite['theme'],
          max_guests_per_group: Number(params[11]),
          version: 1,
          created_at: nowIso,
          updated_at: nowIso,
        };
        invites.set(row.event_id, row);
        return { rows: [row as unknown as R], rowCount: 1 };
      }

      if (s.startsWith('UPDATE festi_invites') && s.includes('public_token = $2')) {
        const id = String(params[0]);
        const inv = invites.get(id);
        if (!inv || inv.owner_user_id !== userId) return { rows: [], rowCount: 0 };
        inv.public_token = String(params[1]);
        inv.token_digest = String(params[2]);
        inv.version += 1;
        return { rows: [inv as unknown as R], rowCount: 1 };
      }

      if (s.startsWith('UPDATE festi_invites')) {
        const id = String(params[0]);
        const inv = invites.get(id);
        if (!inv || inv.owner_user_id !== userId) return { rows: [], rowCount: 0 };
        inv.title = String(params[1]);
        inv.message = String(params[2]);
        inv.location = String(params[3]);
        inv.event_date = (params[4] as string | null) ?? null;
        inv.rsvp_deadline = (params[5] as string | null) ?? null;
        inv.rsvp_closed = Boolean(params[6]);
        inv.theme = params[7] as StoredInvite['theme'];
        inv.max_guests_per_group = Number(params[8]);
        inv.version += 1;
        return { rows: [inv as unknown as R], rowCount: 1 };
      }

      if (s.startsWith('SELECT id, event_id, group_id, name, age_group')) {
        const evtId = String(params[0]);
        const rows = Array.from(guests.values()).filter(
          (g) => g.event_id === evtId && g.owner_user_id === userId,
        );
        return { rows: rows as unknown as R[], rowCount: rows.length };
      }

      if (s.includes('INSERT INTO festi_event_audit_logs')) {
        return { rows: [], rowCount: 1 };
      }

      if (s.includes('claim_rsvp_participation')) {
        const invDigest = String(params[0]);
        const manDigest = String(params[1]);
        const claimUid = String(params[2]);
        const inv = Array.from(invites.values()).find((i) => i.token_digest === invDigest);
        const grp = inv
          ? Array.from(groups.values()).find(
              (g) => g.event_id === inv.event_id && g.manage_token_digest === manDigest,
            )
          : undefined;
        if (!grp) {
          return { rows: [{ data: { ok: false, errorCode: 'not_found' } } as unknown as R] };
        }
        const withOwner = grp as StoredGroup & { participant_user_id?: string | null };
        if (withOwner.participant_user_id && withOwner.participant_user_id !== claimUid) {
          return { rows: [{ data: { ok: false, errorCode: 'already_claimed' } } as unknown as R] };
        }
        withOwner.participant_user_id = claimUid;
        return { rows: [{ data: { ok: true, groupId: grp.id } } as unknown as R] };
      }

      if (s.includes('list_user_participations')) {
        const reqUid = String(params[0]);
        const list = Array.from(groups.values())
          .filter(
            (g) =>
              (g as StoredGroup & { participant_user_id?: string | null }).participant_user_id ===
              reqUid,
          )
          .map((g) => ({
            groupId: g.id,
            eventTitle: invites.get(g.event_id)?.title ?? 'Evento',
            eventDate: invites.get(g.event_id)?.event_date ?? null,
            location: invites.get(g.event_id)?.location ?? '',
            eventType: 'Aniversário',
            accessControlEnabled: false,
            invitePublicToken: invites.get(g.event_id)?.public_token ?? null,
            members: Array.from(guests.values())
              .filter((gu) => gu.group_id === g.id)
              .map((gu) => ({
                id: gu.id,
                name: gu.name,
                ageGroup: gu.age_group === 'kid' ? 'kid' : 'adult',
                status: gu.status === 'declined' ? 'declined' : 'confirmed',
              })),
            passes: [],
          }));
        return { rows: [{ data: list } as unknown as R] };
      }

      return { rows: [], rowCount: 0 };
    },
  });

  const env: FestiEnv = {
    ASSETS: makeMockAssets(),
    ACCOUNT_SERVICE: makeAccountService({ [SESS_A]: USER_A, [SESS_B]: USER_B }),
    __dbRunner: async (uid, fn) => fn(makeClient(uid)),
  };

  return { env, invites, groups, guests, sha256Base64Url };
}

describe('Worker API de Convites e RSVP (Fatia 3)', () => {
  it('isola convite do host, permite RSVP anônimo com recibo privado e revoga link após rotação', async () => {
    const { env } = createInMemoryInviteEnv();

    // Host A cria convite
    const createRes = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/invite`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
        body: JSON.stringify({
          title: 'Festa da Lia',
          message: 'Venha comemorar!',
          location: 'Salão Lilás',
          eventDate: '2027-02-20',
          rsvpDeadline: '2027-02-15',
          theme: 'party',
          maxGuestsPerGroup: 3,
        }),
      }),
      env,
    );
    expect(createRes.status).toBe(200);
    const created = (await createRes.json()) as { invite: { publicToken: string } };
    const token1 = created.invite.publicToken;
    expect(token1.length).toBeGreaterThanOrEqual(24);

    // Host B (IDOR) não consegue ler convidados de Host A
    const idorRes = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/guests`, {
        headers: { Cookie: `__Host-satortenet_session=${SESS_B}` },
      }),
      env,
    );
    expect(idorRes.status).toBe(404);

    // Convidado 1 envia RSVP sem login
    const rsvp1 = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/public/invites/${token1}/rsvp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          members: [
            { name: 'Maria Souza', ageGroup: 'adult', status: 'confirmed' },
            { name: 'Pedro Souza', ageGroup: 'kid', status: 'confirmed' },
          ],
        }),
      }),
      env,
    );
    expect(rsvp1.status).toBe(201);
    const rsvp1Body = (await rsvp1.json()) as {
      ok: boolean;
      manageToken: string;
      members: RsvpGroupMember[];
    };
    expect(rsvp1Body.manageToken).toBeTruthy();
    expect(rsvp1Body.members).toHaveLength(2);

    // Convidado 2 com homônimo em OUTRO grupo é permitido!
    const rsvp2 = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/public/invites/${token1}/rsvp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          members: [{ name: 'Maria Souza', ageGroup: 'adult', status: 'confirmed' }],
        }),
      }),
      env,
    );
    expect(rsvp2.status).toBe(201);

    // GET público sem group token NÃO expõe nomes de outros convidados nem owner_user_id
    const pubGet = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/public/invites/${token1}`),
      env,
    );
    expect(pubGet.status).toBe(200);
    const pubText = await pubGet.text();
    expect(pubText).not.toContain('Maria Souza');
    expect(pubText).not.toContain(USER_A);

    // GET público COM recibo do grupo 1 retorna APENAS os 2 membros do grupo 1
    const pubGetOwn = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/public/invites/${token1}`, {
        headers: { 'X-Festi-Group-Token': rsvp1Body.manageToken },
      }),
      env,
    );
    const pubOwnJson = (await pubGetOwn.json()) as { ownGroup: RsvpGroupMember[] };
    expect(pubOwnJson.ownGroup).toHaveLength(2);

    // Acima do limite do convite -> 422
    const overLimit = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/public/invites/${token1}/rsvp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          members: [
            { name: 'U1', ageGroup: 'adult', status: 'confirmed' },
            { name: 'U2', ageGroup: 'adult', status: 'confirmed' },
            { name: 'U3', ageGroup: 'adult', status: 'confirmed' },
            { name: 'U4', ageGroup: 'adult', status: 'confirmed' },
          ],
        }),
      }),
      env,
    );
    expect(overLimit.status).toBe(422);

    // Host A rotaciona o token -> token anterior retorna 404 imediatamente
    const rotateRes = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/invite/rotate-token`, {
        method: 'POST',
        headers: {
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
      }),
      env,
    );
    expect(rotateRes.status).toBe(200);
    const oldGet = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/public/invites/${token1}`),
      env,
    );
    expect(oldGet.status).toBe(404);
  });

  it('retorna 409 quando RSVP encerrado manualmente e 429 quando rate limit excedido', async () => {
    const { env } = createInMemoryInviteEnv({ rateLimitMax: 2 });

    const createRes = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/invite`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
        body: JSON.stringify({
          title: 'Festa Encerrada',
          rsvpClosed: true,
          theme: 'night',
          maxGuestsPerGroup: 4,
        }),
      }),
      env,
    );
    const token = ((await createRes.json()) as { invite: { publicToken: string } }).invite
      .publicToken;

    const r1 = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/public/invites/${token}/rsvp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.2.3.4' },
        body: JSON.stringify({
          members: [{ name: 'João', ageGroup: 'adult', status: 'confirmed' }],
        }),
      }),
      env,
    );
    expect(r1.status).toBe(409);

    await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/public/invites/${token}/rsvp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.2.3.4' },
        body: JSON.stringify({
          members: [{ name: 'João', ageGroup: 'adult', status: 'confirmed' }],
        }),
      }),
      env,
    );
    const r3 = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/public/invites/${token}/rsvp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.2.3.4' },
        body: JSON.stringify({
          members: [{ name: 'João', ageGroup: 'adult', status: 'confirmed' }],
        }),
      }),
      env,
    );
    expect(r3.status).toBe(429);
  });

  it('vincula participação RSVP à conta do convidado, lista apenas seu grupo e bloqueia sequestro (409)', async () => {
    const { env } = createInMemoryInviteEnv();

    const createRes = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/events/${EVENT_A}/invite`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
        body: JSON.stringify({
          title: 'Festa da Lia',
          theme: 'party',
          maxGuestsPerGroup: 4,
        }),
      }),
      env,
    );
    const inviteToken = ((await createRes.json()) as { invite: { publicToken: string } }).invite
      .publicToken;

    const rsvpRes = await worker.fetch(
      new Request(`https://festi.satortenet.com/api/v1/public/invites/${inviteToken}/rsvp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          members: [{ name: 'Bia convidada', ageGroup: 'adult', status: 'confirmed' }],
        }),
      }),
      env,
    );
    const manageToken = ((await rsvpRes.json()) as { manageToken: string }).manageToken;

    // User B reivindica participação
    const claimB = await worker.fetch(
      new Request('https://festi.satortenet.com/api/v1/participations/claim', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_B}`,
        },
        body: JSON.stringify({ inviteToken, manageToken }),
      }),
      env,
    );
    expect(claimB.status).toBe(200);

    // User A tenta sequestrar participação de B -> 409
    const hijack = await worker.fetch(
      new Request('https://festi.satortenet.com/api/v1/participations/claim', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://festi.satortenet.com',
          Cookie: `__Host-satortenet_session=${SESS_A}`,
        },
        body: JSON.stringify({ inviteToken, manageToken }),
      }),
      env,
    );
    expect(hijack.status).toBe(409);

    // User B vê sua participação
    const listB = await worker.fetch(
      new Request('https://festi.satortenet.com/api/v1/participations', {
        headers: { Cookie: `__Host-satortenet_session=${SESS_B}` },
      }),
      env,
    );
    expect(listB.status).toBe(200);
    const bodyB = (await listB.json()) as {
      participations: Array<{ eventTitle: string; members: unknown[] }>;
    };
    expect(bodyB.participations).toHaveLength(1);
    expect(bodyB.participations[0]?.eventTitle).toBe('Festa da Lia');
    expect(bodyB.participations[0]?.members).toHaveLength(1);
  });
});
