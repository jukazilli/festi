-- Festi | Migration 006: Tarefas do anfitrião vinculadas ao evento (RLS por owner_user_id)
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
    'participation_claimed',
    'task_created',
    'task_updated',
    'task_deleted',
    'tasks_seeded'
  ));

-- 2. Tarefas do anfitrião por evento
CREATE TABLE IF NOT EXISTS festi_event_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES festi_events (id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 140),
  category text NOT NULL DEFAULT 'Geral' CHECK (char_length(btrim(category)) BETWEEN 1 AND 40),
  due_date date NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done')),
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS festi_event_tasks_event_idx
  ON festi_event_tasks (event_id, status, position, created_at);

CREATE INDEX IF NOT EXISTS festi_event_tasks_owner_idx
  ON festi_event_tasks (owner_user_id);

DROP TRIGGER IF EXISTS trg_festi_event_tasks_updated_at ON festi_event_tasks;
CREATE TRIGGER trg_festi_event_tasks_updated_at
  BEFORE UPDATE ON festi_event_tasks
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. Row-Level Security estrito
ALTER TABLE festi_event_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE festi_event_tasks FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS festi_event_tasks_owner_policy ON festi_event_tasks;
CREATE POLICY festi_event_tasks_owner_policy ON festi_event_tasks FOR ALL
  USING (owner_user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid))
  WITH CHECK (owner_user_id = (SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid));

-- 4. Privilégios mínimos para a role restrita do app
GRANT SELECT, INSERT, UPDATE, DELETE ON festi_event_tasks TO festi_app;
