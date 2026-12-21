# Category Hierarchy Phase 2 — review evidence

## Base and isolation

Base main/reference: `54c8fc87d7ace167f854dfdb273898fda2cd68dd` (PR #524 merge).
Isolated branch: `feat/category-hierarchy-phase2`.
Worktree: `.category-hierarchy-phase2`.
Implementation HEAD: the local commit containing this note; full SHA is reported
in the delivery message. No push, PR, merge, deployment or production access.

## OBSERVE → ACT → VERIFY

Minimal delta inspection confirmed the supplied flat-rendering findings. Category
read repositories already expose parentId internally, but the public projection
omitted it. Public category product filtering matched exactly one category.
Home discovery and the Shop category selector also flattened the category list.
Both drivers use the same product-read repository implementation with their own
schemas. No schema migration or data repair operation was necessary.

Implemented one iterative shared hierarchy traversal. Siblings sort by displayOrder,
then name and ID using deterministic string comparison. Each node is visited at
most once; traversal does not recurse. Admin keeps active and archived roots,
children, unavailable-parent records and cyclic legacy records visible. Broken
branches have repair labels, and existing management actions/guards are preserved.

Public hierarchy navigation contains only active branches connected to a valid
root. Inactive-parent branches, orphans and cycles are excluded. Categories and
home discovery show roots only. Category pages show direct children above products
and all ancestors in breadcrumbs; the same navigation works at every level.
Responsive cards reuse the existing Noctella styles and existing category URLs.
The Shop dropdown orders and indents valid category choices rather than presenting
children as unrelated roots. Sitemap consumption of the public category list still
receives valid descendants, preserving their existing URLs.

Parent category product browsing resolves a subtree once and uses its IDs in the
same SQL IN predicate for product rows and counts. No descendant-product unions or
joins can duplicate products. The existing published/not-paused restriction,
sorting, pagination, collection/search intersections and exact-category related
product matching remain in place. Category metadata is loaded once per public
projection request and reused across rows, eliminating per-product category reads.
Existing photo/collection projections are unchanged; this is not a general
optimization of all pre-existing per-product projection queries.

## API contract

All existing endpoint paths and slugs remain unchanged. Additive public fields:

- `GET /api/public/categories`: each item includes displayOrder and optional
  parentId; items still contain the full valid active hierarchy, in tree order.
- `GET /api/public/categories/:slug`: adds ancestors (root to parent) and direct
  children. Both contain safe public category projections, without recursive
  nested objects. Invalid/inactive branches return the existing 404 response.
- `GET /api/public/products?categorySlug=...`: includes that category plus its valid
  active descendants. Unknown/invalid branches return an empty result and zero
  total, rather than falling back to an unfiltered catalog.
- `categoryIds` is an internal repository query option, not a new public query
  parameter. Internal categoryId/categorySlug matching is otherwise unchanged.

Public product category names/links are omitted when their assigned category is
outside the valid active hierarchy. Products are not reassigned or deleted; their
eligibility in unfiltered Shop/collection/search results remains unchanged.

## Exact verification results

API targeted group 1 — **50 passed, 4 skipped**:

```powershell
npm.cmd exec -w apps/api -- vitest run tests/categoryHierarchy.test.ts tests/categoryHierarchyCatalog.test.ts tests/publicCatalog.test.ts tests/categoryManagement.test.ts tests/categoryManagementHttp.test.ts
```

API targeted group 2 — **12 passed, 3 skipped**:

```powershell
npm.cmd exec -w apps/api -- vitest run tests/wishlistResolutionSprint173.test.ts tests/postgresPublicCatalogSprint154.test.ts
```

Admin — **11 passed**:

```powershell
npm.cmd exec -w apps/admin -- vitest run src/app/categories/page.test.tsx
```

Storefront — **51 passed**:

```powershell
npm.cmd exec -w apps/storefront -- vitest run src/tests/categoryHierarchy.test.tsx src/tests/taxonomyBrowseTransitionsSprint170.test.tsx src/tests/shopMarketplaceSprint167.test.tsx src/tests/shopMarketplaceSprint168.test.tsx
```

Total: **124 passed; 7 PostgreSQL tests skipped**. No unrelated full suite run.

Also passed:

```powershell
npm.cmd run build -w packages/shared
npm.cmd run typecheck -w apps/api
npm.cmd run typecheck -w apps/admin
npm.cmd run typecheck -w apps/storefront
npm.cmd exec -w apps/admin -- next lint --file src/app/categories/page.tsx --file src/app/categories/page.test.tsx
npm.cmd exec -w apps/storefront -- next lint --file src/app/categories/page.tsx --file 'src/app/category/[slug]/CategoryPageClient.tsx' --file src/app/shop/page.tsx --file src/components/CategoryDiscovery.tsx --file src/components/CategoryLinks.tsx --file src/lib/types.ts --file src/tests/categoryHierarchy.test.tsx
git diff --check
```

The initial API typecheck caught missing lookup arguments during the projection
change; these were corrected before the final API typecheck and regression runs.
Final lint reported no warnings or errors.

## Acceptance coverage

| Requirement | Evidence |
| --- | --- |
| Admin parent/child order and indentation | Rendered Cameras & Optics, Lenses, Digital Cameras, Compact Cameras, Other at depths 0/1/1/2/0; sibling ordering and management actions asserted |
| Roots only in Storefront | Categories page and home discovery exclude independent Digital Cameras, orphan and cycle entries |
| Cameras & Optics → Digital Cameras | Direct child link appears above the product grid, including when products are empty |
| Multiple levels/direct URLs | Digital and Compact pages use unchanged URLs, direct children and complete ancestor links |
| Parent products, totals and pagination | SQLite fixture returns exactly four eligible products across two pages, without duplicates; child and grandchild totals also checked |
| Publication restrictions | Draft, reserved and paused descendants excluded; existing catalog regression coverage passes |
| Inactive/orphan/cyclic data | Invalid branches hidden publicly, direct invalid category URLs rejected, Admin records retained and repairable |
| Safe traversal | Cycles/self-links terminate; 5,000-level fixture traverses without recursive overflow |
| Existing management | Existing create/reparent/detach/delete blocker/Archive/Restore/auth/origin tests pass |
| Collection/search/related/wishlist | Existing behavior plus intersection and exact-category related regression assertions pass |
| Read-only behavior | Category assignments unchanged before/after browsing; no runtime write or migration added |

## SQLite/PostgreSQL evidence and remaining limits

SQLite was executed against disposable in-memory databases through real
repositories and services, with existing authenticated HTTP management regressions.
UI verification used React/jsdom, not a native browser session. No production
build or remote CI run is claimed.

The new catalog hierarchy fixture is parameterized for both SQLite and PostgreSQL,
using each driver's actual schema/context. Four PostgreSQL cases cover navigation,
pagination/counts/no category N+1, invalid branches and unchanged intersections/
assignments. Three existing PostgreSQL catalog regressions are also included.
All seven were explicitly skipped locally because POSTGRES_TEST_DATABASE_URL is
not configured. PostgreSQL runtime acceptance therefore remains **UNVERIFIED**;
a real disposable PostgreSQL run is the remaining compatibility verification gate.
The implementation uses the same Drizzle IN predicate and shared hierarchy policy
for both drivers; application typechecks alone do not prove runtime parity.

Each public request reads active category metadata once. Metadata traversal and
subtree binding grow with taxonomy size; no large-taxonomy performance benchmark
or unlimited-size claim is made. Existing per-product photo/collection query costs
are outside this task.

## Decisions made within the approved scope

- Equal sibling orders tie-break by name, then ID.
- An active child under an inactive or malformed ancestry is not a valid public
  branch and is not promoted to a root. Its direct category URL returns 404 until
  the hierarchy is repaired/reactivated in Admin.
- Home discovery shows roots; Shop still permits selecting any valid level, with
  indentation. The public list remains complete for existing sitemap consumers.
- Hidden category navigation metadata is suppressed without changing product
  publication status or assignments.
- No new endpoint, public descendant toggle or database migration was introduced.

## Changed files

- `packages/shared/src/categoryHierarchy.ts`
- `packages/shared/src/index.ts`
- `apps/admin/src/app/categories/page.tsx`
- `apps/admin/src/app/categories/page.test.tsx`
- `apps/api/src/repositories/product-read/types.ts`
- `apps/api/src/repositories/product-read/drizzle.ts`
- `apps/api/src/services/publicCatalog.ts`
- `apps/api/tests/categoryHierarchy.test.ts`
- `apps/api/tests/categoryHierarchyCatalog.test.ts`
- `apps/storefront/src/lib/types.ts`
- `apps/storefront/src/components/CategoryLinks.tsx`
- `apps/storefront/src/components/CategoryDiscovery.tsx`
- `apps/storefront/src/app/categories/page.tsx`
- `apps/storefront/src/app/category/[slug]/CategoryPageClient.tsx`
- `apps/storefront/src/app/shop/page.tsx`
- `apps/storefront/src/tests/categoryHierarchy.test.tsx`
- This note.

No existing production category, product ID/SKU, inventory, stock movement, Invoice
Cost Set, accounting/PDF report, Photo Master/publication workflow, payment,
shipping, SEO slug/canonical URL, Render configuration or billing was modified.
No database migration, destructive data operation or remote push was performed.

## Authorized remote verification follow-up

The owner authorized push and PR creation after verifying clean implementation HEAD
`539411aad5347e996b312bda4250857f815fdb19`. The existing test:postgres command now
includes categoryHierarchyCatalog.test.ts (four PostgreSQL cases) alongside the
three existing postgresPublicCatalogSprint154.test.ts cases. CI checkout is pinned
to the PR head SHA (or github.sha outside PRs), making tested source provenance
explicit. These CI-only wiring changes do not alter category runtime behavior.
Successful local suites were not repeated. Remote results belong to the exact PR
head and will be reported after CI finishes. No merge or deployment authorized.
