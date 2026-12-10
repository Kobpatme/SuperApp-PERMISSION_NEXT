-- Seed active modules without overwriting an administrator's existing choice.
-- Rollback: delete only rows introduced by this seed after confirming they have
-- not since been changed in Admin; otherwise disable via Admin to preserve audit.
INSERT INTO public.core_module_settings(module_id, enabled)
VALUES ('permission-out', true), ('site-facility', true)
ON CONFLICT (module_id) DO NOTHING;
