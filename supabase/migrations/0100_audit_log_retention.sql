-- Audit retention is opt-in at the operator script; DB authorization is independently enforced.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'permission_audit_retention') THEN
    CREATE ROLE permission_audit_retention NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;

CREATE TABLE public.audit_retention_checkpoint (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_at timestamptz NOT NULL DEFAULT now(),
  purge_upto_sequence integer NOT NULL CHECK (purge_upto_sequence > 0),
  purge_upto_hash text NOT NULL,
  purge_before timestamptz NOT NULL,
  deleted_count integer NOT NULL CHECK (deleted_count > 0),
  actor text NOT NULL
);
ALTER TABLE public.audit_retention_checkpoint ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.audit_retention_checkpoint FROM PUBLIC;
CREATE POLICY audit_retention_checkpoint_owner_read ON public.audit_retention_checkpoint
  FOR SELECT TO permission_audit_retention USING (true);
CREATE POLICY audit_retention_checkpoint_insert ON public.audit_retention_checkpoint
  FOR INSERT TO permission_audit_retention WITH CHECK (true);
CREATE POLICY audit_retention_log_read ON public.audit_logs
  FOR SELECT TO permission_audit_retention USING (true);
CREATE POLICY audit_retention_log_delete ON public.audit_logs
  FOR DELETE TO permission_audit_retention USING (true);
CREATE POLICY audit_retention_log_insert ON public.audit_logs
  FOR INSERT TO permission_audit_retention WITH CHECK (
    actor_id IS NULL AND action = 'audit.retention.purge' AND module_id = 'core' AND entity_type = 'audit_logs'
  );
GRANT USAGE ON SCHEMA public TO permission_audit_retention;
GRANT SELECT, DELETE, INSERT ON public.audit_logs TO permission_audit_retention;
GRANT INSERT, SELECT ON public.audit_retention_checkpoint TO permission_audit_retention;

CREATE OR REPLACE FUNCTION public.reject_immutable_change() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_TABLE_NAME = 'audit_logs' AND TG_OP = 'DELETE'
     AND current_user = 'permission_audit_retention'
     AND session_user = 'permission_core_app' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$$;

CREATE OR REPLACE FUNCTION public.purge_audit_logs_before(p_cutoff timestamptz, p_actor text)
RETURNS TABLE(deleted_count integer, purge_before timestamptz, tip_sequence integer, tip_hash text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
DECLARE
  v_seq integer;
  v_hash text;
  v_count integer;
  v_last_sequence integer;
BEGIN
  IF session_user <> 'permission_core_app' THEN
    RAISE EXCEPTION 'unauthorized purge caller' USING ERRCODE = '42501';
  END IF;
  IF p_cutoff IS NULL OR p_actor IS NULL OR length(p_actor) > 128 THEN
    RAISE EXCEPTION 'invalid purge arguments' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('permission-next:audit-chain', 0));
  -- Only delete a contiguous expired prefix, using one exact row as the trust anchor.
  SELECT a.sequence, a.hash INTO v_seq, v_hash
    FROM public.audit_logs a
   WHERE a.sequence IS NOT NULL AND a.created_at < p_cutoff
     AND NOT EXISTS (SELECT 1 FROM public.audit_logs newer
                       WHERE newer.sequence <= a.sequence AND newer.sequence IS NOT NULL
                         AND newer.created_at >= p_cutoff)
   ORDER BY a.sequence DESC LIMIT 1;
  IF v_seq IS NULL THEN
    SELECT a.sequence, a.hash INTO tip_sequence, tip_hash FROM public.audit_logs a WHERE a.sequence IS NOT NULL ORDER BY a.sequence DESC LIMIT 1;
    RETURN QUERY SELECT 0, p_cutoff, tip_sequence, tip_hash;
    RETURN;
  END IF;
  SELECT max(sequence) INTO v_last_sequence FROM public.audit_logs WHERE sequence IS NOT NULL;
  IF v_seq >= v_last_sequence THEN
    RAISE EXCEPTION 'purge must leave at least one chained audit row' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.audit_logs WHERE sequence IS NOT NULL AND sequence <= v_seq AND created_at < p_cutoff;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count < 1 THEN RAISE EXCEPTION 'purge selected no rows'; END IF;
  INSERT INTO public.audit_retention_checkpoint(purge_upto_sequence, purge_upto_hash, purge_before, deleted_count, actor)
  VALUES (v_seq, v_hash, p_cutoff, v_count, p_actor);
  SELECT a.sequence, a.hash INTO tip_sequence, tip_hash FROM public.audit_logs a WHERE a.sequence IS NOT NULL ORDER BY a.sequence DESC LIMIT 1;
  RETURN QUERY SELECT v_count, p_cutoff, tip_sequence, tip_hash;
END;
$$;
ALTER FUNCTION public.purge_audit_logs_before(timestamptz, text) OWNER TO permission_audit_retention;
REVOKE ALL ON FUNCTION public.purge_audit_logs_before(timestamptz, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purge_audit_logs_before(timestamptz, text) TO permission_core_app;

CREATE FUNCTION public.read_audit_retention_anchor()
RETURNS TABLE(sequence integer, hash text, purged_at timestamptz, deleted_count integer)
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT c.purge_upto_sequence, c.purge_upto_hash, c.run_at, c.deleted_count
    FROM public.audit_retention_checkpoint c
   ORDER BY c.run_at DESC, c.id DESC
   LIMIT 1
$$;
ALTER FUNCTION public.read_audit_retention_anchor() OWNER TO permission_audit_retention;
REVOKE ALL ON FUNCTION public.read_audit_retention_anchor() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.read_audit_retention_anchor() TO permission_core_app;

CREATE FUNCTION public.append_audit_retention_event(p_count integer, p_cutoff timestamptz, p_after jsonb, p_request_id text, p_prev_sequence integer, p_prev_hash text, p_hash text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_sequence integer; v_hash text;
BEGIN
  IF session_user <> 'permission_core_app' OR p_count < 1 OR p_request_id IS NULL OR p_hash IS NULL
     OR p_after->>'deletedCount' <> p_count::text THEN
    RAISE EXCEPTION 'invalid retention audit event' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('permission-next:audit-chain', 0));
  SELECT sequence, hash INTO v_sequence, v_hash FROM public.audit_logs WHERE sequence IS NOT NULL ORDER BY sequence DESC LIMIT 1;
  IF v_sequence IS DISTINCT FROM p_prev_sequence OR v_hash IS DISTINCT FROM p_prev_hash THEN
    RAISE EXCEPTION 'audit chain changed during purge' USING ERRCODE = '40001';
  END IF;
  INSERT INTO public.audit_logs(actor_id,module_id,action,entity_type,entity_id,request_id,before,after,metadata,sequence,prev_hash,hash)
  VALUES (NULL,'core','audit.retention.purge','audit_logs',NULL,p_request_id,NULL,
    p_after, '{}'::jsonb, v_sequence + 1, v_hash, p_hash);
END;
$$;
ALTER FUNCTION public.append_audit_retention_event(integer, timestamptz, jsonb, text, integer, text, text) OWNER TO permission_audit_retention;
REVOKE ALL ON FUNCTION public.append_audit_retention_event(integer, timestamptz, jsonb, text, integer, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.append_audit_retention_event(integer, timestamptz, jsonb, text, integer, text, text) TO permission_core_app;
