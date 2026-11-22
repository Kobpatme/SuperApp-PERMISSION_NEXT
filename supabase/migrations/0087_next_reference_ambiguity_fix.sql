-- 0087: remove the PL/pgSQL variable/column ambiguity in next_reference.
-- Forward-only, re-runnable, and data-preserving.

CREATE OR REPLACE FUNCTION public.next_reference(requested_kind text)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  target_year integer := extract(year FROM clock_timestamp() AT TIME ZONE 'Asia/Bangkok')::integer;
  reference_prefix text;
  next_value integer;
BEGIN
  reference_prefix := CASE requested_kind
    WHEN 'building' THEN 'BLD'
    WHEN 'quotation' THEN 'PN'
    WHEN 'duct_request' THEN 'RQ'
    ELSE NULL
  END;

  IF reference_prefix IS NULL THEN
    RAISE EXCEPTION 'unsupported reference kind' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.reference_sequences(kind, reference_year, last_value)
  VALUES (requested_kind, target_year, 1)
  ON CONFLICT (kind, reference_year) DO UPDATE
    SET last_value = public.reference_sequences.last_value + 1,
        updated_at = clock_timestamp()
    WHERE public.reference_sequences.last_value < 999999
  RETURNING last_value INTO next_value;

  IF next_value IS NULL THEN
    RAISE EXCEPTION 'reference sequence exhausted for kind % in year %', requested_kind, target_year
      USING ERRCODE = '22003';
  END IF;

  RETURN reference_prefix || '-' || target_year::text || '-' || lpad(next_value::text, 6, '0');
END
$$;

REVOKE ALL ON FUNCTION public.next_reference(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.next_reference(text) TO permission_core_runtime, duct_rental_runtime;

COMMENT ON FUNCTION public.next_reference(text) IS 'Atomically returns BLD-, PN-, or RQ-prefixed references using the Bangkok calendar year.';
