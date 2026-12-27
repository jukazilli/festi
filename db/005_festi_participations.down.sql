-- Rollback Migration 005: Remove vinculação de participações RSVP à conta
DROP FUNCTION IF EXISTS list_user_participations(uuid);
DROP FUNCTION IF EXISTS claim_rsvp_participation(text, text, uuid);

DROP INDEX IF EXISTS festi_guest_groups_participant_idx;

ALTER TABLE festi_guest_groups
  DROP COLUMN IF EXISTS participant_user_id;
