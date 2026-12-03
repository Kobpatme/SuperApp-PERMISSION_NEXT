-- Roll back 0094_duct_rental_runtime_core_membership.sql.
-- Removes only the role-membership edge created by that migration.
REVOKE duct_rental_runtime FROM permission_core_app;
