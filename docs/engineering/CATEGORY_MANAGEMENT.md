# Category management — implementation and verification

## OBSERVE

Isolated worktree: `.category-management`; branch `feat/category-management`.
Base: latest fetched `origin/main`, `06d99f458bb5a2d311ffc4e81cf9877f38a0d229`.
Other worktrees/branches were preserved.

The existing category form accepted raw parent IDs and loaded only 100 records.
Category writes lacked parent existence/cycle checks and a permanent-delete route.
Canonical product links are `products.category_id`; children use
`categories.parent_id`. Archive is a flag, so filtering active records would
miss deletion blockers. No schema migration was needed.

## ACT

- Create/Edit use named ancestry dropdowns with `None (top-level)`.
- All category pages are loaded, including archived categories. Archived options
  are labelled. Editing excludes self and every descendant, including archived
  descendants. The server independently checks parent existence and cycles.
- `None` sends explicit `parentId: null`, allowing removal of an existing parent;
  omission in an API update still preserves the current parent.
- Each row has Add subcategory, preselecting that parent in a fresh create form.
  The form is brought into view and focused. A Parent column shows relationships.
- Delete asks for confirmation, then calls authenticated
  `DELETE /api/categories/:id` with the existing `products.edit` permission and
  app-level origin protection. Success is 204; missing category is 404.
- Any linked product or direct child blocks permanent deletion with a readable
  409 reason. Neither product status nor category active state is filtered, so
  archived records block it too. Both reasons are returned when both apply.
- Checks and writes share a transaction at the repository boundary, including
  callers that bypass the route/service. SQLite callbacks remain synchronous
  under an immediate transaction. PostgreSQL serializes category mutations with
  a transaction-scoped category table lock, avoiding opposite-parent write skew;
  deletion also holds a product table lock while inspecting current links.
- No cascade deletion, automatic reassignment, archive policy change or live
  database operation. Archive and Restore remain available for linked categories.

## VERIFY

Passed:

```powershell
npm.cmd exec -w apps/api -- vitest run tests/categories.test.ts tests/categoryManagement.test.ts tests/productWriteRepositorySprint27.test.ts
# 135 passed, 3 files
npm.cmd exec -w apps/api -- vitest run tests/categoryManagementHttp.test.ts
# 5 passed
npm.cmd exec -w apps/admin -- vitest run src/app/categories/page.test.tsx
# 9 passed
npm.cmd run typecheck -w apps/api
npm.cmd run typecheck -w apps/admin
# Both passed
npm.cmd exec -w apps/admin -- next lint --file src/app/categories/page.tsx --file src/lib/categoryParentOptions.ts --file src/app/categories/page.test.tsx
# No warnings or errors
git diff --check
# Passed
```

Verified independently through actual SQLite service/repository and authenticated
Express HTTP tests, plus interactive React/jsdom form/action tests:

| Scenario | Result |
| --- | --- |
| Cameras & Optics → Digital Cameras | Child created with canonical parent ID; named dropdown/preselection verified |
| Existing-category reparenting | New parent persisted; None detaches to top level |
| Self-parenting / deep cycles | Rejected; existing hierarchy unchanged |
| Simultaneous opposite reparenting | One succeeds, one rejected; no cycle |
| Empty active or archived category deletion | Deleted; parent preserved; subsequent read gives 404 |
| Linked active or archived product | Deletion blocked; category and product link preserved |
| Active or archived child | Deletion blocked; parent/child relationship preserved |
| Delete confirmation cancelled | No delete request |
| Blocked deletion UI | Server reason displayed; category retained |
| Archive / Restore with linked records | Preserved |
| More than 100 categories | Later-page archived parent option available |
| Authentication / permission / origin | Unauthorized mutation requests refused |

Initial UI test issues were corrected: the row selector had become ambiguous
because parent names also appear in the new Parent column; the 101-category DOM
fixture needed a scoped query and a 15-second test timeout on this machine.
The final nine UI checks passed.

PostgreSQL: `categoryManagementPostgres.test.ts` contains two runtime checks for
hierarchy/concurrency/lifecycle and archived-link blockers, using only the existing
guarded disposable database harness. Both were explicitly skipped locally because
`POSTGRES_TEST_DATABASE_URL` is absent. No PostgreSQL runtime acceptance is claimed.
PostgreSQL deletion locks temporarily block product writes while checking links;
validate this path and contention on a disposable PostgreSQL instance before
claiming that runtime has been verified. No native browser session was used for
this category task; UI verification used jsdom.

## Changed files

- `apps/admin/src/app/categories/page.tsx`
- `apps/admin/src/app/categories/page.test.tsx`
- `apps/admin/src/lib/categoryParentOptions.ts`
- `apps/api/src/repositories/product-write/categoryMutations.ts`
- `apps/api/src/repositories/product-write/drizzle.ts`
- `apps/api/src/repositories/product-write/types.ts`
- `apps/api/src/routes/categories.ts`
- `apps/api/src/services/categories.ts`
- `apps/api/src/validation/category.ts`
- `apps/api/tests/categoryManagement.test.ts`
- `apps/api/tests/categoryManagementHttp.test.ts`
- `apps/api/tests/categoryManagementPostgres.test.ts`
- This verification note.

The user authorized committing and pushing this scoped implementation after review.
No PR creation, merge or deployment is included in this delivery.
