-- Festi | Migration 001: Fundação de eventos, planejamentos e auditoria com FORCE ROW LEVEL SECURITY
-- Identidade e sessões permanecem exclusivamente no account.satortenet.com (SATORTENET_APP_CONTRACT v1.0).
-- Nenhuma tabela de usuários, senhas ou pagamentos é criada no Festi.
-- Sem BEGIN/COMMIT explícito: executada em transação atômica por scripts/db-cli.mjs.

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- 1. Eventos (entidade central do organizador)
CREATE TABLE IF NOT EXISTS festi_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL,
  kind text NOT NULL DEFAULT 'party' CHECK (kind IN ('party', 'wedding')),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 90),
  event_type text NOT NULL DEFAULT 'Aniversário'
    CHECK (event_type IN ('Aniversário', 'Chá de bebê', 'Confraternização', 'Churrasco', 'Casamento', 'Outro')),
  event_date date,
  rsvp_deadline date,
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo' CHECK (char_length(btrim(timezone)) BETWEEN 3 AND 64),
  location text NOT NULL DEFAULT '' CHECK (char_length(location) <= 120),
  estimated_adults integer NOT NULL DEFAULT 0 CHECK (estimated_adults BETWEEN 0 AND 10000),
  estimated_kids integer NOT NULL DEFAULT 0 CHECK (estimated_kids BETWEEN 0 AND 10000),
  access_control_enabled boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  idempotency_key text CHECK (idempotency_key IS NULL OR char_length(idempotency_key) BETWEEN 1 AND 128),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT festi_events_rsvp_deadline_check
    CHECK (rsvp_deadline IS NULL OR event_date IS NULL OR rsvp_deadline <= event_date),
  CONSTRAINT festi_events_guest_sum_check
    CHECK (estimated_adults + estimated_kids <= 10000)
);

CREATE INDEX IF NOT EXISTS festi_events_owner_updated_idx
  ON festi_events (owner_user_id, updated_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS festi_events_owner_idempotency_uniq
  ON festi_events (owner_user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

DROP TRIGGER IF EXISTS trg_festi_events_updated_at ON festi_events;
CREATE TRIGGER trg_festi_events_updated_at
  BEFORE UPDATE ON festi_events
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. Planejamento vinculado 1:1 ao evento (snapshot versionado de premissas + ledger operacional)
CREATE TABLE IF NOT EXISTS festi_event_plans (
  event_id uuid PRIMARY KEY REFERENCES festi_events (id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL,
  service_mode text NOT NULL DEFAULT 'no_main_meal'
    CHECK (service_mode IN ('no_main_meal', 'with_hot_dish', 'with_full_meal')),
  adults integer NOT NULL DEFAULT 0 CHECK (adults BETWEEN 0 AND 10000),
  kids integer NOT NULL DEFAULT 0 CHECK (kids BETWEEN 0 AND 10000),
  count_source text NOT NULL DEFAULT 'estimated'
    CHECK (count_source IN ('estimated', 'confirmed')),
  target_budget_cents bigint CHECK (target_budget_cents IS NULL OR (target_budget_cents >= 0 AND target_budget_cents <= 10000000000)),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  plan_snapshot jsonb NOT NULL CHECK (jsonb_typeof(plan_snapshot) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT festi_event_plans_guest_sum_check
    CHECK (adults + kids <= 10000)
);

CREATE INDEX IF NOT EXISTS festi_event_plans_owner_idx
  ON festi_event_plans (owner_user_id);

DROP TRIGGER IF EXISTS trg_festi_event_plans_updated_at ON festi_event_plans;
CREATE TRIGGER trg_festi_event_plans_updated_at
  BEFORE UPDATE ON festi_event_plans
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. Trilha de auditoria append-only (sem PII, nomes de convidados ou tokens)
CREATE TABLE IF NOT EXISTS festi_event_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL,
  event_id uuid NOT NULL REFERENCES festi_events (id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('event_created', 'event_updated', 'plan_saved', 'plan_imported')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS festi_event_audit_logs_event_idx
  ON festi_event_audit_logs (event_id, created_at DESC);

CREATE INDEX IF NOT EXISTS festi_event_audit_logs_owner_idx
  ON festi_event_audit_logs (owner_user_id);

-- 4. Row Level Security (ENABLE + FORCE) em todas as tabelas
DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'festi_events',
    'festi_event_plans',
    'festi_event_audit_logs'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', v_table);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', v_table);
    EXECUTE format('REVOKE ALL ON TABLE %I FROM PUBLIC', v_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', v_table || '_owner_policy', v_table);
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR ALL '
      'USING (owner_user_id = (SELECT NULLIF(current_setting(''app.current_user_id'', true), '''')::uuid)) '
      'WITH CHECK (owner_user_id = (SELECT NULLIF(current_setting(''app.current_user_id'', true), '''')::uuid))',
      v_table || '_owner_policy',
      v_table
    );
  END LOOP;
END;
$$;

-- 5. Role de runtime restrita (NOBYPASSRLS) para Cloudflare Worker + Hyperdrive
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'festi_app') THEN
    CREATE ROLE festi_app NOLOGIN NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;

  EXECUTE format('GRANT festi_app TO %I', current_user);
  GRANT USAGE ON SCHEMA public TO festi_app;
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE festi_events, festi_event_plans TO festi_app;
  GRANT SELECT, INSERT ON TABLE festi_event_audit_logs TO festi_app;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE EXCEPTION 'Permissão insuficiente para criar ou configurar a role festi_app (CREATEROLE necessário).';
END;
$$;
