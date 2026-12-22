# Category-based SKU allocation (future AI Intake Stock Acceptance)

## Scope and protection

Base: `origin/main` at `51dfdda76d316d9bc42d6fc6f652c82972fb9bde`.
No production connection or mutation is part of development or validation.
The attached proposal is preserved byte-for-byte, SHA-256
`062dbf870729bdc24a5ab1d85c895b5ed0f626768276c16293b8edf6e39574ad`.
It supplies 53 stable category identities (12 roots, 41 eligible leaves).
Names and paths in the CSV are proposal/display data, not executable instructions.

Only new Stock Acceptance products use category numbering when
`AI_INTAKE_CATEGORY_SKU_ENABLED=true` (default: OFF). Existing Applied retries
return their recorded product before category validation or allocation, even if
codes, categories, proposal tokens or the feature flag subsequently change.
Manual creation, Save as Draft and the legacy `product_sku` NOC allocator are unchanged.
Product updates/recategorization never invoke this allocator. No existing SKU,
barcode, product ID, stock, price/cost, photo, marketplace ID or transaction is rewritten.

## Identity, concurrency and persistence

The additive `category_sku_codes` table stores category ID, expected parent ID and
explicit code. It starts EMPTY. There is no name/slug inference or automatic seed.
Two-level active paths are required: active top-level parent plus active coded
leaf, with no children (even archived children). Missing identities, reparenting,
cycles, duplicate root codes, duplicate sibling codes and malformed codes fail closed.
The supplied `Cam` + `dig` produces `Cam-dig-0001`. Four digits are a minimum;
`Cam-dig-10000` is valid. Root codes are three ASCII letters, initial uppercase;
leaf codes are three lowercase ASCII letters, matching this proposal exactly.
Deeper hierarchies require a future explicit design, not silent inference.

Each prefix has its own existing-table counter ID `category:<prefix>` in
`product_sku_sequence`. Allocation reconciles EVERY call against all numeric
suffixes already in that prefix, including archived/manual products and short or
zero-padded numeric variants. It takes max(stored next, highest suffix + 1), never
rewinds, and fails closed before PostgreSQL INTEGER exhaustion. Malformed
non-numeric suffixes are not numeric sequence evidence. The existing global
case-sensitive `products.sku` UNIQUE constraint remains the final authority.
A racing manual same-SKU insert may cause one transaction to fail; no duplicate,
partial product or committed counter consumption is accepted and no automatic retry runs.

PostgreSQL: hierarchy and code tables are SHARE locked until commit; the
counter is inserted with ON CONFLICT DO NOTHING, then SELECT FOR UPDATE locks
that prefix before reconciliation. Concurrent cold-start allocations serialize.
These are table-level hierarchy locks, so category edits can briefly wait.
SQLite: enabled intake transactions use BEGIN IMMEDIATE; the callback stays
fully synchronous and the database writer lock covers allocation through commit.
SQLite writer contention can still report SQLITE_BUSY after its configured
timeout; it never creates duplicates and the transaction rolls back.
Product, inventory movement, ERP acquisition, durable outbox and intake Applied
state retain their existing shared transaction. A failure rolls back the counter too.
No provider network call is introduced inside it.

Real PostgreSQL CI exposed a pre-existing outbox defect: the enqueue helper returned
a lazy Drizzle insert rather than a real Promise, so the use-case chain skipped the
AI sales-preparation insert. This PR wraps/awaits that insert and supplies native
Date/JSONB values for PostgreSQL. SQLite stays on its existing synchronous branch.
The fix also protects feature-OFF PostgreSQL Stock Acceptance; it changes no
already-stored outbox rows and does not replay historical missing events.

## Selector and labels

`GET /api/categories/stock-acceptance-options` uses the existing products.view
permission. It returns all categories with full display path and eligibility,
with no pagination truncation. Invalid paths remain visible but disabled while
enabled. Loading failure blocks submission; no legacy fallback hides it. Server
validation is authoritative at submit time. With the feature OFF, existing active
categories remain eligible. The label page and CODE128 generator are unchanged;
tests verify the new string is passed as exactly product.sku and can be printed.

## Minimal activation plan — separate owner approval required

1. Review exact-head CI, including real disposable PostgreSQL tests, and take a
   verified backup. Keep the feature OFF. Apply additive migration 0050 via the
   established migration process (SQLite ensureSchema also creates the empty table).
   Resolve the existing PostgreSQL ERP-metadata mismatch described below before
   claiming full warehouse/acquisition compatibility or activating this in production.
2. Verify the approved JSON against the frozen CSV/hash and current category IDs,
   active parents/leaves and existing mappings. From repository root run the
   reviewed tool **without** `--apply` using the intended secured DB environment:
   `npx tsx apps/api/src/scripts/configureCategorySkuCodes.ts docs/category-sku-allocation/approved-codes.json`.
   It validates all 41 leaves and reports additions, but writes no mappings or
   products. It does not invoke startup migrations/backfills. No secrets are printed.
3. After separate production approval, execute the same command with `--apply`.
   It inserts only missing mappings in one transaction, preserves identical
   existing mappings and refuses changes. Repeating it is a no-op. No counter is
   reset or pre-consumed. Code mutations require a separate reviewed migration.
4. Review the dry-run/result and category selector, then separately approve
   setting `AI_INTAKE_CATEGORY_SKU_ENABLED=true`. All API processes must agree on
   this setting during activation. Accept one intentional new intake and verify
   its inventory, SKU, barcode, outbox and photo-finalization retry. Do not use a
   real customer product as a development fixture. Monitor errors and lock waits.

Rollback: switch the flag OFF; new Stock Acceptance resumes NOC allocation.
Retain mappings, both counter families and additive table. Do NOT reverse or
renumber already-created products, delete counters or drop the table. Already
Applied retries keep returning their recorded product. Later re-enable reconciles
current SKUs and retained counters. No migration-down or data rollback is automatic.

## Verification

`categorySkuAllocation.test.ts` exercises SQLite and PostgreSQL through the same
transaction contract, plus four independent SQLite worker processes. PostgreSQL
requires POSTGRES_TEST_DATABASE_URL with an explicitly disposable database name;
it never falls back to production DATABASE_URL. It is included in the existing
`test:postgres` CI execution path. Raw PostgreSQL output is retained by the existing
CI artifact step. Local PostgreSQL results must be reported separately from CI.

Coverage includes the exact proposal/hash, category identity/prefix validation,
independent counters, current/history collisions, never-rewind, overflow,
concurrent intakes and same-intake retries, validation and late-write rollback,
insert-only activation, feature-OFF compatibility, recategorization and populated
legacy photo/barcode/marketplace preservation. Existing Stock Acceptance, NOC,
route, selector and label regressions are run alongside it.

This document records design and commands, not production activation evidence.
No merge, deployment, code import, flag enablement or production validation is authorized here.

## Existing PostgreSQL compatibility blocker

The baseline PostgreSQL foundation migration declares `product_erp_metadata.product_id`
as TIMESTAMPTZ and defines no barcode/acquisition columns. Its Drizzle model declares
only a numeric productId. This differs from SQLite's text ID and full ERP metadata.
Attempting to seed a real product ID (`LEGACY`) failed with PostgreSQL 22007.
No repair/backfill of this historical schema is included here. The preservation
test retains an actual timestamp-shaped baseline PG metadata row; full barcode/
acquisition metadata-column coverage is SQLite-only. Other populated Product,
photo, image, stock-movement and external-listing rows are compared on both drivers.

Full PostgreSQL warehouse acquisition metadata parity is therefore an explicit
production activation blocker requiring a separately reviewed migration. Passing
allocator/outbox tests does not establish that unrelated baseline parity. New
Stock Acceptance with optional acquisition metadata must not be assumed accepted
on PostgreSQL until this blocker is resolved. No production schema was inspected.
