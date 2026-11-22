-- 0080: password history for local credentials (forward-only, NOT applied by default)
-- Stores hashed previous passwords so password reuse can be rejected on change.
-- Rows are insert-only: once written they are never updated or deleted.
CREATE TABLE IF NOT EXISTS password_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS password_history_user_idx ON password_history(user_id, created_at DESC);

COMMENT ON TABLE password_history IS 'Forward-only history of previous password hashes. Inserted on password change; never updated or deleted. Used to reject password reuse.';

ALTER TABLE public.password_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_history FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS password_history_user_scope ON public.password_history;
CREATE POLICY password_history_user_scope ON public.password_history
  FOR ALL
  USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);
