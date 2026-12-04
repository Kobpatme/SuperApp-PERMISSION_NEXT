-- Restore the pre-0094 state: Core is not a Duct runtime member.
-- This intentionally does not recreate 0094's unsafe INHERIT=true edge.
REVOKE duct_rental_runtime FROM permission_core_app;