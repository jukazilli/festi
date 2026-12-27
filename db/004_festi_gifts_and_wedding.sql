-- Festi | Migration 004: Lista de presentes (reserva atômica sem pagamento) e Planejador de casamento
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
    'wedding_saved'
  ));

-- 2. Lista de presentes vinculada 1:1 ao evento
CREATE TABLE IF NOT EXISTS festi_gift_lists (
  event_id uuid PRIMARY KEY REFERENCES festi_events (id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL,
  public_token text NOT NULL UNIQUE CHECK (char_length(public_token) BETWEEN 24 AND 128),
  token_digest text NOT NULL UNIQUE CHECK (char_length(token_digest) BETWEEN 32 AND 128),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 500),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS festi_gift_lists_owner_idx ON festi_gift_lists (owner_user_id);

DROP TRIGGER IF EXISTS trg_festi_gift_lists_updated_at ON festi_gift_lists;
CREATE TRIGGER trg_festi_gift_lists_updated_at
  BEFORE UPDATE ON festi_gift_lists
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. Itens da lista de presentes
CREATE TABLE IF NOT EXISTS festi_gift_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES festi_gift_lists (event_id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  product_url text NOT NULL DEFAULT '' CHECK (char_length(product_url) <= 400),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 240),
  desired_qty integer NOT NULL DEFAULT 1 CHECK (desired_qty BETWEEN 1 AND 100),
  reserved_qty integer NOT NULL DEFAULT 0 CHECK (reserved_qty >= 0 AND reserved_qty <= desired_qty),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS festi_gift_items_event_idx ON festi_gift_items (event_id);
CREATE INDEX IF NOT EXISTS festi_gift_items_owner_idx ON festi_gift_items (owner_user_id);

DROP TRIGGER IF EXISTS trg_festi_gift_items_updated_at ON festi_gift_items;
CREATE TRIGGER trg_festi_gift_items_updated_at
  BEFORE UPDATE ON festi_gift_items
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 4. Reservas individuais de presentes (hash-only do token de cancelamento)
CREATE TABLE IF NOT EXISTS festi_gift_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_item_id uuid NOT NULL REFERENCES festi_gift_items (id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES festi_gift_lists (event_id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL,
  reserver_name text NOT NULL CHECK (char_length(btrim(reserver_name)) BETWEEN 1 AND 100),
  qty integer NOT NULL CHECK (qty BETWEEN 1 AND 100),
  cancel_token_digest text NOT NULL UNIQUE CHECK (char_length(cancel_token_digest) BETWEEN 32 AND 128),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz
);

CREATE INDEX IF NOT EXISTS festi_gift_reservations_item_idx ON festi_gift_reservations (gift_item_id);
CREATE INDEX IF NOT EXISTS festi_gift_reservations_event_idx ON festi_gift_reservations (event_id);
CREATE INDEX IF NOT EXISTS festi_gift_reservations_owner_idx ON festi_gift_reservations (owner_user_id);

-- 5. Planejamento especializado de casamento (1:1 por evento kind='wedding')
CREATE TABLE IF NOT EXISTS festi_wedding_plans (
  event_id uuid PRIMARY KEY REFERENCES festi_events (id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL,
  ceremony_location text NOT NULL DEFAULT '' CHECK (char_length(ceremony_location) <= 160),
  reception_location text NOT NULL DEFAULT '' CHECK (char_length(reception_location) <= 160),
  estimated_guests integer CHECK (estimated_guests IS NULL OR (estimated_guests BETWEEN 1 AND 10000)),
  budget_cents bigint CHECK (budget_cents IS NULL OR (budget_cents >= 0 AND budget_cents <= 100000000000)),
  tasks jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(tasks) = 'array'),
  vendors jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(vendors) = 'array'),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS festi_wedding_plans_owner_idx ON festi_wedding_plans (owner_user_id);

DROP TRIGGER IF EXISTS trg_festi_wedding_plans_updated_at ON festi_wedding_plans;
CREATE TRIGGER trg_festi_wedding_plans_updated_at
  BEFORE UPDATE ON festi_wedding_plans
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 6. Row Level Security (ENABLE + FORCE)
DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'festi_gift_lists',
    'festi_gift_items',
    'festi_gift_reservations',
    'festi_wedding_plans'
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

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  festi_gift_lists,
  festi_gift_items,
  festi_gift_reservations,
  festi_wedding_plans
TO festi_app;

-- 7. Funções SECURITY DEFINER mínimas para lista pública de presentes
CREATE OR REPLACE FUNCTION resolve_public_gift_list(
  p_token_digest text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_list record;
  v_items jsonb;
BEGIN
  IF p_token_digest IS NULL OR char_length(p_token_digest) < 32 THEN
    RETURN NULL;
  END IF;

  SELECT l.event_id, l.title, l.description, l.is_active, e.event_date
  INTO v_list
  FROM festi_gift_lists l
  INNER JOIN festi_events e ON e.id = l.event_id
  WHERE l.token_digest = p_token_digest
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- NUNCA retorna nomes de quem reservou nem owner_user_id
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', gi.id,
        'name', gi.name,
        'productUrl', gi.product_url,
        'notes', gi.notes,
        'desiredQty', gi.desired_qty,
        'reservedQty', gi.reserved_qty,
        'availableQty', GREATEST(0, gi.desired_qty - gi.reserved_qty)
      )
      ORDER BY gi.created_at, gi.id
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM festi_gift_items gi
  WHERE gi.event_id = v_list.event_id;

  RETURN jsonb_build_object(
    'title', v_list.title,
    'description', v_list.description,
    'isActive', v_list.is_active,
    'eventDate', v_list.event_date,
    'items', v_items
  );
END;
$$;

CREATE OR REPLACE FUNCTION reserve_public_gift_item(
  p_list_token_digest text,
  p_item_id uuid,
  p_reserver_name text,
  p_qty integer,
  p_cancel_token_digest text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_list record;
  v_item record;
  v_name text := btrim(COALESCE(p_reserver_name, ''));
  v_res_id uuid;
BEGIN
  IF char_length(v_name) < 1 OR char_length(v_name) > 100 THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'invalid_name');
  END IF;
  IF p_qty IS NULL OR p_qty < 1 OR p_qty > 100 THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'invalid_qty');
  END IF;
  IF p_cancel_token_digest IS NULL OR char_length(p_cancel_token_digest) < 32 THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'invalid_token');
  END IF;

  SELECT event_id, owner_user_id, is_active
  INTO v_list
  FROM festi_gift_lists
  WHERE token_digest = p_list_token_digest
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'list_not_found');
  END IF;
  IF NOT v_list.is_active THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'list_closed');
  END IF;

  -- Lock atômico evita corrida na última unidade
  SELECT id, name, desired_qty, reserved_qty
  INTO v_item
  FROM festi_gift_items
  WHERE id = p_item_id AND event_id = v_list.event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'item_not_found');
  END IF;

  IF v_item.reserved_qty + p_qty > v_item.desired_qty THEN
    RETURN jsonb_build_object(
      'ok', false,
      'errorCode', 'insufficient_qty',
      'availableQty', GREATEST(0, v_item.desired_qty - v_item.reserved_qty)
    );
  END IF;

  UPDATE festi_gift_items
  SET reserved_qty = reserved_qty + p_qty
  WHERE id = v_item.id;

  INSERT INTO festi_gift_reservations (
    gift_item_id, event_id, owner_user_id, reserver_name, qty, cancel_token_digest, status
  )
  VALUES (
    v_item.id, v_list.event_id, v_list.owner_user_id, v_name, p_qty, p_cancel_token_digest, 'active'
  )
  RETURNING id INTO v_res_id;

  INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
  VALUES (v_list.owner_user_id, v_list.event_id, 'gift_reserved', jsonb_build_object('qty', p_qty));

  RETURN jsonb_build_object(
    'ok', true,
    'reservationId', v_res_id,
    'itemName', v_item.name,
    'qty', p_qty
  );
END;
$$;

CREATE OR REPLACE FUNCTION cancel_public_gift_reservation(
  p_list_token_digest text,
  p_cancel_token_digest text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_list_event_id uuid;
  v_res record;
BEGIN
  SELECT event_id INTO v_list_event_id
  FROM festi_gift_lists
  WHERE token_digest = p_list_token_digest
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'list_not_found');
  END IF;

  SELECT r.id, r.gift_item_id, r.event_id, r.owner_user_id, r.qty, r.status
  INTO v_res
  FROM festi_gift_reservations r
  WHERE r.event_id = v_list_event_id
    AND r.cancel_token_digest = p_cancel_token_digest
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'reservation_not_found');
  END IF;
  IF v_res.status <> 'active' THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'already_cancelled');
  END IF;

  UPDATE festi_gift_reservations
  SET status = 'cancelled', cancelled_at = now()
  WHERE id = v_res.id;

  UPDATE festi_gift_items
  SET reserved_qty = GREATEST(0, reserved_qty - v_res.qty)
  WHERE id = v_res.gift_item_id;

  INSERT INTO festi_event_audit_logs (owner_user_id, event_id, action, metadata)
  VALUES (v_res.owner_user_id, v_res.event_id, 'gift_reservation_cancelled', jsonb_build_object('qty', v_res.qty));

  RETURN jsonb_build_object('ok', true, 'qty', v_res.qty);
END;
$$;

REVOKE ALL ON FUNCTION resolve_public_gift_list(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION resolve_public_gift_list(text) TO festi_app;

REVOKE ALL ON FUNCTION reserve_public_gift_item(text, uuid, text, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION reserve_public_gift_item(text, uuid, text, integer, text) TO festi_app;

REVOKE ALL ON FUNCTION cancel_public_gift_reservation(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cancel_public_gift_reservation(text, text) TO festi_app;
