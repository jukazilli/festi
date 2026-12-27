-- Festi | Migration 002: Convites digitais, grupos RSVP, convidados e rate limit público
-- Preserva FORCE ROW LEVEL SECURITY e expõe apenas funções SECURITY DEFINER mínimas para RSVP anônimo.
-- Sem BEGIN/COMMIT explícito: executada em transação atômica por scripts/db-cli.mjs.

-- 1. Atualiza ações válidas de auditoria (append-only, sem PII)
ALTER TABLE festi_event_audit_logs
  DROP CONSTRAINT IF EXISTS festi_event_audit_logs_action_check;

ALTER TABLE festi_event_audit_logs
  ADD CONSTRAINT festi_event_audit_logs_action_check
  CHECK (action IN (
    'event_created',
    'event_updated',
    'plan_saved',
    'plan_imported',
    'invite_saved',
    'invite_token_rotated',
    'rsvp_submitted',
    'rsvp_updated',
    'guest_added',
    'guest_updated',
    'guest_deleted'
  ));

-- 2. Convite digital (1:1 por evento)
CREATE TABLE IF NOT EXISTS festi_invites (
  event_id uuid PRIMARY KEY REFERENCES festi_events (id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL,
  public_token text NOT NULL UNIQUE CHECK (char_length(public_token) BETWEEN 24 AND 128),
  token_digest text NOT NULL UNIQUE CHECK (char_length(token_digest) BETWEEN 32 AND 128),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  message text NOT NULL DEFAULT '' CHECK (char_length(message) <= 600),
  location text NOT NULL DEFAULT '' CHECK (char_length(location) <= 200),
  event_date date,
  rsvp_deadline date,
  rsvp_closed boolean NOT NULL DEFAULT false,
  theme text NOT NULL DEFAULT 'party'
    CHECK (theme IN ('party', 'romance', 'nature', 'night', 'photo')),
  max_guests_per_group integer NOT NULL DEFAULT 6
    CHECK (max_guests_per_group BETWEEN 1 AND 30),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT festi_invites_rsvp_deadline_check
    CHECK (rsvp_deadline IS NULL OR event_date IS NULL OR rsvp_deadline <= event_date)
);

CREATE INDEX IF NOT EXISTS festi_invites_owner_idx
  ON festi_invites (owner_user_id);

DROP TRIGGER IF EXISTS trg_festi_invites_updated_at ON festi_invites;
CREATE TRIGGER trg_festi_invites_updated_at
  BEFORE UPDATE ON festi_invites
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. Grupos de resposta RSVP (um recibo privado por submissão de família/grupo)
CREATE TABLE IF NOT EXISTS festi_guest_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES festi_events (id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL,
  manage_token_digest text NOT NULL UNIQUE CHECK (char_length(manage_token_digest) BETWEEN 32 AND 128),
  idempotency_key text CHECK (idempotency_key IS NULL OR char_length(idempotency_key) BETWEEN 1 AND 128),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS festi_guest_groups_event_idx
  ON festi_guest_groups (event_id);

CREATE INDEX IF NOT EXISTS festi_guest_groups_owner_idx
  ON festi_guest_groups (owner_user_id);

CREATE UNIQUE INDEX IF NOT EXISTS festi_guest_groups_event_idem_uniq
  ON festi_guest_groups (event_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

DROP TRIGGER IF EXISTS trg_festi_guest_groups_updated_at ON festi_guest_groups;
CREATE TRIGGER trg_festi_guest_groups_updated_at
  BEFORE UPDATE ON festi_guest_groups
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 4. Convidados do evento (manuais ou via RSVP público)
CREATE TABLE IF NOT EXISTS festi_guests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES festi_events (id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL,
  group_id uuid REFERENCES festi_guest_groups (id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  age_group text NOT NULL DEFAULT 'unknown'
    CHECK (age_group IN ('adult', 'kid', 'unknown')),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'declined')),
  source text NOT NULL DEFAULT 'host'
    CHECK (source IN ('host', 'rsvp')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS festi_guests_event_status_age_idx
  ON festi_guests (event_id, status, age_group);

CREATE INDEX IF NOT EXISTS festi_guests_group_idx
  ON festi_guests (group_id);

CREATE INDEX IF NOT EXISTS festi_guests_owner_idx
  ON festi_guests (owner_user_id);

DROP TRIGGER IF EXISTS trg_festi_guests_updated_at ON festi_guests;
CREATE TRIGGER trg_festi_guests_updated_at
  BEFORE UPDATE ON festi_guests
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 5. Controle de rate limit público (inacessível diretamente por festi_app)
CREATE TABLE IF NOT EXISTS festi_public_rate_limits (
  key_hash text PRIMARY KEY,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  hit_count integer NOT NULL DEFAULT 1 CHECK (hit_count >= 1)
);

-- 6. Row Level Security (ENABLE + FORCE)
DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'festi_invites',
    'festi_guest_groups',
    'festi_guests'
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

ALTER TABLE festi_public_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE festi_public_rate_limits FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE festi_public_rate_limits FROM PUBLIC;
REVOKE ALL ON TABLE festi_public_rate_limits FROM festi_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE festi_invites, festi_guest_groups, festi_guests TO festi_app;

-- 7. Funções SECURITY DEFINER mínimas para rotas públicas anônimas
CREATE OR REPLACE FUNCTION check_festi_public_rate_limit(
  p_key_hash text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now timestamptz := now();
  v_window interval := make_interval(secs => GREATEST(1, p_window_seconds));
  v_hits integer;
BEGIN
  IF p_key_hash IS NULL OR char_length(p_key_hash) < 16 OR p_limit < 1 THEN
    RETURN false;
  END IF;

  INSERT INTO festi_public_rate_limits (key_hash, window_started_at, hit_count)
  VALUES (p_key_hash, v_now, 1)
  ON CONFLICT (key_hash) DO UPDATE
    SET hit_count = CASE
          WHEN festi_public_rate_limits.window_started_at + v_window <= v_now THEN 1
          ELSE festi_public_rate_limits.hit_count + 1
        END,
        window_started_at = CASE
          WHEN festi_public_rate_limits.window_started_at + v_window <= v_now THEN v_now
          ELSE festi_public_rate_limits.window_started_at
        END
  RETURNING hit_count INTO v_hits;

  RETURN v_hits <= p_limit;
END;
$$;

CREATE OR REPLACE FUNCTION resolve_public_invite(
  p_token_digest text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rec record;
  v_local_today date;
  v_closed_reason text := NULL;
  v_is_open boolean := true;
BEGIN
  IF p_token_digest IS NULL OR char_length(p_token_digest) < 32 THEN
    RETURN NULL;
  END IF;

  SELECT
    i.title,
    i.message,
    i.location,
    i.event_date,
    i.rsvp_deadline,
    i.rsvp_closed,
    i.theme,
    i.max_guests_per_group,
    e.timezone,
    e.event_type,
    e.status AS event_status
  INTO v_rec
  FROM festi_invites i
  INNER JOIN festi_events e ON e.id = i.event_id
  WHERE i.token_digest = p_token_digest
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_local_today := (now() AT TIME ZONE v_rec.timezone)::date;

  IF v_rec.event_status <> 'active' THEN
    v_is_open := false;
    v_closed_reason := 'event_archived';
  ELSIF v_rec.rsvp_closed THEN
    v_is_open := false;
    v_closed_reason := 'manual';
  ELSIF v_rec.rsvp_deadline IS NOT NULL AND v_local_today > v_rec.rsvp_deadline THEN
    v_is_open := false;
    v_closed_reason := 'deadline_passed';
  END IF;

  RETURN jsonb_build_object(
    'title', v_rec.title,
    'message', v_rec.message,
    'location', v_rec.location,
    'eventDate', v_rec.event_date,
    'rsvpDeadline', v_rec.rsvp_deadline,
    'rsvpClosed', v_rec.rsvp_closed,
    'theme', v_rec.theme,
    'maxGuestsPerGroup', v_rec.max_guests_per_group,
    'timezone', v_rec.timezone,
    'eventType', v_rec.event_type,
    'isOpen', v_is_open,
    'closedReason', v_closed_reason
  );
END;
$$;

CREATE OR REPLACE FUNCTION resolve_rsvp_group(
  p_invite_token_digest text,
  p_manage_token_digest text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_group_id uuid;
  v_members jsonb;
BEGIN
  IF p_invite_token_digest IS NULL OR char_length(p_invite_token_digest) < 32
     OR p_manage_token_digest IS NULL OR char_length(p_manage_token_digest) < 32 THEN
    RETURN NULL;
  END IF;

  SELECT g.id
  INTO v_group_id
  FROM festi_guest_groups g
  INNER JOIN festi_invites i ON i.event_id = g.event_id
  WHERE i.token_digest = p_invite_token_digest
    AND g.manage_token_digest = p_manage_token_digest
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', fg.id,
        'name', fg.name,
        'ageGroup', fg.age_group,
        'status', fg.status
      )
      ORDER BY fg.created_at, fg.id
    ),
    '[]'::jsonb
  )
  INTO v_members
  FROM festi_guests fg
  WHERE fg.group_id = v_group_id;

  RETURN v_members;
END;
$$;

CREATE OR REPLACE FUNCTION submit_public_rsvp(
  p_invite_token_digest text,
  p_manage_token_digest_in text,
  p_new_manage_token_digest text,
  p_idempotency_key text,
  p_guests jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_invite record;
  v_local_today date;
  v_guest_count integer;
  v_group_id uuid;
  v_created boolean := false;
  v_replayed boolean := false;
  v_elem jsonb;
  v_name text;
  v_age_group text;
  v_status text;
  v_seen_names text[] := ARRAY[]::text[];
  v_norm_name text;
  v_confirmed_count integer := 0;
  v_members jsonb;
BEGIN
  IF p_invite_token_digest IS NULL OR char_length(p_invite_token_digest) < 32 THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'invite_not_found');
  END IF;

  SELECT
    i.event_id,
    i.owner_user_id,
    i.rsvp_deadline,
    i.rsvp_closed,
    i.max_guests_per_group,
    e.timezone,
    e.status AS event_status
  INTO v_invite
  FROM festi_invites i
  INNER JOIN festi_events e ON e.id = i.event_id
  WHERE i.token_digest = p_invite_token_digest
  FOR SHARE OF i, e;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'invite_not_found');
  END IF;

  v_local_today := (now() AT TIME ZONE v_invite.timezone)::date;
  IF v_invite.event_status <> 'active' THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'rsvp_closed', 'reason', 'event_archived');
  END IF;
  IF v_invite.rsvp_closed THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'rsvp_closed', 'reason', 'manual');
  END IF;
  IF v_invite.rsvp_deadline IS NOT NULL AND v_local_today > v_invite.rsvp_deadline THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'rsvp_closed', 'reason', 'deadline_passed');
  END IF;

  IF p_guests IS NULL OR jsonb_typeof(p_guests) <> 'array' THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'invalid_guests');
  END IF;

  v_guest_count := jsonb_array_length(p_guests);
  IF v_guest_count < 1 OR v_guest_count > v_invite.max_guests_per_group THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'guest_limit_exceeded');
  END IF;

  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_guests) LOOP
    IF jsonb_typeof(v_elem) <> 'object' THEN
      RETURN jsonb_build_object('ok', false, 'errorCode', 'invalid_guests');
    END IF;
    v_name := btrim(COALESCE(v_elem ->> 'name', ''));
    v_age_group := COALESCE(v_elem ->> 'ageGroup', '');
    v_status := COALESCE(v_elem ->> 'status', '');

    IF char_length(v_name) < 1 OR char_length(v_name) > 100 THEN
      RETURN jsonb_build_object('ok', false, 'errorCode', 'invalid_guest_name');
    END IF;
    IF v_age_group NOT IN ('adult', 'kid') THEN
      RETURN jsonb_build_object('ok', false, 'errorCode', 'invalid_age_group');
    END IF;
    IF v_status NOT IN ('confirmed', 'declined') THEN
      RETURN jsonb_build_object('ok', false, 'errorCode', 'invalid_status');
    END IF;

    v_norm_name := lower(v_name);
    IF v_norm_name = ANY (v_seen_names) THEN
      RETURN jsonb_build_object('ok', false, 'errorCode', 'duplicate_in_group');
    END IF;
    v_seen_names := array_append(v_seen_names, v_norm_name);

    IF v_status = 'confirmed' THEN
      v_confirmed_count := v_confirmed_count + 1;
    END IF;
  END LOOP;

  IF p_manage_token_digest_in IS NOT NULL AND char_length(p_manage_token_digest_in) >= 32 THEN
    SELECT id INTO v_group_id
    FROM festi_guest_groups
    WHERE event_id = v_invite.event_id
      AND manage_token_digest = p_manage_token_digest_in
    FOR UPDATE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'errorCode', 'group_not_found');
    END IF;

    DELETE FROM festi_guests WHERE group_id = v_group_id;
    UPDATE festi_guest_groups SET updated_at = now() WHERE id = v_group_id;
    v_created := false;
  ELSE
    IF p_idempotency_key IS NOT NULL AND char_length(p_idempotency_key) BETWEEN 1 AND 128 THEN
      SELECT id INTO v_group_id
      FROM festi_guest_groups
      WHERE event_id = v_invite.event_id
        AND idempotency_key = p_idempotency_key
      LIMIT 1;
      IF FOUND THEN
        v_replayed := true;
      END IF;
    END IF;

    IF NOT v_replayed THEN
      IF p_new_manage_token_digest IS NULL OR char_length(p_new_manage_token_digest) < 32 THEN
        RETURN jsonb_build_object('ok', false, 'errorCode', 'invalid_manage_token');
      END IF;

      INSERT INTO festi_guest_groups (event_id, owner_user_id, manage_token_digest, idempotency_key)
      VALUES (
        v_invite.event_id,
        v_invite.owner_user_id,
        p_new_manage_token_digest,
        NULLIF(btrim(COALESCE(p_idempotency_key, '')), '')
      )
      RETURNING id INTO v_group_id;
      v_created := true;
    END IF;
  END IF;

  IF NOT v_replayed THEN
    FOR v_elem IN SELECT * FROM jsonb_array_elements(p_guests) LOOP
      INSERT INTO festi_guests (event_id, owner_user_id, group_id, name, age_group, status, source)
      VALUES (
        v_invite.event_id,
        v_invite.owner_user_id,
        v_group_id,
        btrim(v_elem ->> 'name'),
        v_elem ->> 'ageGroup',
        v_elem ->> 'status',
        'rsvp'
      );
    END LOOP;

    INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
    VALUES (
      v_invite.owner_user_id,
      v_invite.event_id,
      CASE WHEN v_created THEN 'rsvp_submitted' ELSE 'rsvp_updated' END,
      jsonb_build_object('count', v_guest_count, 'confirmedCount', v_confirmed_count)
    );
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', fg.id,
        'name', fg.name,
        'ageGroup', fg.age_group,
        'status', fg.status
      )
      ORDER BY fg.created_at, fg.id
    ),
    '[]'::jsonb
  )
  INTO v_members
  FROM festi_guests fg
  WHERE fg.group_id = v_group_id;

  RETURN jsonb_build_object(
    'ok', true,
    'created', v_created,
    'replayed', v_replayed,
    'members', v_members
  );
END;
$$;

REVOKE ALL ON FUNCTION check_festi_public_rate_limit(text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION check_festi_public_rate_limit(text, integer, integer) TO festi_app;

REVOKE ALL ON FUNCTION resolve_public_invite(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION resolve_public_invite(text) TO festi_app;

REVOKE ALL ON FUNCTION resolve_rsvp_group(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION resolve_rsvp_group(text, text) TO festi_app;

REVOKE ALL ON FUNCTION submit_public_rsvp(text, text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION submit_public_rsvp(text, text, text, text, jsonb) TO festi_app;
