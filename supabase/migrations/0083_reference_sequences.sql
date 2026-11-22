-- 0083: sortable, human-readable references for newly-created records.
-- Forward-only and intentionally unapplied by this change. Existing references stay unchanged.

CREATE TABLE public.reference_sequences (
  kind text NOT NULL CHECK (kind IN ('building', 'quotation', 'duct_request')),
  reference_year smallint NOT NULL CHECK (reference_year BETWEEN 2000 AND 9999),
  last_value integer NOT NULL CHECK (last_value BETWEEN 1 AND 999999),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (kind, reference_year)
);

REVOKE ALL PRIVILEGES ON TABLE public.reference_sequences FROM PUBLIC;
REVOKE ALL PRIVILEGES ON TABLE public.reference_sequences FROM permission_core_runtime, duct_rental_runtime;

CREATE FUNCTION public.next_reference(requested_kind text)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  reference_year integer := extract(year FROM clock_timestamp() AT TIME ZONE 'Asia/Bangkok')::integer;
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
  VALUES (requested_kind, reference_year, 1)
  ON CONFLICT (kind, reference_year) DO UPDATE
    SET last_value = public.reference_sequences.last_value + 1,
        updated_at = clock_timestamp()
    WHERE public.reference_sequences.last_value < 999999
  RETURNING last_value INTO next_value;

  IF next_value IS NULL THEN
    RAISE EXCEPTION 'reference sequence exhausted for kind % in year %', requested_kind, reference_year
      USING ERRCODE = '22003';
  END IF;

  RETURN reference_prefix || '-' || reference_year::text || '-' || lpad(next_value::text, 6, '0');
END
$$;

REVOKE ALL ON FUNCTION public.next_reference(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.next_reference(text) TO permission_core_runtime, duct_rental_runtime;

COMMENT ON TABLE public.reference_sequences IS 'Year-scoped counters for new human-readable references; existing record references are not rewritten.';
COMMENT ON FUNCTION public.next_reference(text) IS 'Atomically returns BLD-, PN-, or RQ-prefixed references using the Bangkok calendar year.';
