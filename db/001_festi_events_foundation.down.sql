-- Festi | Rollback de 001_festi_events_foundation.sql
-- ATENÇÃO: remove todas as tabelas de eventos/planejamentos do Festi. Use apenas em rollback controlado.

DROP TABLE IF EXISTS festi_event_audit_logs;
DROP TABLE IF EXISTS festi_event_plans;
DROP TABLE IF EXISTS festi_events;
DROP FUNCTION IF EXISTS set_updated_at();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'festi_app') THEN
    REVOKE ALL ON SCHEMA public FROM festi_app;
  END IF;
END;
$$;
