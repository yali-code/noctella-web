# Dated Stock Receipts and Sales reports

## Scope and isolation

OBSERVE: inspected the canonical stock movement, order, order-item, marketplace-order,
return and reversal records, existing sale-date convention, Stock recorded-cost rules,
and existing report/export authentication and contracts.

ACT: implemented only in `feat/dated-reports-pdf`, isolated worktree
`.dated-reports-pdf`, based on latest fetched main
`57ab874bd6777682048eecc2ce5af4d1599ee122`. Existing worktrees and branches were preserved.
No database migrations, production access, deployment or feature flags were involved.

## Behavior and accounting conventions

- `/reports` has Last 7/30/90 days and Custom. Default: Last 30 calendar days,
  including today in Europe/Sofia. Custom start/end dates are inclusive.
- Both endpoints receive identical resolved calendar dates, avoiding different
  ranges if a request crosses local midnight. UTC end boundaries are exclusive;
  each local midnight is converted independently for daylight-saving changes.
- Stock Receipts reads positive canonical `stock_movements`, including explicitly
  labelled return receipts, adjustments and sale cancellation rollbacks. It does
  not infer receipt activity from current stock quantities.
- Receipt values use current recorded product purchase costs, not historical
  receipt-cost snapshots. Only usable non-negative EUR costs (or unspecified
  purchase currency, following Stock) are valued. Unit costs are rounded to cents
  before multiplication. Missing/unusable costs remain unknown; affected rows
  show "Not recorded" and totals are labelled partial. Known zero costs are valid.
- Sales uses order creation as the existing ERP sale-date convention, with order
  line SKU/title snapshots and line currency/amount. Paid, shipped, delivered and
  completed statuses count as sales. Other statuses, cancellations, refunded orders
  and financial reversals have separate totals. Statuses reflect current records.
- Completed returned units are separately dated by completion time and valued at
  proportional original line value. These are not refund payouts and are not
  deducted from gross sales. Shipping and order-level tax adjustments are excluded.
- No currencies are converted or combined. Marketplace associations cannot multiply
  order lines. Distinct sold SKU count covers the Sales bucket only.
- Screen pagination is 50 rows; the PDF includes every filtered row, repeated
  headers, page numbers, selected range, totals and accounting notes. Both use the
  exact same loaded view; PDF download never refetches or takes a page slice.
- PDF generation uses bundled pdfmake and Roboto fonts locally in the browser.
- Existing inventory and sales JSON/CSV paths and implementations are unchanged.
  The legacy Sales export currently has the generic product-row schema; it is
  deliberately preserved and is distinct from the new dated Sales report/PDF.

## Changed application files

- `apps/admin/src/app/reports/page.tsx`
- `apps/admin/src/components/reports/DatedReportFilters.tsx`
- `apps/admin/src/components/reports/DatedReportPanel.tsx`
- `apps/admin/src/lib/datedReportView.ts`
- `apps/admin/src/lib/datedReportPdf.ts`
- `apps/api/src/routes/erp.ts`
- `apps/api/src/services/datedReports.ts`
- `packages/shared/src/types/datedReports.ts`
- `packages/shared/src/index.ts`
- `apps/admin/package.json` and `package-lock.json`: pdfmake and its types.

## Verification

Focused API checks:

```powershell
npm.cmd exec -w apps/api -- vitest run tests/datedReportRange.test.ts tests/datedStockReceipts.test.ts tests/datedSalesReport.test.ts tests/datedReportsHttp.test.ts tests/erpReportsAnalyticsBridge.test.ts
```

Coverage: Sofia inclusive boundaries (23-hour spring and 25-hour autumn days),
SQL UTC and explicit-offset timestamps, presets/invalid dates, receipt costs and
partial totals, unusable overflowing costs, complete 105-row results, immutable
stock ledger, sales snapshots/statuses/reversals/returns, independent currency
buckets, authentication, HTTP 400 handling and legacy inventory/sales exports.

Focused admin checks:

```powershell
npm.cmd exec -w apps/admin -- vitest run src/app/reports/page.test.tsx src/lib/datedReportPdf.test.ts
npm.cmd run typecheck -w apps/api
npm.cmd run typecheck -w apps/admin
```

Coverage: filters/default/invalid input, identical endpoint ranges, independent
report errors, preserved export links, independent receipt/sales pagination and
full-result download, actual multi-page PDF generation and empty reports.

Synthetic samples: `output/pdf/stock-receipts-sample.pdf` and
`output/pdf/sales-activity-sample.pdf`, each 105 rows across four pages.
PDF.js extraction verified every SKU, Cyrillic titles, selected range and summary
lines. Every page was rendered; full-size first pages and all-page contact sheets
were visually inspected for wrapping, repeated headings, footers and clipping.
No out-of-bounds text was detected. Raw checks, rendered pages and contact sheets
are retained under `tmp/pdfs`, including `verification.json`.

Test files: the five API files and two admin files above, plus the synthetic
fixture `apps/admin/src/test-utils/datedReportFixture.ts`.

Results: **43 unique API tests and 9 admin tests passed**. The combined API run
passed 42 tests; after adding one legacy Sales export regression, the HTTP file
was rerun with all 6 tests passing. Both API and admin typechecks passed.
`git diff --check` passed for tracked changes.

## Limits and rollback

Local database integration used disposable SQLite fixtures, not PostgreSQL or
production data. PostgreSQL SQL is implemented but has not been runtime-tested
here. UI regression checks use jsdom. Native Chrome download checks now also passed
(see below); full production build/CI has not been run. PDF parsing/rendering
used the actual production generator.
Large date ranges intentionally return all filtered results and can require
substantial browser memory; no silent result truncation is applied.

Rollback is a code revert of these isolated changes. No persistent data migration
or historical movement rewrite needs reversal. Review artifacts remain local.

## Follow-up native browser verification

Used a separate Chrome window, the normal Next.js /reports screen on loopback,
real ERP report handlers, and 105 synthetic canonical receipt/order rows in a
fresh in-memory SQLite database. A local-only fixture bootstrap created a real
session through the existing login service; no application authentication code
or production configuration was changed. No background jobs/provider calls ran.

Selected Custom through the actual form controls and applied each range:

| Report | Inclusive Sofia range | Rows | Screen and downloaded PDF totals |
| --- | --- | --- | --- |
| Stock Receipts | 2026-03-29 to 2026-03-29 | 105 | 105 distinct SKUs; 105 units; EUR 1284.40, partial |
| Sales | 2026-10-25 to 2026-10-25 | 105 | 104 sold SKUs; sales EUR 1272.05 / 103 units; sales USD 12.35 / 1 unit; cancellations EUR 12.35 / 1 unit |

Clicked each report's Download PDF button. Chrome reported both downloads
complete. Opened each downloaded file from Chrome Downloads in the built-in PDF
viewer: four pages each, correct printed dates, identical loaded timestamp,
row count and summary values. Visually checked layout and Cyrillic text.
Independent PDF.js parsing of the actual downloaded bytes confirmed all 105 SKU
identifiers across pages, printed range and every displayed summary line.
No runtime code corrections were needed following these browser checks.

Exact filenames, byte counts and SHA-256 digests are recorded in
[evidence/dated-reports-browser-verification.json](evidence/dated-reports-browser-verification.json).
Downloaded PDF copies are retained locally under output/pdf; they are not source
files. The disposable fixture runner is local under tmp.

**PostgreSQL runtime verification: NOT RUN.** These browser checks used SQLite;
they do not establish PostgreSQL runtime compatibility. No production service or
database was accessed.
