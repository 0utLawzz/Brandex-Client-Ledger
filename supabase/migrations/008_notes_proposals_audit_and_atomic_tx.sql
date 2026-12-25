-- ============================================================
-- BRANDEX CLIENT LEDGER — Migration 008 (Additive & Idempotent)
-- Private internal notes/reminders, next-stage proposals,
-- append-only ledger activity audit log, staff role enforcement,
-- transactional/idempotent posting RPCs, and read-only case
-- financial summary RPC for approved linked applications.
--
-- SAFETY NOTES:
--   * Additive only. Do NOT replay migrations 001–007 blindly.
--   * Does NOT modify or overwrite existing public.audit_logs.
--   * Does NOT backfill legacy blank receipt_no (4,083 rows)
--     or undated legacy rows (2,214 rows).
--   * Does NOT delete or mutate existing financial history.
--   * Test on a non-production branch/restore first!
--
-- OWNER BOOTSTRAP (run ONCE right after applying 008, replacing
-- UUID/name with your actual auth.users ID):
--   INSERT INTO public.ledger_staff_roles (user_id, role, display_name, is_active)
--   VALUES ('0688de86-f258-4e92-ab8e-6764638ba27e', 'owner', 'Brandex Owner', true)
--   ON CONFLICT (user_id) DO UPDATE SET role = 'owner', is_active = true;
--
-- Additional office users (2–3 staff):
--   role = 'authorized' (can post, edit/void with reason, convert proposals)
--   role = 'staff'      (can view, add notes/proposals, post new charges/receipts)
--   role = 'viewer'     (read-only office access)
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. STAFF ROLES TABLE (server-enforced privileges, no browser PIN)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ledger_staff_roles (
  user_id      uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role         text NOT NULL CHECK (role IN ('owner', 'authorized', 'staff', 'viewer')),
  display_name text,
  is_active    boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.ledger_staff_roles IS
  'Server-side role assignments for Brandex Client Ledger office users (owner, authorized, staff, viewer).';

DROP TRIGGER IF EXISTS trg_ledger_staff_roles_updated ON public.ledger_staff_roles;
CREATE TRIGGER trg_ledger_staff_roles_updated
  BEFORE UPDATE ON public.ledger_staff_roles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.ledger_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT r.role
  FROM public.ledger_staff_roles r
  WHERE r.user_id = auth.uid()
    AND r.is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_ledger_office_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(public.ledger_user_role() IN ('owner', 'authorized', 'staff', 'viewer'), false);
$$;

CREATE OR REPLACE FUNCTION public.is_ledger_writer()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(public.ledger_user_role() IN ('owner', 'authorized', 'staff'), false);
$$;

CREATE OR REPLACE FUNCTION public.is_ledger_authorized_editor()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(public.ledger_user_role() IN ('owner', 'authorized'), false);
$$;

CREATE OR REPLACE FUNCTION public.ledger_actor_email()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    NULLIF(btrim(auth.jwt() ->> 'email'), ''),
    (SELECT u.email FROM auth.users u WHERE u.id = auth.uid())
  );
$$;

ALTER TABLE public.ledger_staff_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ledger_roles_read_own_or_owner" ON public.ledger_staff_roles;
CREATE POLICY "ledger_roles_read_own_or_owner" ON public.ledger_staff_roles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.ledger_user_role() = 'owner');

DROP POLICY IF EXISTS "ledger_roles_owner_manage" ON public.ledger_staff_roles;
CREATE POLICY "ledger_roles_owner_manage" ON public.ledger_staff_roles
  FOR ALL TO authenticated
  USING (public.ledger_user_role() = 'owner')
  WITH CHECK (public.ledger_user_role() = 'owner');

REVOKE ALL ON public.ledger_staff_roles FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ledger_staff_roles TO authenticated;

REVOKE ALL ON FUNCTION public.ledger_user_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_ledger_office_user() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_ledger_writer() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_ledger_authorized_editor() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ledger_actor_email() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.ledger_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_ledger_office_user() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_ledger_writer() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_ledger_authorized_editor() TO authenticated;
-- Return only this caller's email for the invoker-side note/proposal audit trigger.
GRANT EXECUTE ON FUNCTION public.ledger_actor_email() TO authenticated;

-- ------------------------------------------------------------
-- 2. ADDITIVE COLUMNS ON ledger_entries (idempotency + audit meta)
--    Leaves all existing 11,277 legacy rows intact (NULL request_id).
-- ------------------------------------------------------------
ALTER TABLE public.ledger_entries
  ADD COLUMN IF NOT EXISTS request_id text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_by uuid;

COMMENT ON COLUMN public.ledger_entries.request_id IS
  'Client-generated unique idempotency key per intended transaction. NULL for legacy rows.';

CREATE UNIQUE INDEX IF NOT EXISTS idx_ledger_entries_request_id
  ON public.ledger_entries (request_id)
  WHERE request_id IS NOT NULL;

-- ------------------------------------------------------------
-- 3. APPEND-ONLY LEDGER ACTIVITY LOG (separate from public.audit_logs)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ledger_activity_log (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id    uuid,
  action      text NOT NULL CHECK (action IN ('insert', 'update', 'void', 'delete', 'proposal_convert')),
  actor_id    uuid,
  actor_email text,
  reason      text,
  before_data jsonb,
  after_data  jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.ledger_activity_log IS
  'Append-only office audit log for public.ledger_entries. Never included in client statements or exports.';

CREATE INDEX IF NOT EXISTS idx_ledger_activity_entry ON public.ledger_activity_log (entry_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_activity_created ON public.ledger_activity_log (created_at DESC);

CREATE OR REPLACE FUNCTION public.prevent_ledger_activity_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'ledger_activity_log is append-only; rows cannot be modified or deleted';
END;
$$;

DROP TRIGGER IF EXISTS trg_ledger_activity_immutable ON public.ledger_activity_log;
CREATE TRIGGER trg_ledger_activity_immutable
  BEFORE UPDATE OR DELETE ON public.ledger_activity_log
  FOR EACH ROW EXECUTE FUNCTION public.prevent_ledger_activity_mutation();

ALTER TABLE public.ledger_activity_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ledger_activity_office_select" ON public.ledger_activity_log;
CREATE POLICY "ledger_activity_office_select" ON public.ledger_activity_log
  FOR SELECT TO authenticated
  USING (public.is_ledger_office_user());

REVOKE ALL ON public.ledger_activity_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ledger_activity_log TO authenticated;

-- Audit trigger on public.ledger_entries
CREATE OR REPLACE FUNCTION public.ledger_entries_audit_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_action text;
  v_reason text;
  v_entry_id uuid;
  v_before jsonb;
  v_after jsonb;
BEGIN
  v_reason := NULLIF(btrim(current_setting('brandex.audit_reason', true)), '');

  IF TG_OP = 'INSERT' THEN
    v_action := COALESCE(NULLIF(btrim(current_setting('brandex.audit_action', true)), ''), 'insert');
    v_entry_id := NEW.id;
    v_before := NULL;
    v_after := to_jsonb(NEW);
  ELSIF TG_OP = 'UPDATE' THEN
    v_entry_id := NEW.id;
    v_before := to_jsonb(OLD);
    v_after := to_jsonb(NEW);
    IF OLD.voided_at IS NULL AND NEW.voided_at IS NOT NULL THEN
      v_action := 'void';
      v_reason := COALESCE(v_reason, NULLIF(btrim(NEW.void_reason), ''));
    ELSE
      v_action := 'update';
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    v_action := 'delete';
    v_entry_id := OLD.id;
    v_before := to_jsonb(OLD);
    v_after := NULL;
  END IF;

  INSERT INTO public.ledger_activity_log (entry_id, action, actor_id, actor_email, reason, before_data, after_data)
  VALUES (v_entry_id, v_action, auth.uid(), public.ledger_actor_email(), v_reason, v_before, v_after);

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ledger_entries_audit_trigger() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_ledger_entries_activity_audit ON public.ledger_entries;
CREATE TRIGGER trg_ledger_entries_activity_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.ledger_entries
  FOR EACH ROW EXECUTE FUNCTION public.ledger_entries_audit_trigger();

-- ------------------------------------------------------------
-- 4. PRIVATE INTERNAL NOTES / REMINDERS (never affects balances)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ledger_internal_notes (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id        uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  case_id          uuid REFERENCES public.cases(id) ON DELETE SET NULL,
  note_type        text NOT NULL DEFAULT 'note' CHECK (note_type IN ('note', 'reminder')),
  body             text NOT NULL CHECK (length(btrim(body)) > 0),
  due_date         date,
  status           text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  created_by       uuid DEFAULT auth.uid(),
  created_by_email text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.ledger_internal_notes IS
  'Private office-only notes and reminders attached to a client or case. Never exposed in client statements or exports.';

CREATE INDEX IF NOT EXISTS idx_internal_notes_client ON public.ledger_internal_notes (client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_internal_notes_case ON public.ledger_internal_notes (case_id) WHERE case_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.validate_client_case_pair()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_case_client uuid;
BEGIN
  IF NEW.case_id IS NOT NULL THEN
    SELECT c.client_id INTO v_case_client FROM public.cases c WHERE c.id = NEW.case_id;
    IF v_case_client IS NULL THEN
      RAISE EXCEPTION 'Selected case does not exist';
    END IF;
    IF v_case_client <> NEW.client_id THEN
      RAISE EXCEPTION 'Selected case does not belong to this client';
    END IF;
  END IF;
  NEW.updated_at := now();
  IF TG_OP = 'INSERT' AND NEW.created_by_email IS NULL THEN
    NEW.created_by_email := public.ledger_actor_email();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_internal_notes_validate ON public.ledger_internal_notes;
CREATE TRIGGER trg_internal_notes_validate
  BEFORE INSERT OR UPDATE ON public.ledger_internal_notes
  FOR EACH ROW EXECUTE FUNCTION public.validate_client_case_pair();

ALTER TABLE public.ledger_internal_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "internal_notes_office_select" ON public.ledger_internal_notes;
CREATE POLICY "internal_notes_office_select" ON public.ledger_internal_notes
  FOR SELECT TO authenticated
  USING (public.is_ledger_office_user());

DROP POLICY IF EXISTS "internal_notes_writer_insert" ON public.ledger_internal_notes;
CREATE POLICY "internal_notes_writer_insert" ON public.ledger_internal_notes
  FOR INSERT TO authenticated
  WITH CHECK (public.is_ledger_writer());

DROP POLICY IF EXISTS "internal_notes_writer_update" ON public.ledger_internal_notes;
CREATE POLICY "internal_notes_writer_update" ON public.ledger_internal_notes
  FOR UPDATE TO authenticated
  USING (public.is_ledger_writer())
  WITH CHECK (public.is_ledger_writer());

DROP POLICY IF EXISTS "internal_notes_editor_delete" ON public.ledger_internal_notes;
CREATE POLICY "internal_notes_editor_delete" ON public.ledger_internal_notes
  FOR DELETE TO authenticated
  USING (public.is_ledger_authorized_editor());

REVOKE ALL ON public.ledger_internal_notes FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ledger_internal_notes TO authenticated;

-- ------------------------------------------------------------
-- 5. NEXT-STAGE PROPOSALS / PAYMENT REQUESTS
--    Never changes due, received, or balance until converted!
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ledger_proposals (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id        uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  case_id          uuid REFERENCES public.cases(id) ON DELETE SET NULL,
  stage            text CHECK (stage IS NULL OR stage IN ('S1', 'S2', 'S3', 'S4')),
  title            text NOT NULL CHECK (length(btrim(title)) > 0),
  proposed_amount  numeric(14,2) NOT NULL CHECK (proposed_amount > 0),
  notes            text,
  status           text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
  decision_reason  text,
  charge_entry_id  uuid UNIQUE REFERENCES public.ledger_entries(id) ON DELETE RESTRICT,
  request_id       text UNIQUE,
  decided_at       timestamptz,
  decided_by       uuid,
  created_by       uuid DEFAULT auth.uid(),
  created_by_email text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.ledger_proposals IS
  'Internal draft next-stage proposals/payment requests. Does not affect ledger balances until explicitly converted to a charge.';

CREATE INDEX IF NOT EXISTS idx_proposals_client ON public.ledger_proposals (client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_proposals_case ON public.ledger_proposals (case_id) WHERE case_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_proposals_status ON public.ledger_proposals (status);

DROP TRIGGER IF EXISTS trg_proposals_validate ON public.ledger_proposals;
CREATE TRIGGER trg_proposals_validate
  BEFORE INSERT OR UPDATE ON public.ledger_proposals
  FOR EACH ROW EXECUTE FUNCTION public.validate_client_case_pair();

ALTER TABLE public.ledger_proposals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "proposals_office_select" ON public.ledger_proposals;
CREATE POLICY "proposals_office_select" ON public.ledger_proposals
  FOR SELECT TO authenticated
  USING (public.is_ledger_office_user());

DROP POLICY IF EXISTS "proposals_writer_insert" ON public.ledger_proposals;
CREATE POLICY "proposals_writer_insert" ON public.ledger_proposals
  FOR INSERT TO authenticated
  WITH CHECK (public.is_ledger_writer() AND status = 'pending' AND charge_entry_id IS NULL);

-- Keep status transitions and charge linking strictly via RPCs or authorized editors.
DROP POLICY IF EXISTS "proposals_editor_update" ON public.ledger_proposals;
CREATE POLICY "proposals_editor_update" ON public.ledger_proposals
  FOR UPDATE TO authenticated
  USING (public.is_ledger_authorized_editor())
  WITH CHECK (public.is_ledger_authorized_editor());

REVOKE ALL ON public.ledger_proposals FROM PUBLIC, anon;
REVOKE INSERT, UPDATE ON public.ledger_proposals FROM authenticated;
GRANT SELECT ON public.ledger_proposals TO authenticated;
GRANT INSERT (client_id, case_id, stage, title, proposed_amount, notes, status) ON public.ledger_proposals TO authenticated;

-- Derived view showing payment state from real active linked receipts.
CREATE OR REPLACE VIEW public.ledger_proposals_with_status
WITH (security_invoker = true)
AS
SELECT
  p.*,
  c.amount_due AS charged_amount,
  c.voided_at AS charge_voided_at,
  COALESCE(rec.paid_amount, 0)::numeric(14,2) AS paid_amount,
  CASE
    WHEN p.status IN ('declined', 'cancelled') THEN p.status
    WHEN p.charge_entry_id IS NULL THEN p.status
    WHEN c.voided_at IS NOT NULL THEN 'accepted'
    WHEN COALESCE(rec.paid_amount, 0) >= COALESCE(c.amount_due, 0) AND COALESCE(c.amount_due, 0) > 0 THEN 'paid'
    WHEN COALESCE(rec.paid_amount, 0) > 0 THEN 'partially_paid'
    ELSE 'accepted'
  END AS payment_state
FROM public.ledger_proposals p
LEFT JOIN public.ledger_entries c ON c.id = p.charge_entry_id
LEFT JOIN LATERAL (
  SELECT COALESCE(SUM(r.amount_received), 0) AS paid_amount
  FROM public.ledger_entries r
  WHERE r.entry_type = 'receiving'
    AND r.voided_at IS NULL
    AND r.linked_entry_id = p.charge_entry_id
) rec ON p.charge_entry_id IS NOT NULL;

REVOKE ALL ON public.ledger_proposals_with_status FROM PUBLIC, anon;
GRANT SELECT ON public.ledger_proposals_with_status TO authenticated;

-- ------------------------------------------------------------
-- 6. LOCK DOWN DIRECT ledger_entries MUTATIONS
--    Normal staff may insert via RPC; edits/voids require authorized role.
-- ------------------------------------------------------------
DROP POLICY IF EXISTS "staff_all_ledger" ON public.ledger_entries;
DROP POLICY IF EXISTS "ledger_select_authenticated" ON public.ledger_entries;
DROP POLICY IF EXISTS "ledger_insert_writer" ON public.ledger_entries;
DROP POLICY IF EXISTS "ledger_update_authorized" ON public.ledger_entries;

CREATE POLICY "ledger_select_authenticated" ON public.ledger_entries
  FOR SELECT TO authenticated
  USING (public.is_ledger_office_user());

CREATE POLICY "ledger_insert_writer" ON public.ledger_entries
  FOR INSERT TO authenticated
  WITH CHECK (public.is_ledger_writer());

CREATE POLICY "ledger_update_authorized" ON public.ledger_entries
  FOR UPDATE TO authenticated
  USING (public.is_ledger_authorized_editor())
  WITH CHECK (public.is_ledger_authorized_editor());

REVOKE DELETE ON public.ledger_entries FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE ON public.ledger_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ledger_entries TO authenticated;

-- ------------------------------------------------------------
-- 7. TRANSACTIONAL & IDEMPOTENT POSTING RPCs
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.ledger_resolve_case(
  p_client_id uuid, p_tm text, p_class smallint DEFAULT NULL, p_folder text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp
AS $$
DECLARE
  v_ids uuid[];
  v_norm text := public.normalize_tm(p_tm);
  v_folder text := NULLIF(btrim(p_folder), '');
BEGIN
  IF v_norm IS NULL THEN RETURN NULL; END IF;
  -- Serialize by normalized TM while preserving existing legacy duplicates.
  PERFORM pg_advisory_xact_lock(hashtextextended('ledger-tm:' || v_norm, 0));
  SELECT array_agg(c.id) INTO v_ids
  FROM public.cases c
  WHERE c.tm_no_normalized = v_norm AND c.client_id = p_client_id
    AND (p_class IS NULL OR c.class_no = p_class OR c.class_no IS NULL)
    AND (v_folder IS NULL OR upper(btrim(c.folder_no)) = upper(v_folder) OR c.folder_no IS NULL);
  IF cardinality(v_ids) = 1 THEN RETURN v_ids[1]; END IF;
  IF cardinality(v_ids) > 1 THEN
    RAISE EXCEPTION 'Multiple cases match this trademark for this client; specify the correct class and folder, or link the exact charge';
  END IF;
  IF EXISTS(SELECT 1 FROM public.cases c WHERE c.tm_no_normalized = v_norm AND c.client_id = p_client_id) THEN
    RAISE EXCEPTION 'Trademark exists for this client with different class or folder. Verify the original case; no record was changed';
  END IF;
  IF EXISTS(SELECT 1 FROM public.cases c WHERE c.tm_no_normalized = v_norm) THEN
    RAISE EXCEPTION 'Trademark exists under a different client. Select its verified client; no record was changed';
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.ledger_resolve_case(uuid,text,smallint,text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.ledger_validate_forward_charge(p_case_id uuid,p_stage text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE v_highest int; v_want int; v_status jsonb;
BEGIN
  IF p_case_id IS NULL OR p_stage IS NULL THEN RETURN; END IF;
  PERFORM 1 FROM public.cases WHERE id=p_case_id FOR UPDATE;
  SELECT max(array_position(ARRAY['S1','S2','S3','S4'],stage)) INTO v_highest
  FROM public.ledger_entries WHERE case_id=p_case_id AND entry_type='charge' AND voided_at IS NULL;
  v_want := array_position(ARRAY['S1','S2','S3','S4'],p_stage);
  IF v_highest IS NULL THEN RETURN; END IF;
  IF v_want < v_highest OR v_want > v_highest+1 THEN RAISE EXCEPTION 'Case stages must proceed forward from the actual existing stage'; END IF;
  v_status := public.ledger_case_stage_status(p_case_id);
  IF v_want > v_highest AND NOT COALESCE((v_status -> ('S'||v_highest::text) ->> 'paid')::boolean,false) THEN
    RAISE EXCEPTION 'Previous stage must be fully cleared before posting the next stage';
  END IF;
  IF v_want = v_highest AND COALESCE((v_status -> p_stage ->> 'paid')::boolean,false) THEN
    RAISE EXCEPTION 'This stage is already cleared. Select the next forward stage';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.ledger_validate_forward_charge(uuid,text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.ledger_post_charge(
  p_client_id        uuid,
  p_tm_no            text DEFAULT NULL,
  p_folder_no        text DEFAULT NULL,
  p_application_name text DEFAULT NULL,
  p_class_no         smallint DEFAULT NULL,
  p_stage            text DEFAULT 'S1',
  p_entry_date       date DEFAULT CURRENT_DATE,
  p_amount           numeric DEFAULT NULL,
  p_details          text DEFAULT NULL,
  p_evidence_path    text DEFAULT NULL,
  p_request_id       text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_req_id text := NULLIF(btrim(p_request_id), '');
  v_tm text := NULLIF(btrim(p_tm_no), '');
  v_tm_norm text := public.normalize_tm(v_tm);
  v_folder text := NULLIF(btrim(p_folder_no), '');
  v_app text := NULLIF(btrim(p_application_name), '');
  v_existing_entry public.ledger_entries%ROWTYPE;
  v_client_active boolean;
  v_case_id uuid;
  v_case_owner uuid;
  v_case_app text;
  v_new_entry public.ledger_entries%ROWTYPE;
BEGIN
  IF NOT public.is_ledger_writer() THEN
    RAISE EXCEPTION 'Unauthorized: your account does not have permission to post charges';
  END IF;

  IF v_req_id IS NULL THEN
    RAISE EXCEPTION 'Transaction request ID is required';
  END IF;

  -- Idempotency check: return existing entry on retry / double click.
  SELECT * INTO v_existing_entry
  FROM public.ledger_entries
  WHERE request_id = v_req_id
  LIMIT 1;
  IF FOUND THEN
    IF v_existing_entry.client_id IS DISTINCT FROM p_client_id OR v_existing_entry.entry_type <> 'charge'
       OR v_existing_entry.amount_due IS DISTINCT FROM round(p_amount,2)
       OR v_existing_entry.stage IS DISTINCT FROM p_stage THEN
      RAISE EXCEPTION 'Request ID belongs to a different charge; create a new request';
    END IF;
    RETURN jsonb_build_object('entry', to_jsonb(v_existing_entry), 'case_id', v_existing_entry.case_id, 'duplicate', true);
  END IF;

  IF p_client_id IS NULL THEN
    RAISE EXCEPTION 'Client is required';
  END IF;

  SELECT c.is_active INTO v_client_active FROM public.clients c WHERE c.id = p_client_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Client account not found';
  END IF;
  IF v_client_active IS FALSE THEN
    RAISE EXCEPTION 'This client account is inactive. Restore it before posting a charge';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 999999999999 THEN
    RAISE EXCEPTION 'A positive charge amount is required';
  END IF;

  IF p_stage IS NULL OR p_stage NOT IN ('S1', 'S2', 'S3', 'S4') THEN
    RAISE EXCEPTION 'Valid stage (S1, S2, S3, or S4) is required';
  END IF;

  IF p_stage <> 'S1' AND v_tm_norm IS NULL THEN
    RAISE EXCEPTION 'Trademark number is required for stage %', p_stage;
  END IF;

  IF p_class_no IS NOT NULL AND (p_class_no < 1 OR p_class_no > 45) THEN
    RAISE EXCEPTION 'Class number must be between 1 and 45';
  END IF;

  -- Match selected client and provided class/folder; never overwrite case identity.
  IF v_tm_norm IS NOT NULL THEN
    v_case_id := public.ledger_resolve_case(p_client_id, v_tm, p_class_no, v_folder);
  END IF;
  IF v_case_id IS NULL THEN
    INSERT INTO public.cases (client_id, tm_no, folder_no, application_name, class_no)
    VALUES (p_client_id, v_tm, v_folder, v_app, p_class_no)
    RETURNING id INTO v_case_id;
  END IF;
  PERFORM public.ledger_validate_forward_charge(v_case_id,p_stage);

  PERFORM set_config('brandex.audit_reason', 'New charge posted', true);
  PERFORM set_config('brandex.audit_action', 'insert', true);

  INSERT INTO public.ledger_entries (
    client_id, case_id, entry_date, entry_type, stage, details,
    amount_due, evidence_path, request_id
  )
  VALUES (
    p_client_id,
    v_case_id,
    COALESCE(p_entry_date, CURRENT_DATE),
    'charge',
    p_stage,
    COALESCE(NULLIF(btrim(p_details), ''), 'Stage ' || p_stage || ' fee'),
    round(p_amount, 2),
    NULLIF(btrim(p_evidence_path), ''),
    v_req_id
  )
  RETURNING * INTO v_new_entry;

  RETURN jsonb_build_object('entry', to_jsonb(v_new_entry), 'case_id', v_case_id, 'duplicate', false);
EXCEPTION
  WHEN unique_violation THEN
    SELECT * INTO v_existing_entry FROM public.ledger_entries WHERE request_id = v_req_id LIMIT 1;
    IF FOUND THEN
      IF v_existing_entry.client_id IS DISTINCT FROM p_client_id OR v_existing_entry.entry_type <> 'charge'
         OR v_existing_entry.amount_due IS DISTINCT FROM round(p_amount,2)
         OR v_existing_entry.stage IS DISTINCT FROM p_stage THEN
        RAISE EXCEPTION 'Request ID belongs to a different charge; create a new request';
      END IF;
      RETURN jsonb_build_object('entry', to_jsonb(v_existing_entry), 'case_id', v_existing_entry.case_id, 'duplicate', true);
    END IF;
    RAISE;
END;
$$;

CREATE OR REPLACE FUNCTION public.ledger_post_receiving(
  p_client_id       uuid,
  p_tm_no           text DEFAULT NULL,
  p_stage           text DEFAULT NULL,
  p_entry_date      date DEFAULT CURRENT_DATE,
  p_amount          numeric DEFAULT NULL,
  p_payment_method  text DEFAULT 'Cash',
  p_details         text DEFAULT NULL,
  p_receipt_no      text DEFAULT NULL,
  p_linked_entry_id uuid DEFAULT NULL,
  p_request_id      text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_req_id text := NULLIF(btrim(p_request_id), '');
  v_tm text := NULLIF(btrim(p_tm_no), '');
  v_tm_norm text := public.normalize_tm(v_tm);
  v_stage text := NULLIF(btrim(p_stage), '');
  v_existing_entry public.ledger_entries%ROWTYPE;
  v_client_active boolean;
  v_case_id uuid;
  v_case_owner uuid;
  v_linked public.ledger_entries%ROWTYPE;
  v_new_entry public.ledger_entries%ROWTYPE;
BEGIN
  IF NOT public.is_ledger_writer() THEN
    RAISE EXCEPTION 'Unauthorized: your account does not have permission to post payments';
  END IF;

  IF v_req_id IS NULL THEN
    RAISE EXCEPTION 'Transaction request ID is required';
  END IF;

  SELECT * INTO v_existing_entry
  FROM public.ledger_entries
  WHERE request_id = v_req_id
  LIMIT 1;
  IF FOUND THEN
    IF v_existing_entry.client_id IS DISTINCT FROM p_client_id OR v_existing_entry.entry_type <> 'receiving'
       OR v_existing_entry.amount_received IS DISTINCT FROM round(p_amount,2)
       OR v_existing_entry.linked_entry_id IS DISTINCT FROM p_linked_entry_id THEN
      RAISE EXCEPTION 'Request ID belongs to a different payment; create a new request';
    END IF;
    RETURN jsonb_build_object('entry', to_jsonb(v_existing_entry), 'case_id', v_existing_entry.case_id, 'duplicate', true);
  END IF;

  IF p_client_id IS NULL THEN
    RAISE EXCEPTION 'Client is required';
  END IF;

  SELECT c.is_active INTO v_client_active FROM public.clients c WHERE c.id = p_client_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Client account not found';
  END IF;
  IF v_client_active IS FALSE THEN
    RAISE EXCEPTION 'This client account is inactive. Restore it before posting a payment';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 999999999999 THEN
    RAISE EXCEPTION 'A positive payment amount is required';
  END IF;

  IF v_stage IS NOT NULL AND v_stage NOT IN ('S1', 'S2', 'S3', 'S4') THEN
    RAISE EXCEPTION 'Invalid stage value';
  END IF;

  -- Strictly validate linked charge — NEVER drop linked_entry_id or retry unlinked!
  IF p_linked_entry_id IS NOT NULL THEN
    SELECT * INTO v_linked FROM public.ledger_entries WHERE id = p_linked_entry_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Linked charge entry was not found. Refresh the ledger and try again';
    END IF;
    IF v_linked.entry_type <> 'charge' THEN
      RAISE EXCEPTION 'Payments can only be linked to a charge entry';
    END IF;
    IF v_linked.voided_at IS NOT NULL THEN
      RAISE EXCEPTION 'Cannot link a payment to a voided charge';
    END IF;
    IF v_linked.client_id <> p_client_id THEN
      RAISE EXCEPTION 'Linked charge belongs to a different client account';
    END IF;
    v_case_id := v_linked.case_id;
    IF v_stage IS NOT NULL AND v_stage IS DISTINCT FROM v_linked.stage THEN
      RAISE EXCEPTION 'Payment stage does not match the linked charge';
    END IF;
    v_stage := v_linked.stage;
    IF v_tm_norm IS NOT NULL AND NOT EXISTS(
      SELECT 1 FROM public.cases c WHERE c.id=v_case_id AND c.client_id=p_client_id AND c.tm_no_normalized=v_tm_norm
    ) THEN
      RAISE EXCEPTION 'Trademark number does not match the exact linked charge case';
    END IF;
  ELSIF v_tm_norm IS NOT NULL THEN
    v_case_id := public.ledger_resolve_case(p_client_id, v_tm);
    IF v_case_id IS NULL THEN
      INSERT INTO public.cases (client_id, tm_no) VALUES (p_client_id, v_tm) RETURNING id INTO v_case_id;
    END IF;
  END IF;

  PERFORM set_config('brandex.audit_reason', 'Payment received', true);
  PERFORM set_config('brandex.audit_action', 'insert', true);

  INSERT INTO public.ledger_entries (
    client_id, case_id, entry_date, entry_type, stage, details,
    amount_received, payment_method, receipt_no, linked_entry_id, request_id
  )
  VALUES (
    p_client_id,
    v_case_id,
    COALESCE(p_entry_date, CURRENT_DATE),
    'receiving',
    v_stage,
    COALESCE(NULLIF(btrim(p_details), ''), 'Payment received'),
    round(p_amount, 2),
    COALESCE(NULLIF(btrim(p_payment_method), ''), 'Cash'),
    NULLIF(btrim(p_receipt_no), ''),
    p_linked_entry_id,
    v_req_id
  )
  RETURNING * INTO v_new_entry;

  RETURN jsonb_build_object('entry', to_jsonb(v_new_entry), 'case_id', v_case_id, 'duplicate', false);
EXCEPTION
  WHEN unique_violation THEN
    SELECT * INTO v_existing_entry FROM public.ledger_entries WHERE request_id = v_req_id LIMIT 1;
    IF FOUND THEN
      IF v_existing_entry.client_id IS DISTINCT FROM p_client_id OR v_existing_entry.entry_type <> 'receiving'
         OR v_existing_entry.amount_received IS DISTINCT FROM round(p_amount,2)
         OR v_existing_entry.linked_entry_id IS DISTINCT FROM p_linked_entry_id THEN
        RAISE EXCEPTION 'Request ID belongs to a different payment; create a new request';
      END IF;
      RETURN jsonb_build_object('entry', to_jsonb(v_existing_entry), 'case_id', v_existing_entry.case_id, 'duplicate', true);
    END IF;
    RAISE;
END;
$$;

CREATE OR REPLACE FUNCTION public.ledger_convert_proposal_to_charge(
  p_proposal_id uuid,
  p_request_id  text,
  p_entry_date  date DEFAULT CURRENT_DATE,
  p_details     text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_req_id text := NULLIF(btrim(p_request_id), '');
  v_prop public.ledger_proposals%ROWTYPE;
  v_existing public.ledger_entries%ROWTYPE;
  v_new_entry public.ledger_entries%ROWTYPE;
BEGIN
  IF NOT public.is_ledger_authorized_editor() THEN
    RAISE EXCEPTION 'Unauthorized: only an owner or authorized user can accept and convert a proposal into a charge';
  END IF;

  IF v_req_id IS NULL THEN
    RAISE EXCEPTION 'Transaction request ID is required';
  END IF;

  SELECT * INTO v_prop FROM public.ledger_proposals WHERE id = p_proposal_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Proposal not found';
  END IF;

  IF v_prop.charge_entry_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.ledger_entries WHERE id = v_prop.charge_entry_id;
    RETURN jsonb_build_object('proposal_id', v_prop.id, 'entry', to_jsonb(v_existing), 'duplicate', true);
  END IF;

  IF v_prop.status IN ('declined', 'cancelled') THEN
    RAISE EXCEPTION 'Declined or cancelled proposals cannot be converted into a charge';
  END IF;

  SELECT * INTO v_existing FROM public.ledger_entries WHERE request_id = v_req_id LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Request ID already belongs to another transaction; retry the original proposal';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.clients WHERE id=v_prop.client_id AND is_active) THEN
    RAISE EXCEPTION 'Client account is inactive or missing';
  END IF;
  PERFORM public.ledger_validate_forward_charge(v_prop.case_id,v_prop.stage);

  PERFORM set_config('brandex.audit_reason', 'Proposal accepted & converted: ' || left(v_prop.title, 120), true);
  PERFORM set_config('brandex.audit_action', 'proposal_convert', true);

  INSERT INTO public.ledger_entries (
    client_id, case_id, entry_date, entry_type, stage, details, amount_due, request_id
  )
  VALUES (
    v_prop.client_id,
    v_prop.case_id,
    COALESCE(p_entry_date, CURRENT_DATE),
    'charge',
    v_prop.stage,
    COALESCE(NULLIF(btrim(p_details), ''), v_prop.title),
    v_prop.proposed_amount,
    v_req_id
  )
  RETURNING * INTO v_new_entry;

  UPDATE public.ledger_proposals
  SET status = 'accepted',
      charge_entry_id = v_new_entry.id,
      request_id = v_req_id,
      decided_at = now(),
      decided_by = auth.uid(),
      updated_at = now()
  WHERE id = v_prop.id;

  RETURN jsonb_build_object('proposal_id', v_prop.id, 'entry', to_jsonb(v_new_entry), 'duplicate', false);
END;
$$;

CREATE OR REPLACE FUNCTION public.ledger_set_proposal_status(
  p_proposal_id uuid,
  p_status      text,
  p_reason      text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prop public.ledger_proposals%ROWTYPE;
BEGIN
  IF NOT public.is_ledger_authorized_editor() THEN
    RAISE EXCEPTION 'Unauthorized: only an owner or authorized user can update proposal status';
  END IF;

  IF p_status NOT IN ('pending', 'accepted', 'declined', 'cancelled') THEN
    RAISE EXCEPTION 'Invalid proposal status';
  END IF;

  SELECT * INTO v_prop FROM public.ledger_proposals WHERE id = p_proposal_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Proposal not found';
  END IF;

  -- Financial entries require an explicit correction; a posted proposal cannot be relabelled.
  IF v_prop.charge_entry_id IS NOT NULL AND p_status <> 'accepted' THEN
    RAISE EXCEPTION 'This proposal already posted a charge; use authorized financial correction first';
  END IF;
  UPDATE public.ledger_proposals
  SET status = p_status,
      decision_reason = NULLIF(btrim(p_reason), ''),
      decided_at = CASE WHEN p_status IN ('accepted', 'declined', 'cancelled') THEN now() ELSE decided_at END,
      decided_by = CASE WHEN p_status IN ('accepted', 'declined', 'cancelled') THEN auth.uid() ELSE decided_by END,
      updated_at = now()
  WHERE id = p_proposal_id
  RETURNING * INTO v_prop;

  RETURN to_jsonb(v_prop);
END;
$$;

CREATE OR REPLACE FUNCTION public.ledger_update_entry_authorized(
  p_entry_id   uuid,
  p_entry_date date,
  p_amount     numeric,
  p_details    text,
  p_reason     text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_reason text := NULLIF(btrim(p_reason), '');
  v_orig public.ledger_entries%ROWTYPE;
  v_updated public.ledger_entries%ROWTYPE;
BEGIN
  IF NOT public.is_ledger_authorized_editor() THEN
    RAISE EXCEPTION 'Unauthorized: only an owner or authorized user can edit confirmed entries';
  END IF;

  IF v_reason IS NULL OR length(v_reason) < 3 THEN
    RAISE EXCEPTION 'A clear reason (at least 3 characters) is required to edit a ledger entry';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 999999999999 THEN
    RAISE EXCEPTION 'A positive amount is required';
  END IF;

  SELECT * INTO v_orig FROM public.ledger_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ledger entry not found';
  END IF;
  IF v_orig.voided_at IS NOT NULL THEN
    RAISE EXCEPTION 'Voided entries cannot be edited';
  END IF;

  PERFORM set_config('brandex.audit_reason', v_reason, true);

  IF v_orig.entry_type = 'charge' THEN
    UPDATE public.ledger_entries
    SET entry_date = COALESCE(p_entry_date, entry_date),
        amount_due = round(p_amount, 2),
        details = NULLIF(btrim(p_details), ''),
        updated_at = now(),
        updated_by = auth.uid()
    WHERE id = p_entry_id
    RETURNING * INTO v_updated;
  ELSE
    UPDATE public.ledger_entries
    SET entry_date = COALESCE(p_entry_date, entry_date),
        amount_received = round(p_amount, 2),
        details = NULLIF(btrim(p_details), ''),
        updated_at = now(),
        updated_by = auth.uid()
    WHERE id = p_entry_id
    RETURNING * INTO v_updated;
  END IF;

  RETURN to_jsonb(v_updated);
END;
$$;

CREATE OR REPLACE FUNCTION public.ledger_void_entry_authorized(
  p_entry_id uuid,
  p_reason   text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_reason text := NULLIF(btrim(p_reason), '');
  v_orig public.ledger_entries%ROWTYPE;
  v_updated public.ledger_entries%ROWTYPE;
BEGIN
  IF NOT public.is_ledger_authorized_editor() THEN
    RAISE EXCEPTION 'Unauthorized: only an owner or authorized user can void ledger entries';
  END IF;

  IF v_reason IS NULL OR length(v_reason) < 3 THEN
    RAISE EXCEPTION 'A clear reason (at least 3 characters) is required to void a ledger entry';
  END IF;

  SELECT * INTO v_orig FROM public.ledger_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ledger entry not found';
  END IF;
  IF v_orig.voided_at IS NOT NULL THEN
    RAISE EXCEPTION 'This entry is already voided';
  END IF;

  PERFORM set_config('brandex.audit_reason', v_reason, true);

  UPDATE public.ledger_entries
  SET voided_at = now(),
      void_reason = upper(v_reason),
      updated_at = now(),
      updated_by = auth.uid()
  WHERE id = p_entry_id
  RETURNING * INTO v_updated;

  RETURN to_jsonb(v_updated);
END;
$$;

-- ------------------------------------------------------------
-- 8. READ-ONLY FINANCIAL SUMMARY RPC FOR APPROVED LINKED APPS
--    Missing link returns status='unknown' (never 0 or unpaid).
--    Never exposes private notes, proposals, or activity logs.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_case_financial_summary(p_case_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_exists boolean;
  v_charges numeric(14,2);
  v_received numeric(14,2);
  v_due numeric(14,2);
  v_count bigint;
  v_freshness timestamptz;
  v_status text;
BEGIN
  IF p_case_id IS NULL THEN
    RETURN jsonb_build_object(
      'source', 'brandex-client-ledger',
      'linked', false,
      'status', 'unknown',
      'charges', NULL,
      'received', NULL,
      'due', NULL,
      'freshness', now()
    );
  END IF;

  SELECT EXISTS(SELECT 1 FROM public.cases c WHERE c.id = p_case_id) INTO v_exists;
  IF NOT v_exists THEN
    RETURN jsonb_build_object(
      'source', 'brandex-client-ledger',
      'linked', false,
      'status', 'unknown',
      'charges', NULL,
      'received', NULL,
      'due', NULL,
      'freshness', now()
    );
  END IF;

  SELECT
    COALESCE(SUM(CASE WHEN e.entry_type = 'charge' THEN e.amount_due ELSE 0 END), 0)::numeric(14,2),
    COALESCE(SUM(CASE WHEN e.entry_type = 'receiving' THEN e.amount_received ELSE 0 END), 0)::numeric(14,2),
    COUNT(*),
    COALESCE(MAX(GREATEST(e.created_at, COALESCE(e.updated_at, e.created_at))), now())
  INTO v_charges, v_received, v_count, v_freshness
  FROM public.ledger_entries e
  WHERE e.case_id = p_case_id
    AND e.voided_at IS NULL;

  v_due := GREATEST(v_charges - v_received, 0)::numeric(14,2);

  IF v_count = 0 OR v_charges = 0 THEN
    v_status := CASE WHEN v_received > 0 THEN 'credit_or_advance' ELSE 'no_charges' END;
  ELSIF v_received >= v_charges THEN
    v_status := 'paid';
  ELSIF v_received > 0 THEN
    v_status := 'partially_paid';
  ELSE
    v_status := 'unpaid';
  END IF;

  RETURN jsonb_build_object(
    'source', 'brandex-client-ledger',
    'linked', true,
    'case_id', p_case_id,
    'currency', 'PKR',
    'charges', v_charges,
    'received', v_received,
    'due', v_due,
    'status', v_status,
    'entry_count', v_count,
    'freshness', v_freshness
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ledger_post_charge(uuid, text, text, text, smallint, text, date, numeric, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ledger_post_charge(uuid, text, text, text, smallint, text, date, numeric, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.ledger_post_receiving(uuid, text, text, date, numeric, text, text, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ledger_post_receiving(uuid, text, text, date, numeric, text, text, text, uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.ledger_convert_proposal_to_charge(uuid, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ledger_convert_proposal_to_charge(uuid, text, date, text) TO authenticated;

REVOKE ALL ON FUNCTION public.ledger_set_proposal_status(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ledger_set_proposal_status(uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.ledger_update_entry_authorized(uuid, date, numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ledger_update_entry_authorized(uuid, date, numeric, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.ledger_void_entry_authorized(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ledger_void_entry_authorized(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.get_case_financial_summary(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_case_financial_summary(uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.get_case_financial_summary(uuid) TO service_role;

COMMIT;

-- ============================================================
-- READ-ONLY RECONCILIATION & RESTORE CHECKLIST (Run AFTER apply)
-- Expected pre-change production baseline:
--   758 accounts | 4,846 cases | 11,277 ledger entries
--   Closing balance: PKR 2,939,277 (A: PKR 884,825 | X: PKR 2,054,452)
--   Legacy blanks preserved: 4,083 receiving rows without receipt_no,
--                            2,214 undated legacy rows (if column nullable).
-- ============================================================
-- SELECT count(*) AS clients FROM public.clients;
-- SELECT count(*) AS cases FROM public.cases;
-- SELECT count(*) AS entries FROM public.ledger_entries;
--
-- SELECT
--   COALESCE(s.code, 'UNASSIGNED') AS series,
--   SUM(c.header_balance)
--     + COALESCE(SUM(e.due), 0)
--     - COALESCE(SUM(e.rec), 0) AS closing_balance
-- FROM public.clients c
-- LEFT JOIN public.series s ON s.id = c.series_id
-- LEFT JOIN (
--   SELECT client_id,
--          SUM(CASE WHEN voided_at IS NULL THEN COALESCE(amount_due, 0) ELSE 0 END) AS due,
--          SUM(CASE WHEN voided_at IS NULL THEN COALESCE(amount_received, 0) ELSE 0 END) AS rec
--   FROM public.ledger_entries
--   GROUP BY client_id
-- ) e ON e.client_id = c.id
-- GROUP BY COALESCE(s.code, 'UNASSIGNED')
-- ORDER BY series;
--
-- SELECT count(*) AS receivings_without_ref
-- FROM public.ledger_entries
-- WHERE entry_type = 'receiving' AND (receipt_no IS NULL OR btrim(receipt_no) = '');
--
-- SELECT tgname FROM pg_trigger WHERE tgrelid = 'public.ledger_entries'::regclass;
-- SELECT * FROM public.ledger_staff_roles;
