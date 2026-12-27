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
