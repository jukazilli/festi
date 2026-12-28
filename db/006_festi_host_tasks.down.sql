-- Rollback da migration 006 (destrutivo para tarefas do anfitrião)
DROP TABLE IF EXISTS festi_event_tasks;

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
