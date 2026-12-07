-- SECURITY DEFINER function ownership is inherited from the role executing the migration via DATABASE_URL_MIGRATE; deployers must account for that owner. REVOKE ALL FROM PUBLIC and GRANT EXECUTE only to permission_core_app are applied below.
CREATE OR REPLACE FUNCTION public.permanent_delete_blockers(p_parent text, p_id uuid)
RETURNS TABLE(table_name text, column_name text, ref_count bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  fk record;
  found_count bigint;
BEGIN
  IF p_parent NOT IN ('profiles', 'teams', 'positions') THEN
    RETURN;
  END IF;

  FOR fk IN
    SELECT child_ns.nspname AS schema_name, child.relname AS child_table,
           child_att.attname AS child_column
      FROM pg_constraint constraint_row
      JOIN pg_class parent_rel ON parent_rel.oid = constraint_row.confrelid
      JOIN pg_namespace parent_ns ON parent_ns.oid = parent_rel.relnamespace
      JOIN pg_class child ON child.oid = constraint_row.conrelid
      JOIN pg_namespace child_ns ON child_ns.oid = child.relnamespace
      JOIN LATERAL unnest(constraint_row.conkey) WITH ORDINALITY child_key(attnum, ord) ON true
      JOIN LATERAL unnest(constraint_row.confkey) WITH ORDINALITY parent_key(attnum, ord) ON parent_key.ord = child_key.ord
      JOIN pg_attribute child_att ON child_att.attrelid = child.oid AND child_att.attnum = child_key.attnum
      JOIN pg_attribute parent_att ON parent_att.attrelid = parent_rel.oid AND parent_att.attnum = parent_key.attnum
     WHERE constraint_row.contype = 'f' AND constraint_row.confdeltype IN ('a', 'r')
       AND parent_ns.nspname = 'public' AND parent_rel.relname = p_parent
       AND parent_att.attname = 'id' AND child_ns.nspname = 'public'
  LOOP
    EXECUTE format('SELECT count(*) FROM %I.%I WHERE %I = $1', fk.schema_name, fk.child_table, fk.child_column)
      INTO found_count USING p_id;
    IF found_count > 0 THEN
      table_name := fk.child_table;
      column_name := fk.child_column;
      ref_count := found_count;
      RETURN NEXT;
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.permanent_delete_blockers(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.permanent_delete_blockers(text, uuid) TO permission_core_app;
