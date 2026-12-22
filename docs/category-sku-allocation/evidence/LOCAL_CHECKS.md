# Local verification (Windows, 2026-12-22)

Source worktree: `.category-sku-allocation`, based on main `51dfdda`.
Only synthetic/disposable databases and image/marketplace metadata fixtures were used.
No production requests, category imports, flag changes or deployments occurred.

- Category allocation suite: 14 passed, 10 PostgreSQL tests skipped at the time
  of the captured raw run. One subsequent PostgreSQL-only hierarchy-lock test was
  added for CI; the PostgreSQL lock query was explicitly Promise-wrapped to await
  Drizzle's thenable before validation. These are not local PostgreSQL results.
- Existing Stock Acceptance and NOC bootstrap suites passed.
- HTTP Stock Acceptance suite: 23 passed, including enabled coded allocation,
  invalid-parent rejection, 201/200 retries and explicit manual SKU preservation.
  Local command used `--hookTimeout 60000` for the large app's cold import; the
  first default-10-second cold import timed out on this Windows machine.
- Admin selector/finalization and label suites: 33 passed, including the new
  hierarchical options, load failure, unchanged CODE128 payload and Print action.
- API and Admin typechecks passed. API TypeScript build and schema asset copy passed.
- Admin lint passed with five existing no-img-element warnings in unrelated files.
- `git diff --check` passed.

Commands (from apps/api or apps/admin as appropriate):

```
node ../../node_modules/vitest/vitest.mjs run --no-cache --hookTimeout 60000 tests/categorySkuAllocation.test.ts
node ../../node_modules/vitest/vitest.mjs run --no-cache --hookTimeout 60000 tests/aiIntakeStockAcceptance.test.ts tests/productSkuSequenceBootstrap.test.ts
node ../../node_modules/vitest/vitest.mjs run --no-cache --hookTimeout 60000 tests/aiIntakeStockAcceptanceRouteSprint106.test.ts
node ../../node_modules/vitest/vitest.mjs run --no-cache src/app/ai-product-intakes/[id]/ApplyAndFinalizeSection.test.tsx src/app/products/[id]/label/page.test.tsx
```

The attempted isolated `npm ci --ignore-scripts` failed with ENOSPC. Only its
incomplete install directories in this new worktree were removed. Local checks
then used existing dependencies through local junctions, with Vitest cache disabled;
no lockfile or dependency version changed. CI must perform clean npm ci and run
the full build/lint/typecheck/test path plus real PostgreSQL before approval.

The attached raw output is a local checkpoint, not a claim of final-head Linux
acceptance. Exact-head GitHub Actions results are reported in the Draft PR.

CI #668 on 01c9cdd failed an existing exact migration-list assertion (0050 needed
registration), exposed the asynchronous outbox lazy-thenable omission, and
rejected a legacy fixture against the pre-existing malformed PostgreSQL ERP
metadata table. Evidence: https://github.com/yali-code/noctella-web/actions/runs/51030372848
The first two are fixed within this task; the metadata mismatch is documented as
a production activation blocker without changing its historical schema. Later
exact-head CI must pass before this Draft PR is considered validated.
