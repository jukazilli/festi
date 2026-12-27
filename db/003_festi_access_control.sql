-- Festi | Migration 003: Controle de acesso opcional (QR sem PII), check-in atômico e recepção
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
    'guest_deleted',
    'access_toggled',
    'credential_issued',
    'credential_reissued',
    'credential_revoked',
    'checkin_authorized',
    'checkin_undone',
    'reception_link_created',
    'reception_link_revoked'
  ));

-- 2. Credenciais individuais (1 ativa por convidado confirmado quando acesso habilitado)
CREATE TABLE IF NOT EXISTS festi_access_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES festi_events (id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL,
  guest_id uuid NOT NULL REFERENCES festi_guests (id) ON DELETE CASCADE,
  public_token text NOT NULL UNIQUE CHECK (char_length(public_token) BETWEEN 24 AND 128),
  token_digest text NOT NULL UNIQUE CHECK (char_length(token_digest) BETWEEN 32 AND 128),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  issued_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_reason text CHECK (revoked_reason IS NULL OR char_length(revoked_reason) <= 200),
  checked_in_at timestamptz,
  checked_in_by text CHECK (checked_in_by IS NULL OR char_length(checked_in_by) <= 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS festi_access_credentials_active_guest_uniq
  ON festi_access_credentials (guest_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS festi_access_credentials_event_idx
  ON festi_access_credentials (event_id, status);

CREATE INDEX IF NOT EXISTS festi_access_credentials_owner_idx
  ON festi_access_credentials (owner_user_id);

DROP TRIGGER IF EXISTS trg_festi_access_credentials_updated_at ON festi_access_credentials;
CREATE TRIGGER trg_festi_access_credentials_updated_at
  BEFORE UPDATE ON festi_access_credentials
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. Histórico append-only de entradas e revogações
CREATE TABLE IF NOT EXISTS festi_admission_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES festi_events (id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL,
  credential_id uuid REFERENCES festi_access_credentials (id) ON DELETE SET NULL,
  guest_id uuid REFERENCES festi_guests (id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN (
    'issued',
    'revoked',
    'reissued',
    'checkin_authorized',
    'checkin_duplicate',
    'checkin_rejected',
    'checkin_undone'
  )),
  actor_type text NOT NULL CHECK (actor_type IN ('host', 'reception', 'system')),
  actor_label text NOT NULL DEFAULT 'Organizador' CHECK (char_length(actor_label) <= 80),
  reason text CHECK (reason IS NULL OR char_length(reason) <= 200),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS festi_admission_logs_event_idx
  ON festi_admission_logs (event_id, created_at DESC);

CREATE INDEX IF NOT EXISTS festi_admission_logs_owner_idx
  ON festi_admission_logs (owner_user_id);

-- 4. Links revogáveis de recepção (escopo mínimo: 1 único evento)
CREATE TABLE IF NOT EXISTS festi_reception_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES festi_events (id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL,
  label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 80),
  token_digest text NOT NULL UNIQUE CHECK (char_length(token_digest) BETWEEN 32 AND 128),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS festi_reception_tokens_event_idx
  ON festi_reception_tokens (event_id);

CREATE INDEX IF NOT EXISTS festi_reception_tokens_owner_idx
  ON festi_reception_tokens (owner_user_id);

-- 5. Row Level Security (ENABLE + FORCE)
DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'festi_access_credentials',
    'festi_admission_logs',
    'festi_reception_tokens'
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

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE festi_access_credentials, festi_reception_tokens TO festi_app;
-- festi_admission_logs é append-only (sem UPDATE/DELETE para festi_app)
REVOKE UPDATE, DELETE ON TABLE festi_admission_logs FROM festi_app;
GRANT SELECT, INSERT ON TABLE festi_admission_logs TO festi_app;

-- 6. Atualiza resolve_public_invite para expor accessControlEnabled (sem PII)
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
    e.status AS event_status,
    e.access_control_enabled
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
    'accessControlEnabled', v_rec.access_control_enabled,
    'isOpen', v_is_open,
    'closedReason', v_closed_reason
  );
END;
$$;

-- 7. Emite/sincroniza credenciais de um grupo RSVP após confirmação pública (usando tokens gerados por CSPRNG no Worker)
CREATE OR REPLACE FUNCTION sync_rsvp_group_credentials(
  p_invite_token_digest text,
  p_manage_token_digest text,
  p_candidate_tokens jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_group record;
  v_guest record;
  v_cand jsonb;
  v_idx integer := 0;
  v_passes jsonb;
BEGIN
  IF p_invite_token_digest IS NULL OR p_manage_token_digest IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT g.id AS group_id, g.event_id, g.owner_user_id, e.access_control_enabled, e.title AS event_title,
         COALESCE(i.event_date, e.event_date) AS event_date,
         COALESCE(NULLIF(i.location, ''), e.location) AS location
  INTO v_group
  FROM festi_guest_groups g
  INNER JOIN festi_invites i ON i.event_id = g.event_id
  INNER JOIN festi_events e ON e.id = g.event_id
  WHERE i.token_digest = p_invite_token_digest
    AND g.manage_token_digest = p_manage_token_digest
  LIMIT 1;

  IF NOT FOUND OR NOT v_group.access_control_enabled THEN
    RETURN '[]'::jsonb;
  END IF;

  -- Revoga credenciais ativas de membros do grupo que não estão confirmados
  UPDATE festi_access_credentials c
  SET status = 'revoked', revoked_at = now(), revoked_reason = 'rsvp_declined'
  FROM festi_guests fg
  WHERE c.guest_id = fg.id
    AND fg.group_id = v_group.group_id
    AND c.status = 'active'
    AND fg.status <> 'confirmed';

  -- Emite credencial ativa para cada confirmado do grupo que ainda não possui
  FOR v_guest IN
    SELECT fg.id, fg.name
    FROM festi_guests fg
    WHERE fg.group_id = v_group.group_id
      AND fg.status = 'confirmed'
      AND NOT EXISTS (
        SELECT 1 FROM festi_access_credentials c
        WHERE c.guest_id = fg.id AND c.status = 'active'
      )
    ORDER BY fg.created_at, fg.id
  LOOP
    IF p_candidate_tokens IS NOT NULL
       AND jsonb_typeof(p_candidate_tokens) = 'array'
       AND v_idx < jsonb_array_length(p_candidate_tokens) THEN
      v_cand := p_candidate_tokens -> v_idx;
      v_idx := v_idx + 1;
      INSERT INTO festi_access_credentials (event_id, owner_user_id, guest_id, public_token, token_digest, status)
      VALUES (
        v_group.event_id,
        v_group.owner_user_id,
        v_guest.id,
        v_cand ->> 'publicToken',
        v_cand ->> 'tokenDigest',
        'active'
      )
      ON CONFLICT DO NOTHING;

      INSERT INTO festi_admission_logs (event_id, owner_user_id, guest_id, action, actor_type, actor_label)
      VALUES (v_group.event_id, v_group.owner_user_id, v_guest.id, 'issued', 'system', 'RSVP');
    END IF;
  END LOOP;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'guestId', fg.id,
        'guestName', fg.name,
        'publicToken', c.public_token,
        'eventTitle', v_group.event_title,
        'eventDate', v_group.event_date,
        'location', v_group.location,
        'checkedInAt', c.checked_in_at
      )
      ORDER BY fg.created_at, fg.id
    ),
    '[]'::jsonb
  )
  INTO v_passes
  FROM festi_guests fg
  INNER JOIN festi_access_credentials c ON c.guest_id = fg.id AND c.status = 'active'
  WHERE fg.group_id = v_group.group_id
    AND fg.status = 'confirmed';

  RETURN v_passes;
END;
$$;

-- 8. Consulta passes individuais do próprio grupo (somente quando access_control_enabled = true)
CREATE OR REPLACE FUNCTION resolve_rsvp_group_passes(
  p_invite_token_digest text,
  p_manage_token_digest text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_group record;
  v_passes jsonb;
BEGIN
  IF p_invite_token_digest IS NULL OR char_length(p_invite_token_digest) < 32
     OR p_manage_token_digest IS NULL OR char_length(p_manage_token_digest) < 32 THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT g.id AS group_id, e.access_control_enabled, e.title AS event_title,
         COALESCE(i.event_date, e.event_date) AS event_date,
         COALESCE(NULLIF(i.location, ''), e.location) AS location
  INTO v_group
  FROM festi_guest_groups g
  INNER JOIN festi_invites i ON i.event_id = g.event_id
  INNER JOIN festi_events e ON e.id = g.event_id
  WHERE i.token_digest = p_invite_token_digest
    AND g.manage_token_digest = p_manage_token_digest
  LIMIT 1;

  IF NOT FOUND OR NOT v_group.access_control_enabled THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'guestId', fg.id,
        'guestName', fg.name,
        'publicToken', c.public_token,
        'eventTitle', v_group.event_title,
        'eventDate', v_group.event_date,
        'location', v_group.location,
        'checkedInAt', c.checked_in_at
      )
      ORDER BY fg.created_at, fg.id
    ),
    '[]'::jsonb
  )
  INTO v_passes
  FROM festi_guests fg
  INNER JOIN festi_access_credentials c ON c.guest_id = fg.id AND c.status = 'active'
  WHERE fg.group_id = v_group.group_id
    AND fg.status = 'confirmed';

  RETURN v_passes;
END;
$$;

-- 9. Check-in atômico server-side (FOR UPDATE previne entradas duplicadas simultâneas)
CREATE OR REPLACE FUNCTION atomic_festi_checkin(
  p_event_id uuid,
  p_token_digest text,
  p_actor_type text,
  p_actor_label text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event record;
  v_cred record;
  v_now timestamptz := now();
  v_actor_type text := CASE WHEN p_actor_type IN ('host', 'reception') THEN p_actor_type ELSE 'reception' END;
  v_actor_label text := LEFT(COALESCE(NULLIF(btrim(p_actor_label), ''), 'Recepção'), 80);
BEGIN
  SELECT id, owner_user_id, access_control_enabled, status
  INTO v_event
  FROM festi_events
  WHERE id = p_event_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'result', 'invalid', 'message', 'Evento não encontrado.');
  END IF;

  IF NOT v_event.access_control_enabled THEN
    RETURN jsonb_build_object('ok', false, 'result', 'access_disabled', 'message', 'O controle de acesso está desativado para este evento.');
  END IF;

  IF p_token_digest IS NULL OR char_length(p_token_digest) < 32 THEN
    RETURN jsonb_build_object('ok', false, 'result', 'invalid', 'message', 'Código de convite inválido.');
  END IF;

  SELECT c.id, c.event_id, c.owner_user_id, c.guest_id, c.status, c.checked_in_at,
         fg.name AS guest_name, fg.status AS guest_status
  INTO v_cred
  FROM festi_access_credentials c
  INNER JOIN festi_guests fg ON fg.id = c.guest_id
  WHERE c.token_digest = p_token_digest
  FOR UPDATE OF c;

  IF NOT FOUND THEN
    INSERT INTO festi_admission_logs (event_id, owner_user_id, action, actor_type, actor_label, reason)
    VALUES (v_event.id, v_event.owner_user_id, 'checkin_rejected', v_actor_type, v_actor_label, 'invalid_token');
    RETURN jsonb_build_object('ok', false, 'result', 'invalid', 'message', 'Código inválido ou não encontrado.');
  END IF;

  IF v_cred.event_id <> p_event_id THEN
    INSERT INTO festi_admission_logs (event_id, owner_user_id, action, actor_type, actor_label, reason)
    VALUES (v_event.id, v_event.owner_user_id, 'checkin_rejected', v_actor_type, v_actor_label, 'wrong_event');
    RETURN jsonb_build_object('ok', false, 'result', 'wrong_event', 'message', 'Este convite pertence a outro evento.');
  END IF;

  IF v_cred.status <> 'active' THEN
    INSERT INTO festi_admission_logs (event_id, owner_user_id, credential_id, guest_id, action, actor_type, actor_label, reason)
    VALUES (v_event.id, v_event.owner_user_id, v_cred.id, v_cred.guest_id, 'checkin_rejected', v_actor_type, v_actor_label, 'revoked');
    RETURN jsonb_build_object('ok', false, 'result', 'revoked', 'guestName', v_cred.guest_name, 'message', 'Este QR Code foi revogado ou reemitido.');
  END IF;

  IF v_cred.guest_status <> 'confirmed' THEN
    INSERT INTO festi_admission_logs (event_id, owner_user_id, credential_id, guest_id, action, actor_type, actor_label, reason)
    VALUES (v_event.id, v_event.owner_user_id, v_cred.id, v_cred.guest_id, 'checkin_rejected', v_actor_type, v_actor_label, 'not_confirmed');
    RETURN jsonb_build_object('ok', false, 'result', 'not_confirmed', 'guestName', v_cred.guest_name, 'message', 'Este convidado não está mais confirmado.');
  END IF;

  IF v_cred.checked_in_at IS NOT NULL THEN
    INSERT INTO festi_admission_logs (event_id, owner_user_id, credential_id, guest_id, action, actor_type, actor_label, reason)
    VALUES (v_event.id, v_event.owner_user_id, v_cred.id, v_cred.guest_id, 'checkin_duplicate', v_actor_type, v_actor_label, 'already_used');
    RETURN jsonb_build_object(
      'ok', false,
      'result', 'already_used',
      'guestId', v_cred.guest_id,
      'guestName', v_cred.guest_name,
      'checkedInAt', v_cred.checked_in_at,
      'message', 'Este convite já foi utilizado.'
    );
  END IF;

  UPDATE festi_access_credentials
  SET checked_in_at = v_now,
      checked_in_by = v_actor_label
  WHERE id = v_cred.id
    AND checked_in_at IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'result', 'already_used', 'guestId', v_cred.guest_id, 'guestName', v_cred.guest_name, 'message', 'Este convite já foi utilizado.');
  END IF;

  INSERT INTO festi_admission_logs (event_id, owner_user_id, credential_id, guest_id, action, actor_type, actor_label)
  VALUES (v_event.id, v_event.owner_user_id, v_cred.id, v_cred.guest_id, 'checkin_authorized', v_actor_type, v_actor_label);

  INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
  VALUES (v_event.owner_user_id, v_event.id, 'checkin_authorized', jsonb_build_object('actorType', v_actor_type));

  RETURN jsonb_build_object(
    'ok', true,
    'result', 'authorized',
    'guestId', v_cred.guest_id,
    'guestName', v_cred.guest_name,
    'checkedInAt', v_now,
    'message', 'Entrada autorizada!'
  );
END;
$$;

-- 10. Funções de sessão escopada para link de recepção (/recepcao?t=...)
CREATE OR REPLACE FUNCTION resolve_reception_session(
  p_staff_token_digest text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tok record;
  v_guests jsonb;
  v_total integer;
  v_entered integer;
BEGIN
  IF p_staff_token_digest IS NULL OR char_length(p_staff_token_digest) < 32 THEN
    RETURN NULL;
  END IF;

  SELECT rt.id, rt.event_id, rt.label, e.title, e.event_date, e.location, e.access_control_enabled
  INTO v_tok
  FROM festi_reception_tokens rt
  INNER JOIN festi_events e ON e.id = rt.event_id
  WHERE rt.token_digest = p_staff_token_digest
    AND rt.revoked_at IS NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'guestId', fg.id,
        'name', fg.name,
        'ageGroup', fg.age_group,
        'credentialId', c.id,
        'credentialStatus', c.status,
        'checkedInAt', c.checked_in_at,
        'checkedInBy', c.checked_in_by
      )
      ORDER BY lower(fg.name), fg.id
    ),
    '[]'::jsonb
  ),
  COUNT(*)::int,
  COUNT(*) FILTER (WHERE c.checked_in_at IS NOT NULL)::int
  INTO v_guests, v_total, v_entered
  FROM festi_guests fg
  LEFT JOIN festi_access_credentials c ON c.guest_id = fg.id AND c.status = 'active'
  WHERE fg.event_id = v_tok.event_id
    AND fg.status = 'confirmed';

  RETURN jsonb_build_object(
    'label', v_tok.label,
    'eventTitle', v_tok.title,
    'eventDate', v_tok.event_date,
    'location', v_tok.location,
    'accessControlEnabled', v_tok.access_control_enabled,
    'metrics', jsonb_build_object('confirmed', v_total, 'entered', v_entered, 'waiting', GREATEST(0, v_total - v_entered)),
    'guests', v_guests
  );
END;
$$;

CREATE OR REPLACE FUNCTION reception_checkin_by_token(
  p_staff_token_digest text,
  p_token_digest text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tok record;
BEGIN
  SELECT event_id, label INTO v_tok
  FROM festi_reception_tokens
  WHERE token_digest = p_staff_token_digest AND revoked_at IS NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'result', 'invalid_staff', 'message', 'Link de recepção inválido ou revogado.');
  END IF;

  RETURN atomic_festi_checkin(v_tok.event_id, p_token_digest, 'reception', v_tok.label);
END;
$$;

CREATE OR REPLACE FUNCTION reception_checkin_by_guest(
  p_staff_token_digest text,
  p_guest_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tok record;
  v_cred_digest text;
BEGIN
  SELECT event_id, label INTO v_tok
  FROM festi_reception_tokens
  WHERE token_digest = p_staff_token_digest AND revoked_at IS NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'result', 'invalid_staff', 'message', 'Link de recepção inválido ou revogado.');
  END IF;

  SELECT token_digest INTO v_cred_digest
  FROM festi_access_credentials
  WHERE event_id = v_tok.event_id AND guest_id = p_guest_id AND status = 'active'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'result', 'invalid', 'message', 'Convidado sem credencial ativa neste evento.');
  END IF;

  RETURN atomic_festi_checkin(v_tok.event_id, v_cred_digest, 'reception', v_tok.label);
END;
$$;

CREATE OR REPLACE FUNCTION reception_undo_checkin(
  p_staff_token_digest text,
  p_guest_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tok record;
  v_cred record;
  v_reason text := btrim(COALESCE(p_reason, ''));
BEGIN
  IF char_length(v_reason) < 3 OR char_length(v_reason) > 200 THEN
    RETURN jsonb_build_object('ok', false, 'result', 'invalid_reason', 'message', 'Informe o motivo do estorno (3 a 200 caracteres).');
  END IF;

  SELECT event_id, owner_user_id, label INTO v_tok
  FROM festi_reception_tokens
  WHERE token_digest = p_staff_token_digest AND revoked_at IS NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'result', 'invalid_staff', 'message', 'Link de recepção inválido ou revogado.');
  END IF;

  SELECT c.id, c.guest_id, c.checked_in_at, fg.name AS guest_name
  INTO v_cred
  FROM festi_access_credentials c
  INNER JOIN festi_guests fg ON fg.id = c.guest_id
  WHERE c.event_id = v_tok.event_id AND c.guest_id = p_guest_id AND c.status = 'active'
  FOR UPDATE OF c;

  IF NOT FOUND OR v_cred.checked_in_at IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'result', 'not_checked_in', 'message', 'Este convidado não possui entrada registrada.');
  END IF;

  UPDATE festi_access_credentials
  SET checked_in_at = NULL, checked_in_by = NULL
  WHERE id = v_cred.id;

  INSERT INTO festi_admission_logs (event_id, owner_user_id, credential_id, guest_id, action, actor_type, actor_label, reason)
  VALUES (v_tok.event_id, v_tok.owner_user_id, v_cred.id, v_cred.guest_id, 'checkin_undone', 'reception', v_tok.label, v_reason);

  INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
  VALUES (v_tok.owner_user_id, v_tok.event_id, 'checkin_undone', jsonb_build_object('actorType', 'reception'));

  RETURN jsonb_build_object('ok', true, 'result', 'undone', 'guestName', v_cred.guest_name, 'message', 'Entrada estornada.');
END;
$$;

REVOKE ALL ON FUNCTION resolve_public_invite(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION resolve_public_invite(text) TO festi_app;

REVOKE ALL ON FUNCTION sync_rsvp_group_credentials(text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sync_rsvp_group_credentials(text, text, jsonb) TO festi_app;

REVOKE ALL ON FUNCTION resolve_rsvp_group_passes(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION resolve_rsvp_group_passes(text, text) TO festi_app;

REVOKE ALL ON FUNCTION atomic_festi_checkin(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION atomic_festi_checkin(uuid, text, text, text) TO festi_app;

REVOKE ALL ON FUNCTION resolve_reception_session(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION resolve_reception_session(text) TO festi_app;

REVOKE ALL ON FUNCTION reception_checkin_by_token(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION reception_checkin_by_token(text, text) TO festi_app;

REVOKE ALL ON FUNCTION reception_checkin_by_guest(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION reception_checkin_by_guest(text, uuid) TO festi_app;

REVOKE ALL ON FUNCTION reception_undo_checkin(text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION reception_undo_checkin(text, uuid, text) TO festi_app;
