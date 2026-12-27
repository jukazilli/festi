-- Rollback Migration 002: Remove convites, grupos RSVP, convidados e rate limit público
DROP FUNCTION IF EXISTS submit_public_rsvp(text, text, text, text, jsonb);
DROP FUNCTION IF EXISTS resolve_rsvp_group(text, text);
DROP FUNCTION IF EXISTS resolve_public_invite(text);
DROP FUNCTION IF EXISTS check_festi_public_rate_limit(text, integer, integer);

DROP TABLE IF EXISTS festi_guests;
DROP TABLE IF EXISTS festi_guest_groups;
DROP TABLE IF EXISTS festi_invites;
DROP TABLE IF EXISTS festi_public_rate_limits;

ALTER TABLE festi_event_audit_logs
  DROP CONSTRAINT IF EXISTS festi_event_audit_logs_action_check;

ALTER TABLE festi_event_audit_logs
  ADD CONSTRAINT festi_event_audit_logs_action_check
  CHECK (action IN ('event_created', 'event_updated', 'plan_saved', 'plan_imported'));
