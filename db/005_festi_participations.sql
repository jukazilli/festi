-- Festi | Migration 005: Vinculação de participações RSVP à conta do convidado ("Meus eventos -> Participei")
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
    'reception_link_revoked',
    'gift_list_saved',
    'gift_item_added',
    'gift_item_deleted',
    'gift_reserved',
    'gift_reservation_cancelled',
    'wedding_saved',
    'participation_claimed'
  ));

-- 2. Coluna opcional para vincular grupo RSVP ao usuário autenticado
ALTER TABLE festi_guest_groups
  ADD COLUMN IF NOT EXISTS participant_user_id uuid NULL;

CREATE INDEX IF NOT EXISTS festi_guest_groups_participant_idx
  ON festi_guest_groups (participant_user_id)
  WHERE participant_user_id IS NOT NULL;

-- 3. Vincula um grupo RSVP à conta autenticada mediante posse de inviteToken + manageToken privado
CREATE OR REPLACE FUNCTION claim_rsvp_participation(
  p_invite_token_digest text,
  p_manage_token_digest text,
  p_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_group record;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'invalid_user');
  END IF;
  IF p_invite_token_digest IS NULL OR char_length(p_invite_token_digest) < 32
     OR p_manage_token_digest IS NULL OR char_length(p_manage_token_digest) < 32 THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'not_found');
  END IF;

  SELECT g.id, g.event_id, g.owner_user_id, g.participant_user_id
  INTO v_group
  FROM festi_guest_groups g
  INNER JOIN festi_invites i ON i.event_id = g.event_id
  WHERE i.token_digest = p_invite_token_digest
    AND g.manage_token_digest = p_manage_token_digest
  FOR UPDATE OF g;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'not_found');
  END IF;

  IF v_group.participant_user_id IS NOT NULL AND v_group.participant_user_id <> p_user_id THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'already_claimed');
  END IF;

  IF v_group.participant_user_id IS NULL THEN
    UPDATE festi_guest_groups
    SET participant_user_id = p_user_id,
        updated_at = now()
    WHERE id = v_group.id;

    INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
    VALUES (v_group.owner_user_id, v_group.event_id, 'participation_claimed', '{}'::jsonb);
  END IF;

  RETURN jsonb_build_object('ok', true, 'groupId', v_group.id);
END;
$$;

-- 4. Lista participações do usuário autenticado (somente próprio grupo e próprios passes, zero PII de terceiros)
CREATE OR REPLACE FUNCTION list_user_participations(
  p_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'groupId', g.id,
        'eventTitle', e.title,
        'eventDate', COALESCE(i.event_date, e.event_date),
        'location', COALESCE(NULLIF(i.location, ''), e.location),
        'eventType', e.event_type,
        'accessControlEnabled', e.access_control_enabled,
        'invitePublicToken', i.public_token,
        'members', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', fg.id,
              'name', fg.name,
              'ageGroup', fg.age_group,
              'status', fg.status
            )
            ORDER BY fg.created_at, fg.id
          )
          FROM festi_guests fg
          WHERE fg.group_id = g.id
        ), '[]'::jsonb),
        'passes', CASE WHEN e.access_control_enabled THEN COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'guestId', fg.id,
              'guestName', fg.name,
              'publicToken', c.public_token,
              'eventTitle', e.title,
              'eventDate', COALESCE(i.event_date, e.event_date),
              'location', COALESCE(NULLIF(i.location, ''), e.location),
              'checkedInAt', c.checked_in_at
            )
            ORDER BY fg.created_at, fg.id
          )
          FROM festi_guests fg
          INNER JOIN festi_access_credentials c ON c.guest_id = fg.id AND c.status = 'active'
          WHERE fg.group_id = g.id AND fg.status = 'confirmed'
        ), '[]'::jsonb) ELSE '[]'::jsonb END
      )
      ORDER BY COALESCE(i.event_date, e.event_date) ASC NULLS LAST, g.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_result
  FROM festi_guest_groups g
  INNER JOIN festi_events e ON e.id = g.event_id
  LEFT JOIN festi_invites i ON i.event_id = g.event_id
  WHERE g.participant_user_id = p_user_id;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION claim_rsvp_participation(text, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION claim_rsvp_participation(text, text, uuid) TO festi_app;

REVOKE ALL ON FUNCTION list_user_participations(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION list_user_participations(uuid) TO festi_app;
