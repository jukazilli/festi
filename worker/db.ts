import { Client } from 'pg';

export interface HyperdriveBinding {
  readonly connectionString: string;
}

export interface QueryableClient {
  query<R extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: readonly unknown[],
  ): Promise<{ rows: R[]; rowCount?: number | null }>;
}

export interface DbEnv {
  readonly HYPERDRIVE?: HyperdriveBinding;
  readonly __dbRunner?: <T>(
    userId: string | null,
    fn: (client: QueryableClient) => Promise<T>,
  ) => Promise<T>;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

export function hasDatabase(env: DbEnv): boolean {
  return Boolean(env.HYPERDRIVE?.connectionString || typeof env.__dbRunner === 'function');
}

export async function withUserTransaction<T>(
  env: DbEnv,
  userId: string,
  fn: (client: QueryableClient) => Promise<T>,
): Promise<T> {
  if (!isUuid(userId)) {
    throw new Error('invalid_user_id');
  }
  if (typeof env.__dbRunner === 'function') {
    return env.__dbRunner(userId, fn);
  }
  const connectionString = env.HYPERDRIVE?.connectionString;
  if (!connectionString) {
    throw new Error('db_not_configured');
  }
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE festi_app');
    await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [userId]);
    const result = await fn(client as unknown as QueryableClient);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end().catch(() => {});
  }
}

export async function withAnonymousTransaction<T>(
  env: DbEnv,
  fn: (client: QueryableClient) => Promise<T>,
): Promise<T> {
  if (typeof env.__dbRunner === 'function') {
    return env.__dbRunner(null, fn);
  }
  const connectionString = env.HYPERDRIVE?.connectionString;
  if (!connectionString) {
    throw new Error('db_not_configured');
  }
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE festi_app');
    await client.query(`SELECT set_config('app.current_user_id', '', true)`);
    const result = await fn(client as unknown as QueryableClient);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end().catch(() => {});
  }
}

export async function checkDbHealth(env: DbEnv): Promise<{
  readonly db: 'connected' | 'unconfigured' | 'error';
  readonly festiAppRole: boolean;
}> {
  if (!hasDatabase(env)) {
    return { db: 'unconfigured', festiAppRole: false };
  }
  try {
    const runHealth = async (client: QueryableClient) => {
      const res = await client.query<{ ok: number; role_name: string }>(
        'SELECT 1 AS ok, current_user::text AS role_name',
      );
      const row = res.rows[0];
      return { ok: row?.ok === 1, role: row?.role_name ?? '' };
    };
    let result: { ok: boolean; role: string };
    if (typeof env.__dbRunner === 'function') {
      result = await env.__dbRunner(null, runHealth);
    } else {
      const client = new Client({ connectionString: env.HYPERDRIVE?.connectionString });
      await client.connect();
      try {
        await client.query('BEGIN');
        await client.query('SET LOCAL ROLE festi_app');
        result = await runHealth(client as unknown as QueryableClient);
        await client.query('COMMIT');
      } finally {
        await client.end().catch(() => {});
      }
    }
    return {
      db: result.ok ? 'connected' : 'error',
      festiAppRole: result.role === 'festi_app',
    };
  } catch {
    return { db: 'error', festiAppRole: false };
  }
}
