import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Client } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const MIGRATIONS_DIR = path.join(ROOT_DIR, 'db');
const ADVISORY_LOCK_KEY = 73521008;

function resolveTargetEnv(argv) {
  let envName = 'staging';
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--env=')) {
      envName = arg.slice('--env='.length).trim().toLowerCase();
    } else if (arg === '--env' && argv[i + 1]) {
      envName = String(argv[i + 1]).trim().toLowerCase();
      i += 1;
    }
  }
  if (envName === 'prod' || envName === 'production') {
    return { name: 'production', filePath: path.join(ROOT_DIR, '.env.production') };
  }
  if (envName === 'staging' || envName === 'stage') {
    return { name: 'staging', filePath: path.join(ROOT_DIR, '.env') };
  }
  throw new Error(`Ambiente inválido "${envName}". Use --env=staging ou --env=production.`);
}

function loadEnvFile(filePath) {
  const vars = {};
  if (!fs.existsSync(filePath)) return vars;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (key && value) vars[key] = value;
  }
  return vars;
}

function normalizePgConnectionString(rawUrl) {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error('URL de banco inválida: esperado postgresql:// ou postgres://.');
  }
  parsed.searchParams.delete('channel_binding');
  const sslMode = parsed.searchParams.get('sslmode');
  if (sslMode === 'require' || sslMode === null) {
    parsed.searchParams.set('sslmode', 'verify-full');
  }
  return parsed.toString();
}

function getDirectConnectionString(envFilePath) {
  const fileVars = loadEnvFile(envFilePath);
  const direct = process.env.DATABASE_URL_DIRECT || fileVars.DATABASE_URL_DIRECT || '';
  if (direct) return normalizePgConnectionString(direct);
  const pooled = process.env.DATABASE_URL || fileVars.DATABASE_URL || '';
  if (!pooled) {
    throw new Error(
      `DATABASE_URL ou DATABASE_URL_DIRECT não configurado em ${path.basename(envFilePath)}`,
    );
  }
  const u = new URL(pooled);
  if (u.hostname.includes('-pooler.')) {
    u.hostname = u.hostname.replace('-pooler.', '.');
  }
  return normalizePgConnectionString(u.toString());
}

function safeHostSummary(connStr) {
  const u = new URL(connStr);
  return `${u.hostname}/${u.pathname.slice(1)}`;
}

function sha256Hex(text) {
  return crypto.createHash('sha256').update(text.replace(/\r\n/g, '\n'), 'utf8').digest('hex');
}

function listMigrationFiles() {
  if (!fs.existsSync(MIGRATIONS_DIR)) return [];
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d+_.+\.sql$/.test(f) && !f.endsWith('.down.sql'))
    .sort();
}

async function ensureMigrationsTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS festi_schema_migrations (
      filename text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
}

async function runStatus(client) {
  await ensureMigrationsTable(client);
  const appliedRes = await client.query(
    'SELECT filename, checksum, applied_at FROM festi_schema_migrations ORDER BY filename',
  );
  const applied = new Map(appliedRes.rows.map((r) => [r.filename, r]));
  const files = listMigrationFiles();

  console.log(`Migrations (${files.length} files):`);
  let pending = 0;
  for (const file of files) {
    const row = applied.get(file);
    if (row) {
      const content = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      const expected = sha256Hex(content);
      const status = row.checksum === expected ? 'APPLIED' : 'CHECKSUM_MISMATCH';
      console.log(`  [${status}] ${file}`);
    } else {
      pending++;
      console.log(`  [PENDING] ${file}`);
    }
  }
  const roleRes = await client.query(
    "SELECT rolname, rolbypassrls FROM pg_roles WHERE rolname = 'festi_app'",
  );
  const role = roleRes.rows[0];
  console.log(`Role festi_app: ${role ? `OK (bypassrls=${role.rolbypassrls})` : 'MISSING'}`);
  console.log(`Pending: ${pending}`);
}

async function runMigrate(client) {
  await client.query('SELECT pg_advisory_lock($1)', [ADVISORY_LOCK_KEY]);
  try {
    await ensureMigrationsTable(client);
    const appliedRes = await client.query('SELECT filename, checksum FROM festi_schema_migrations');
    const applied = new Map(appliedRes.rows.map((r) => [r.filename, r.checksum]));
    const files = listMigrationFiles();

    let count = 0;
    for (const file of files) {
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      const checksum = sha256Hex(sql);
      const prev = applied.get(file);
      if (prev) {
        if (prev !== checksum) {
          throw new Error(`Checksum divergente na migration já aplicada: ${file}`);
        }
        continue;
      }

      console.log(`Applying ${file}...`);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          'INSERT INTO festi_schema_migrations (filename, checksum) VALUES ($1, $2)',
          [file, checksum],
        );
        await client.query('COMMIT');
        count++;
        console.log(`  Applied ${file}`);
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      }
    }
    console.log(`Migrations complete. Applied: ${count}`);
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [ADVISORY_LOCK_KEY]).catch(() => {});
  }
}

async function runVerifyRls(client) {
  const userA = '11111111-1111-4111-8111-111111111111';
  const userB = '22222222-2222-4222-8222-222222222222';
  const checks = [];

  const assertCheck = (name, ok, detail = '') => {
    checks.push({ name, ok, detail });
    console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${name}${detail ? ` (${detail})` : ''}`);
  };

  await client.query('BEGIN');
  try {
    const eventA = (
      await client.query(
        `INSERT INTO festi_events (owner_user_id, title, estimated_adults, estimated_kids)
         VALUES ($1, 'Evento A', 20, 5) RETURNING id`,
        [userA],
      )
    ).rows[0].id;
    const eventB = (
      await client.query(
        `INSERT INTO festi_events (owner_user_id, title, estimated_adults, estimated_kids)
         VALUES ($1, 'Evento B', 10, 0) RETURNING id`,
        [userB],
      )
    ).rows[0].id;

    await client.query(
      `INSERT INTO festi_event_plans (event_id, owner_user_id, adults, kids, plan_snapshot)
       VALUES ($1, $2, 20, 5, '{"items":[]}'::jsonb)`,
      [eventA, userA],
    );
    await client.query(
      `INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action)
       VALUES ($1, $2, 'event_created')`,
      [userA, eventA],
    );

    await client.query('SET LOCAL ROLE festi_app');

    // 1. Anônimo vê 0 linhas
    await client.query(`SELECT set_config('app.current_user_id', '', true)`);
    const anonCount = (await client.query('SELECT count(*)::int AS c FROM festi_events')).rows[0].c;
    assertCheck('anonymous_sees_zero_rows', anonCount === 0, `events=${anonCount}`);

    // 2. Dono A vê apenas Evento A
    await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [userA]);
    const ownEvents = await client.query('SELECT title FROM festi_events');
    assertCheck(
      'owner_a_sees_only_own_events',
      ownEvents.rows.length === 1 && ownEvents.rows[0].title === 'Evento A',
      `rows=${ownEvents.rows.length}`,
    );

    // 3. Cross-insert para usuário B bloqueado (42501)
    let crossInsertBlocked = false;
    await client.query('SAVEPOINT sp_cross_insert');
    try {
      await client.query(
        `INSERT INTO festi_events (owner_user_id, title) VALUES ($1, 'Ataque')`,
        [userB],
      );
    } catch (err) {
      crossInsertBlocked = err.code === '42501';
      await client.query('ROLLBACK TO SAVEPOINT sp_cross_insert');
    }
    await client.query('RELEASE SAVEPOINT sp_cross_insert');
    assertCheck('cross_user_insert_blocked', crossInsertBlocked);

    // 4. Cross-update em Evento B afeta 0 linhas
    const upd = await client.query(
      `UPDATE festi_events SET title = 'Hacked' WHERE id = $1`,
      [eventB],
    );
    assertCheck('cross_user_update_blocked', upd.rowCount === 0, `rowCount=${upd.rowCount}`);

    // 5. Auditoria é append-only (UPDATE e DELETE negados para festi_app)
    let auditDeleteBlocked = false;
    await client.query('SAVEPOINT sp_audit_del');
    try {
      await client.query('DELETE FROM festi_event_audit_logs WHERE event_id = $1', [eventA]);
    } catch (err) {
      auditDeleteBlocked = err.code === '42501';
      await client.query('ROLLBACK TO SAVEPOINT sp_audit_del');
    }
    await client.query('RELEASE SAVEPOINT sp_audit_del');
    assertCheck('audit_log_append_only', auditDeleteBlocked);

    // 6. Fatia 3: Convites, grupos RSVP, convidados e rate limit (se migration 002 aplicada)
    const hasInvitesTable = (
      await client.query("SELECT to_regclass('public.festi_invites') AS t")
    ).rows[0].t;
    if (hasInvitesTable) {
      const publicTokenA = 'festi_test_public_token_a_1234567890';
      const tokenDigestA = crypto.createHash('sha256').update(publicTokenA).digest('base64url');
      const manageDigest1 = crypto.createHash('sha256').update('manage_token_group_1_1234567890').digest('base64url');
      const manageDigestWrong = crypto.createHash('sha256').update('manage_token_wrong_9876543210').digest('base64url');

      await client.query(
        `INSERT INTO festi_invites (event_id, owner_user_id, public_token, token_digest, title, message, theme, max_guests_per_group)
         VALUES ($1, $2, $3, $4, 'Convite A', 'Venha!', 'party', 4)`,
        [eventA, userA, publicTokenA, tokenDigestA],
      );

      // 6a. Anônimo vê 0 linhas diretamente em festi_invites, festi_guest_groups e festi_guests
      await client.query(`SELECT set_config('app.current_user_id', '', true)`);
      const anonInv = (await client.query('SELECT count(*)::int AS c FROM festi_invites')).rows[0].c;
      const anonGrp = (await client.query('SELECT count(*)::int AS c FROM festi_guest_groups')).rows[0].c;
      const anonGst = (await client.query('SELECT count(*)::int AS c FROM festi_guests')).rows[0].c;
      assertCheck(
        'anon_sees_zero_invites_and_guests',
        anonInv === 0 && anonGrp === 0 && anonGst === 0,
        `invites=${anonInv},groups=${anonGrp},guests=${anonGst}`,
      );

      // 6b. Rate limit table inacessível diretamente por festi_app
      let rlDirectBlocked = false;
      await client.query('SAVEPOINT sp_rl_direct');
      try {
        await client.query('SELECT count(*) FROM festi_public_rate_limits');
      } catch (err) {
        rlDirectBlocked = err.code === '42501';
        await client.query('ROLLBACK TO SAVEPOINT sp_rl_direct');
      }
      await client.query('RELEASE SAVEPOINT sp_rl_direct');
      assertCheck('rate_limit_table_denied_direct', rlDirectBlocked);

      // 6c. resolve_public_invite retorna metadados sem owner_user_id, public_token ou convidados
      const resolvedInv = (
        await client.query('SELECT resolve_public_invite($1) AS data', [tokenDigestA])
      ).rows[0].data;
      assertCheck(
        'public_invite_no_pii_or_owner',
        Boolean(resolvedInv) &&
          resolvedInv.title === 'Convite A' &&
          !('owner_user_id' in resolvedInv) &&
          !('ownerUserId' in resolvedInv) &&
          !('public_token' in resolvedInv) &&
          !('publicToken' in resolvedInv) &&
          !('guests' in resolvedInv),
      );

      // 6d. submit_public_rsvp anônimo cria grupo + convidados; resolve_rsvp_group isola grupo
      const submitRes = (
        await client.query(
          `SELECT submit_public_rsvp($1, NULL, $2, 'idem-rls-1', $3::jsonb) AS data`,
          [
            tokenDigestA,
            manageDigest1,
            JSON.stringify([
              { name: 'Ana Silva', ageGroup: 'adult', status: 'confirmed' },
              { name: 'Léo Silva', ageGroup: 'kid', status: 'confirmed' },
            ]),
          ],
        )
      ).rows[0].data;
      assertCheck(
        'public_rsvp_submit_created',
        submitRes?.ok === true && submitRes?.created === true && submitRes?.members?.length === 2,
      );

      const ownGroup = (
        await client.query('SELECT resolve_rsvp_group($1, $2) AS data', [tokenDigestA, manageDigest1])
      ).rows[0].data;
      const wrongGroup = (
        await client.query('SELECT resolve_rsvp_group($1, $2) AS data', [tokenDigestA, manageDigestWrong])
      ).rows[0].data;
      assertCheck(
        'rsvp_group_isolation',
        Array.isArray(ownGroup) && ownGroup.length === 2 && wrongGroup === null,
      );

      // 6e. Host B não vê convite nem convidados de Host A
      await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [userB]);
      const hostBGuests = (await client.query('SELECT count(*)::int AS c FROM festi_guests')).rows[0].c;
      const hostBInvites = (await client.query('SELECT count(*)::int AS c FROM festi_invites')).rows[0].c;
      assertCheck(
        'host_b_sees_zero_of_host_a_invites_guests',
        hostBGuests === 0 && hostBInvites === 0,
      );

      // 6f. Host A vê os 2 convidados criados via RSVP
      await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [userA]);
      const hostAGuests = (await client.query('SELECT count(*)::int AS c FROM festi_guests')).rows[0].c;
      assertCheck('host_a_sees_rsvp_guests', hostAGuests === 2, `guests=${hostAGuests}`);

      // 7. Fatia 4: Controle de acesso QR, check-in atômico e logs append-only
      const hasAccessTable = (
        await client.query("SELECT to_regclass('public.festi_access_credentials') AS t")
      ).rows[0].t;
      if (hasAccessTable) {
        const guestAId = (
          await client.query(`SELECT id FROM festi_guests WHERE event_id = $1 LIMIT 1`, [eventA])
        ).rows[0].id;
        const credTokenA = 'festi_test_cred_token_a_1234567890';
        const credDigestA = crypto.createHash('sha256').update(credTokenA).digest('base64url');
        await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [userA]);
        await client.query(`UPDATE festi_events SET access_control_enabled = true WHERE id = $1`, [
          eventA,
        ]);
        await client.query(
          `INSERT INTO festi_access_credentials (event_id, owner_user_id, guest_id, public_token, token_digest, status)
           VALUES ($1, $2, $3, $4, $5, 'active')`,
          [eventA, userA, guestAId, credTokenA, credDigestA],
        );

        // Anônimo vê 0 credenciais/logs/reception tokens diretamente
        await client.query(`SELECT set_config('app.current_user_id', '', true)`);
        const anonCred = (
          await client.query('SELECT count(*)::int AS c FROM festi_access_credentials')
        ).rows[0].c;
        const anonAdmLogs = (
          await client.query('SELECT count(*)::int AS c FROM festi_admission_logs')
        ).rows[0].c;
        const anonStaff = (
          await client.query('SELECT count(*)::int AS c FROM festi_reception_tokens')
        ).rows[0].c;
        assertCheck(
          'anon_sees_zero_access_tables',
          anonCred === 0 && anonAdmLogs === 0 && anonStaff === 0,
        );

        // Check-in atômico autoriza uma única vez e rejeita repetição
        const chk1 = (
          await client.query(
            `SELECT atomic_festi_checkin($1, $2, 'reception', 'Portaria Teste') AS data`,
            [eventA, credDigestA],
          )
        ).rows[0].data;
        const chk2 = (
          await client.query(
            `SELECT atomic_festi_checkin($1, $2, 'reception', 'Portaria Teste') AS data`,
            [eventA, credDigestA],
          )
        ).rows[0].data;
        assertCheck(
          'atomic_checkin_single_use',
          chk1?.ok === true &&
            chk1?.result === 'authorized' &&
            chk2?.ok === false &&
            chk2?.result === 'already_used',
        );

        // Token de outro evento retorna wrong_event sem vazar dados
        await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [userB]);
        await client.query(`UPDATE festi_events SET access_control_enabled = true WHERE id = $1`, [
          eventB,
        ]);
        await client.query(`SELECT set_config('app.current_user_id', '', true)`);
        const chkWrong = (
          await client.query(
            `SELECT atomic_festi_checkin($1, $2, 'reception', 'Portaria B') AS data`,
            [eventB, credDigestA],
          )
        ).rows[0].data;
        assertCheck(
          'atomic_checkin_wrong_event_blocked',
          chkWrong?.ok === false && chkWrong?.result === 'wrong_event' && !chkWrong?.guestName,
          `result=${chkWrong?.result}`,
        );

        // festi_admission_logs é append-only
        await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [userA]);
        let admDeleteBlocked = false;
        await client.query('SAVEPOINT sp_adm_del');
        try {
          await client.query('DELETE FROM festi_admission_logs WHERE event_id = $1', [eventA]);
        } catch (err) {
          admDeleteBlocked = err.code === '42501';
          await client.query('ROLLBACK TO SAVEPOINT sp_adm_del');
        }
        await client.query('RELEASE SAVEPOINT sp_adm_del');
        assertCheck('admission_log_append_only', admDeleteBlocked);
      }

      // 8. Fatia 5: Lista de presentes (reserva atômica última unidade, privacidade) e casamento
      const hasGiftsTable = (
        await client.query("SELECT to_regclass('public.festi_gift_lists') AS t")
      ).rows[0].t;
      if (hasGiftsTable) {
        const giftListTok = 'festi_test_gift_list_token_1234567890';
        const giftListDigest = crypto.createHash('sha256').update(giftListTok).digest('base64url');
        const cancelTok1 = 'festi_test_cancel_token_1_1234567890';
        const cancelDigest1 = crypto.createHash('sha256').update(cancelTok1).digest('base64url');
        const cancelTok2 = 'festi_test_cancel_token_2_1234567890';
        const cancelDigest2 = crypto.createHash('sha256').update(cancelTok2).digest('base64url');

        await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [userA]);
        await client.query(
          `INSERT INTO festi_gift_lists (event_id, owner_user_id, public_token, token_digest, title)
           VALUES ($1, $2, $3, $4, 'Presentes A')`,
          [eventA, userA, giftListTok, giftListDigest],
        );
        const giftItemId = (
          await client.query(
            `INSERT INTO festi_gift_items (event_id, owner_user_id, name, desired_qty)
             VALUES ($1, $2, 'Cafeteira', 1) RETURNING id`,
            [eventA, userA],
          )
        ).rows[0].id;

        // Anônimo reserva última unidade -> ok; segunda reserva falha (insufficient_qty)
        await client.query(`SELECT set_config('app.current_user_id', '', true)`);
        const res1 = (
          await client.query(
            `SELECT reserve_public_gift_item($1, $2, 'Dona Maria', 1, $3) AS data`,
            [giftListDigest, giftItemId, cancelDigest1],
          )
        ).rows[0].data;
        const res2 = (
          await client.query(
            `SELECT reserve_public_gift_item($1, $2, 'Tio João', 1, $3) AS data`,
            [giftListDigest, giftItemId, cancelDigest2],
          )
        ).rows[0].data;
        assertCheck(
          'gift_last_unit_atomic_conflict',
          res1?.ok === true && res2?.ok === false && res2?.errorCode === 'insufficient_qty',
        );

        // Visão pública não expõe nome de quem reservou
        const pubList = (
          await client.query('SELECT resolve_public_gift_list($1) AS data', [giftListDigest])
        ).rows[0].data;
        assertCheck(
          'gift_public_hides_reservers',
          Boolean(pubList) &&
            !JSON.stringify(pubList).includes('Dona Maria') &&
            pubList.items?.[0]?.availableQty === 0,
        );

        // Cancelamento libera quantidade novamente
        const cancelRes = (
          await client.query(
            'SELECT cancel_public_gift_reservation($1, $2) AS data',
            [giftListDigest, cancelDigest1],
          )
        ).rows[0].data;
        const pubListAfter = (
          await client.query('SELECT resolve_public_gift_list($1) AS data', [giftListDigest])
        ).rows[0].data;
        assertCheck(
          'gift_cancel_releases_qty',
          cancelRes?.ok === true && pubListAfter.items?.[0]?.availableQty === 1,
        );

        // Host B não enxerga wedding nem presentes de Host A
        await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [userB]);
        const bGifts = (await client.query('SELECT count(*)::int AS c FROM festi_gift_items')).rows[0].c;
        const bWed = (await client.query('SELECT count(*)::int AS c FROM festi_wedding_plans')).rows[0].c;
        assertCheck('host_b_sees_zero_gifts_and_wedding', bGifts === 0 && bWed === 0);
      }

      // 9. R09 / Migration 005: Participações ("Meus eventos -> Participei")
      const hasPartFn = (
        await client.query("SELECT to_regprocedure('public.claim_rsvp_participation(text,text,uuid)') AS f")
      ).rows[0].f;
      if (hasPartFn) {
        const userC = '33333333-3333-4333-8333-333333333333';
        await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [userB]);
        const claimB = (
          await client.query('SELECT claim_rsvp_participation($1, $2, $3) AS data', [
            tokenDigestA,
            manageDigest1,
            userB,
          ])
        ).rows[0].data;
        const claimC = (
          await client.query('SELECT claim_rsvp_participation($1, $2, $3) AS data', [
            tokenDigestA,
            manageDigest1,
            userC,
          ])
        ).rows[0].data;
        assertCheck(
          'participation_claim_and_hijack_blocked',
          claimB?.ok === true && claimC?.ok === false && claimC?.errorCode === 'already_claimed',
        );

        const listB = (
          await client.query('SELECT list_user_participations($1) AS data', [userB])
        ).rows[0].data;
        const listC = (
          await client.query('SELECT list_user_participations($1) AS data', [userC])
        ).rows[0].data;
        assertCheck(
          'participation_list_isolated',
          Array.isArray(listB) &&
            listB.length === 1 &&
            listB[0].eventTitle === 'Evento A' &&
            Array.isArray(listB[0].members) &&
            listB[0].members.length === 2 &&
            Array.isArray(listC) &&
            listC.length === 0,
        );
      }

      // 10. Fatia 6: Tarefas do anfitrião por evento (migration 006)
      const hasTasksTable = (
        await client.query("SELECT to_regclass('public.festi_event_tasks') AS t")
      ).rows[0].t;
      if (hasTasksTable) {
        await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [userA]);
        const insTask = await client.query(
          `INSERT INTO festi_event_tasks (event_id, owner_user_id, title, category, status, position)
           VALUES ($1, $2, 'Confirmar bolo', 'Cardápio e compras', 'pending', 1)
           RETURNING id, status`,
          [eventA, userA],
        );
        const taskId = insTask.rows[0]?.id;
        const updTask = await client.query(
          `UPDATE festi_event_tasks SET status = 'done' WHERE id = $1 RETURNING status`,
          [taskId],
        );
        const readA = (
          await client.query('SELECT count(*)::int AS c FROM festi_event_tasks WHERE event_id = $1', [
            eventA,
          ])
        ).rows[0].c;
        assertCheck(
          'host_tasks_owner_crud',
          Boolean(taskId) && updTask.rows[0]?.status === 'done' && readA === 1,
        );

        await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [userB]);
        const readB = (await client.query('SELECT count(*)::int AS c FROM festi_event_tasks')).rows[0]
          .c;
        let taskCrossInsertBlocked = false;
        await client.query('SAVEPOINT sp_task_cross');
        try {
          await client.query(
            `INSERT INTO festi_event_tasks (event_id, owner_user_id, title, category)
             VALUES ($1, $2, 'Intrusão', 'Geral')`,
            [eventA, userA],
          );
        } catch (err) {
          taskCrossInsertBlocked = err.code === '42501';
          await client.query('ROLLBACK TO SAVEPOINT sp_task_cross');
        }
        await client.query('RELEASE SAVEPOINT sp_task_cross');
        assertCheck(
          'host_tasks_cross_user_isolated',
          readB === 0 && taskCrossInsertBlocked,
          `readB=${readB},crossBlocked=${taskCrossInsertBlocked}`,
        );
      }
    }
  } finally {
    await client.query('ROLLBACK');
  }

  const passed = checks.filter((c) => c.ok).length;
  console.log(`RLS Verification: ${passed}/${checks.length} PASS (rolled back cleanly)`);
  if (passed !== checks.length) {
    process.exitCode = 1;
  }
}

async function main() {
  const command = process.argv[2] || 'status';
  if (!['status', 'migrate', 'verify-rls'].includes(command)) {
    throw new Error(
      'Uso: node scripts/db-cli.mjs <status|migrate|verify-rls> [--env=staging|production]',
    );
  }
  const targetEnv = resolveTargetEnv(process.argv.slice(3));
  const connStr = getDirectConnectionString(targetEnv.filePath);
  console.log(`[${targetEnv.name}] Neon target: ${safeHostSummary(connStr)}`);
  const client = new Client({
    connectionString: connStr,
    ssl: { rejectUnauthorized: true },
    connectionTimeoutMillis: 15_000,
    query_timeout: 30_000,
  });
  await client.connect();
  try {
    if (command === 'status') await runStatus(client);
    else if (command === 'migrate') await runMigrate(client);
    else if (command === 'verify-rls') await runVerifyRls(client);
  } finally {
    await client.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error('DB CLI error:', err.message);
  process.exit(1);
});
