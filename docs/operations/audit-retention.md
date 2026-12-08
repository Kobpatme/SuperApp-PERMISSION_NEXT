# Audit log retention (manual, opt-in)

Retention is disabled unless `AUDIT_LOG_RETENTION_DAYS` is a positive base-10 integer. Missing, zero, negative, fractional, overflow, or malformed values are treated as disabled. The script never uses `DATABASE_URL_MIGRATE`; it connects with runtime `DATABASE_URL` and the database exposes purge only through a `SECURITY DEFINER` function restricted to `permission_core_app`.

```sh
AUDIT_LOG_RETENTION_DAYS=365 npm run audit:purge-expired
```

No scheduler is installed. Operators must review the selected duration and run the command deliberately. `AUDIT_HASH_SECRET` must be configured whenever purge is enabled. The transaction holds the audit-chain advisory lock, records a checkpoint and removes only an expired contiguous prefix, then adds a PII-free `audit.retention.purge` audit event in that same transaction. At least one chain row must remain. The checkpoint stores only sequence, HMAC, cutoff, count, run time, and operator label—not deleted event payload.

After purge, chain verification must start with the latest checkpoint `{ sequence, hash }`; without a checkpoint, verification continues to require sequence 1. `permission_core_app` can read only checkpoint run time, sequence, hash, and deleted count under an RLS SELECT policy; it cannot insert, update, or delete checkpoint rows. A missing/invalid checkpoint is a verification failure. The verifier does not authenticate checkpoint authenticity against an external system: a DB/schema owner able to rewrite checkpoint state or disable triggers remains a residual trust boundary. Purge permission is consequently available to the runtime DB identity; keep its credential restricted and review checkpoint rows.

Tests that apply the migration or purge must run only against disposable databases using the repository's disposable-DB integration pattern. Run `node scripts/audit-retention-test-db.mjs` for the retention-specific database test; it creates a uniquely named disposable database and leaves it available for inspection. Never point test setup at staging or production.
