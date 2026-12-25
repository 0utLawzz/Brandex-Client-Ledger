-- Additive follow-up to the applied 008 migration.
-- No financial history is rewritten. Private receipt evidence remains office-only.
BEGIN;

ALTER TABLE public.ledger_activity_log
  ADD COLUMN IF NOT EXISTS entity_type text NOT NULL DEFAULT 'ledger_entry',
  ADD COLUMN IF NOT EXISTS client_id uuid GENERATED ALWAYS AS (
    COALESCE((after_data->>'client_id')::uuid, (before_data->>'client_id')::uuid)
  ) STORED;
CREATE INDEX IF NOT EXISTS idx_ledger_activity_client_time
  ON public.ledger_activity_log(client_id, created_at DESC, id DESC);
COMMENT ON COLUMN public.ledger_activity_log.entity_type IS 'Source entity: ledger entry, client, case, note, proposal or fee rate.';

-- Append-only, office-only changes for non-financial records as well.
-- Do not store copies of client contact information or bank credentials;
-- their field names are retained in the list of changes.
CREATE OR REPLACE FUNCTION public.ledger_entity_audit_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_before jsonb;
  v_after jsonb;
  v_id uuid;
  v_entity text;
  v_changed text[];
  v_reason text;
BEGIN
  IF TG_OP <> 'INSERT' THEN v_before := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN v_after := to_jsonb(NEW); END IF;
  IF TG_OP = 'UPDATE' AND (v_before - 'updated_at') = (v_after - 'updated_at') THEN RETURN NEW; END IF;
  v_entity := CASE TG_TABLE_NAME
    WHEN 'clients' THEN 'client'
    WHEN 'cases' THEN 'case'
    WHEN 'ledger_internal_notes' THEN 'note'
    WHEN 'ledger_proposals' THEN 'proposal'
    WHEN 'client_stage_rates' THEN 'fee_rate'
    ELSE TG_TABLE_NAME END;
  v_id := COALESCE((v_after->>'id')::uuid,(v_before->>'id')::uuid);
  IF TG_OP='UPDATE' THEN
    SELECT array_agg(k ORDER BY k) INTO v_changed
    FROM jsonb_object_keys(v_before || v_after) k
    WHERE k <> 'updated_at' AND v_before->k IS DISTINCT FROM v_after->k;
  END IF;
  IF v_entity='client' THEN
    IF v_before IS NOT NULL THEN v_before := v_before - ARRAY['email','phone','postal_address','bank_name','bank_account','bank_iban','notes'] || jsonb_build_object('client_id',v_id); END IF;
    IF v_after IS NOT NULL THEN v_after := v_after - ARRAY['email','phone','postal_address','bank_name','bank_account','bank_iban','notes'] || jsonb_build_object('client_id',v_id); END IF;
  END IF;
  IF v_changed IS NOT NULL THEN
    v_after := v_after || jsonb_build_object('changed_fields',to_jsonb(v_changed));
  END IF;
  v_reason := COALESCE(NULLIF(btrim(current_setting('brandex.audit_reason',true)),''),initcap(v_entity)||' '||lower(TG_OP));
  INSERT INTO public.ledger_activity_log(entry_id,entity_type,action,actor_id,actor_email,reason,before_data,after_data)
  VALUES(v_id,v_entity,lower(TG_OP),auth.uid(),public.ledger_actor_email(),v_reason,v_before,v_after);
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.ledger_entity_audit_trigger() FROM PUBLIC,anon,authenticated;

DROP TRIGGER IF EXISTS trg_ledger_client_activity ON public.clients;
CREATE TRIGGER trg_ledger_client_activity AFTER INSERT OR UPDATE OR DELETE ON public.clients
 FOR EACH ROW EXECUTE FUNCTION public.ledger_entity_audit_trigger();
DROP TRIGGER IF EXISTS trg_ledger_case_activity ON public.cases;
CREATE TRIGGER trg_ledger_case_activity AFTER INSERT OR UPDATE OR DELETE ON public.cases
 FOR EACH ROW EXECUTE FUNCTION public.ledger_entity_audit_trigger();
DROP TRIGGER IF EXISTS trg_ledger_note_activity ON public.ledger_internal_notes;
CREATE TRIGGER trg_ledger_note_activity AFTER INSERT OR UPDATE OR DELETE ON public.ledger_internal_notes
 FOR EACH ROW EXECUTE FUNCTION public.ledger_entity_audit_trigger();
DROP TRIGGER IF EXISTS trg_ledger_proposal_activity ON public.ledger_proposals;
CREATE TRIGGER trg_ledger_proposal_activity AFTER INSERT OR UPDATE OR DELETE ON public.ledger_proposals
 FOR EACH ROW EXECUTE FUNCTION public.ledger_entity_audit_trigger();
DROP TRIGGER IF EXISTS trg_ledger_fee_rate_activity ON public.client_stage_rates;
CREATE TRIGGER trg_ledger_fee_rate_activity AFTER INSERT OR UPDATE OR DELETE ON public.client_stage_rates
 FOR EACH ROW EXECUTE FUNCTION public.ledger_entity_audit_trigger();

-- Restrict evidence to office roles, and prevent overwriting or deleting evidence
-- that belongs to an active OR voided entry. Existing stored files are unchanged.
DROP POLICY IF EXISTS "ledger_evidence_authenticated_read" ON storage.objects;
DROP POLICY IF EXISTS "ledger_evidence_authenticated_insert" ON storage.objects;
DROP POLICY IF EXISTS "ledger_evidence_authenticated_update" ON storage.objects;
DROP POLICY IF EXISTS "ledger_evidence_authenticated_delete" ON storage.objects;
CREATE POLICY "ledger_evidence_authenticated_read" ON storage.objects
 FOR SELECT TO authenticated USING (bucket_id='ledger-evidence' AND (SELECT public.is_ledger_office_user()));
CREATE POLICY "ledger_evidence_authenticated_insert" ON storage.objects
 FOR INSERT TO authenticated WITH CHECK (bucket_id='ledger-evidence' AND (SELECT public.is_ledger_writer()));
CREATE POLICY "ledger_evidence_authenticated_delete" ON storage.objects
 FOR DELETE TO authenticated USING (
   bucket_id='ledger-evidence' AND (SELECT public.is_ledger_writer())
   AND NOT EXISTS(SELECT 1 FROM public.ledger_entries e WHERE e.evidence_path=storage.objects.name)
 );

-- Keep the existing RPC signature intact for older deployments. New receipts
-- with proof use this wrapper, which posts and attaches proof in the same transaction.
CREATE OR REPLACE FUNCTION public.ledger_post_receiving_with_evidence(
  p_client_id uuid, p_tm_no text DEFAULT NULL, p_stage text DEFAULT NULL,
  p_entry_date date DEFAULT CURRENT_DATE, p_amount numeric DEFAULT NULL,
  p_payment_method text DEFAULT 'Cash', p_details text DEFAULT NULL,
  p_receipt_no text DEFAULT NULL, p_linked_entry_id uuid DEFAULT NULL,
  p_request_id text DEFAULT NULL, p_evidence_path text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_path text := NULLIF(btrim(p_evidence_path),'');
  v_result jsonb;
  v_entry public.ledger_entries%ROWTYPE;
BEGIN
  IF NOT public.is_ledger_writer() THEN RAISE EXCEPTION 'Unauthorized receipt posting'; END IF;
  IF v_path IS NOT NULL THEN
    IF p_client_id IS NULL OR split_part(v_path,'/',1) <> p_client_id::text
       OR v_path !~ '^[0-9a-f-]+/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$' THEN
      RAISE EXCEPTION 'Payment proof path does not belong to this client';
    END IF;
    IF NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='ledger-evidence' AND o.name=v_path) THEN
      RAISE EXCEPTION 'Payment proof file is missing; upload the image before saving';
    END IF;
  END IF;
  v_result := public.ledger_post_receiving(p_client_id,p_tm_no,p_stage,p_entry_date,p_amount,
    p_payment_method,p_details,p_receipt_no,p_linked_entry_id,p_request_id);
  IF v_path IS NULL THEN RETURN v_result; END IF;
  SELECT * INTO v_entry FROM public.ledger_entries WHERE id=(v_result->'entry'->>'id')::uuid FOR UPDATE;
  IF NOT FOUND OR v_entry.client_id IS DISTINCT FROM p_client_id OR v_entry.entry_type <> 'receiving' OR v_entry.voided_at IS NOT NULL THEN
    RAISE EXCEPTION 'Payment proof cannot be attached to this receipt';
  END IF;
  IF v_entry.evidence_path IS NOT NULL AND v_entry.evidence_path <> v_path THEN
    RAISE EXCEPTION 'This receipt already has a different proof image';
  END IF;
  IF v_entry.evidence_path IS NULL THEN
    PERFORM set_config('brandex.audit_reason','Supporting payment image attached',true);
    UPDATE public.ledger_entries SET evidence_path=v_path,updated_at=now(),updated_by=auth.uid()
     WHERE id=v_entry.id RETURNING * INTO v_entry;
  END IF;
  RETURN jsonb_set(v_result,'{entry}',to_jsonb(v_entry));
END;
$$;
REVOKE ALL ON FUNCTION public.ledger_post_receiving_with_evidence(uuid,text,text,date,numeric,text,text,text,uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ledger_post_receiving_with_evidence(uuid,text,text,date,numeric,text,text,text,uuid,text,text) TO authenticated;

COMMIT;
