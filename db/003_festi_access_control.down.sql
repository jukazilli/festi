-- Rollback Migration 003: Remove controle de acesso, logs de recepção e tokens de equipe
DROP FUNCTION IF EXISTS reception_undo_checkin(text, uuid, text);
DROP FUNCTION IF EXISTS reception_checkin_by_guest(text, uuid);
DROP FUNCTION IF EXISTS reception_checkin_by_token(text, text);
DROP FUNCTION IF EXISTS resolve_reception_session(text);
DROP FUNCTION IF EXISTS atomic_festi_checkin(uuid, text, text, text);
DROP FUNCTION IF EXISTS resolve_rsvp_group_passes(text, text);
DROP FUNCTION IF EXISTS sync_rsvp_group_credentials(text, text, jsonb);

DROP TABLE IF EXISTS festi_reception_tokens;
DROP TABLE IF EXISTS festi_admission_logs;
DROP TABLE IF EXISTS festi_access_credentials;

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
