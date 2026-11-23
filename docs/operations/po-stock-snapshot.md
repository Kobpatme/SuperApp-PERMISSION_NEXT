# Stock snapshot operations

## Scope

`/po-tracking/stock` reads immutable Stock snapshots sourced **only** from workbook sheet `Data`. The approved business snapshot is `2026-11-23`. `Router`, `Verify`, `Wait`, `Stock` and other sheets are ignored. The displayed `Unrestricted` value is labelled **จำนวนตามข้อมูลนำเข้า (Unrestricted)** and is not a ready-to-issue claim. Stock and outstanding PO are always separate.

## Validate (no database required)

Dry-run is the default and does not read any database URL:

```bash
node scripts/stock-import.mjs --file "C:/path/to/Stock_23-11-26.xlsx" --snapshot 2026-11-23
```

Expected approved source profile: 15,102 rows, 2,624 materials, 15 Plants, 129 SLoc and units `BD, EA, M, PC, SET`. Review per-unit Decimal totals and reject any header, row, duplicate natural key, count, or unit mismatch.

## Apply (not performed by this change)

1. Obtain owner approval for the exact checksum, dry-run report, and a human-readable approval reference (for example, a change ticket number or signed document reference). The reference must be nonblank and at most 200 characters.
2. Review and apply `supabase/migrations/0088_po_stock_snapshots.sql` through the normal migration process.
3. Set the operator-only environment variable `STOCK_IMPORT_DATABASE_URL` to a connection string that has INSERT/UPDATE on the Stock tables (the web runtime `DATABASE_URL` is SELECT-only and will never be used).
4. Run with the explicit apply flag, expected hash, and approval reference:

```bash
STOCK_IMPORT_DATABASE_URL="postgres://import-operator:...@host/db" \
node scripts/stock-import.mjs \
  --file "C:/path/to/Stock_23-11-26.xlsx" \
  --snapshot 2026-11-23 \
  --apply \
  --expected-hash <64-lowercase-hex-sha256> \
  --approval-reference "CHG-2026-11-23-STOCK-001"
```

**Required flags on apply:**
- `--snapshot YYYY-MM-DD` — explicit business snapshot date (no default).
- `--expected-hash <64-hex>` — SHA-256 of the workbook file; validated before any database connection is opened.
- `--approval-reference <text>` — external evidence reference; not an authenticated actor. The deprecated alias `--approved-by` is accepted with a warning but must not be combined with the new flag.

**Safety guarantees:**
- The transaction is idempotent for the same file hash + `Data` sheet + snapshot date.
- A different hash for an existing snapshot date is refused; replacement is never implicit.
- `DATABASE_URL` is never read on apply; only `STOCK_IMPORT_DATABASE_URL` is used.
- The `approved_by` column stores a bounded external reference with a nonblank, length-200 CHECK constraint.
- No secret values are logged.
