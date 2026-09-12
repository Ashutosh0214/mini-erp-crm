# Case Study 2 backend upgrade

This upgrade stays on `case-study-2-upgrade`. No frontend screens, deployment configuration, production environment files, or existing migrations were changed. Nothing was pushed.

## Reused code and models

The existing Express app, Prisma/PostgreSQL connection and adapter, JWT authentication (including checking the user's current database role), `allow` RBAC middleware, Zod validators, HTTP errors, pagination, Product/category master data, StockMovement history, customer CRM and challans remain in use. Existing React/Axios/cache/layout code is unchanged.

New models: Location, Inventory, InventoryTransaction, WorkOrder, InternalTransfer, CustomerOrder and CustomerOrderItem. Product gains inventory/work-order/transfer relations. User gains creator/assignee relations. StockMovement gains an optional unique idempotency key. `Product.currentStock` is a **compatibility cache of total physical inventory**, synchronized in the same transaction as inventory changes; it is not the Case Study 2 source of truth.

`Inventory` owns physical and reserved stock for each unique `(productId, locationId, batch)` bucket. PostgreSQL CHECK constraints enforce nonnegative physical/reserved quantities, reservations no larger than physical stock, positive document/movement quantities, and valid transfer locations/timestamps. Available quantity and work-order shortage are derived, never stored:

```text
availableQuantity = physicalQuantity - reservedQuantity
workOrder.availableQuantity = sum(physicalQuantity - reservedQuantity)
  for that work order's product and location, across all batches
shortageQuantity = max(requiredQuantity - availableQuantity, 0)
```

## Migration

`prisma/migrations/20260911000000_case_study_2_inventory/migration.sql` adds the new tables, role, constraints, foreign keys and indexes. It runs in a transaction. Existing products are backfilled into their original warehouse location under batch `LEGACY`, with physical stock equal to the old currentStock and zero reserved. Old movement history remains intact; the backfill is an opening balance rather than fabricated historical batch movements.

Do not reset the database. Apply the additive migration with `prisma migrate deploy` after reviewing it against the intended development database. Tests check both existing-data backfill and deployment of the complete migration chain to an empty database.

## Roles

Existing wire/database names remain PascalCase for compatibility:

| Case Study 2 role | Stored/API role | Access |
| --- | --- | --- |
| ADMIN | Admin | All operations; work order creation |
| OPERATIONS | Operations | Inventory adjustments, work orders and transfers |
| SALES | Sales | Customer orders/reservations; existing CRM/challans |
| Legacy warehouse | Warehouse | Same operational backend permissions as Operations |
| Legacy accounts | Accounts | Existing read access; no new module permissions |

Operations can update only work orders assigned to them; Admin can update any. Work orders move ASSIGNED -> IN_PROGRESS -> COMPLETED, with invalid/repeated transitions returning 409. Work orders describe requirements; creating/completing one does not consume or reserve stock.

The seed adds `admin@erp.com / Admin@123`, `operations@erp.com / Operations@123`, and `sales@erp.com / Sales@123`, and retains Warehouse/Accounts demo accounts. Existing users/passwords are preserved on reruns. It adds Ranchi Warehouse and Kolkata Warehouse, Wireless Mouse (`WM-001`) and Keyboard (`KB-001`). Mouse batch `WM-BATCH-001` has opening physical quantities 100 and 80 respectively, reserved 0; Keyboard gets matching demo quantities under `KB-BATCH-001`. Existing buckets are never reset on seed reruns.

## APIs and payloads

All routes require a Bearer JWT. Admin is implicitly permitted by the existing RBAC middleware. Lists use the existing `{ data, total, page, limit, totalPages }` shape with `page`/`limit`, except `/locations`, which returns a location array. IDs are UUIDs. Quantities must be integer numbers between 1 and 2147483647. Missing resources return 404, invalid input 400, missing/invalid authentication 401, disallowed roles 403, and insufficient stock/duplicate operations/invalid transitions 409.

| Method | Route | Role |
| --- | --- | --- |
| GET | /api/locations | Admin, Operations/Warehouse, Sales |
| GET | /api/inventory | Admin, Operations/Warehouse, Sales |
| POST | /api/inventory/movements | Admin, Operations/Warehouse |
| POST | /api/work-orders | Admin |
| GET | /api/work-orders | Admin, Operations/Warehouse |
| GET | /api/work-orders/:id | Admin, Operations/Warehouse |
| PUT | /api/work-orders/:id/status | Admin or assigned Operations/Warehouse user |
| POST | /api/transfers | Admin, Operations/Warehouse |
| GET | /api/transfers | Admin, Operations/Warehouse |
| GET | /api/transfers/:id | Admin, Operations/Warehouse |
| POST | /api/transfers/:id/dispatch | Admin, Operations/Warehouse |
| POST | /api/transfers/:id/receive | Admin, Operations/Warehouse |
| POST | /api/orders | Admin, Sales |
| GET | /api/orders | Admin, Sales |
| GET | /api/orders/:id | Admin, Sales |

Inventory can be filtered by `productId` and `locationId`. Work-order responses include current available and shortage quantities. Customer order responses include items.

```json
// POST /api/work-orders
{ "locationId": "<uuid>", "productId": "<uuid>", "requiredQuantity": 120, "assignedUserId": "<uuid>" }
// PUT /api/work-orders/:id/status
{ "status": "IN_PROGRESS" }
// POST /api/transfers
{ "sourceLocationId": "<uuid>", "destinationLocationId": "<different-uuid>", "productId": "<uuid>", "batch": "WM-BATCH-001", "quantity": 20 }
// POST /api/orders -- use a stable unique key for this logical order
{ "idempotencyKey": "sales-order-001", "items": [{ "inventoryId": "<uuid>", "quantity": 60 }] }
// POST /api/inventory/movements -- stable unique key for this adjustment
{ "productId": "<uuid>", "locationId": "<uuid>", "batch": "WM-BATCH-001", "quantity": 10, "type": "IN", "reason": "Supplier receipt", "idempotencyKey": "receipt-001" }
```

Customer-order item product/location/batch fields are copied from the authoritative inventory bucket by the server; callers cannot supply conflicting values. Duplicate inventory buckets within an order are rejected. There is no reservation release/fulfilment API in this assignment; orders remain RESERVED.

## Transfer and reservation guarantees

REQUESTED changes no stock. Dispatch locks the transfer, validates REQUESTED, locks its product/source bucket, checks available stock, decreases only source physical stock, records an OUT inventory transaction, and marks DISPATCHED with dispatchedAt. Destination stock remains unchanged while in transit.

Receipt locks the same transfer, requires DISPATCHED, locks its product, creates or finds the destination bucket, increases destination physical stock, records an IN transaction, and marks RECEIVED with receivedAt. Source/destination use the same batch. The state change and stock movement share a single database transaction. A second dispatch/receipt waits for the first lock and then returns 409. Unique movement keys (`transfer:<id>:dispatch/receive`) and a unique logical reference constraint provide an additional duplicate guard.

Order creation locks all affected products in a stable sorted order, then locks inventory rows with PostgreSQL SELECT FOR UPDATE. Availability is read **after** locks are acquired. The reservation increases reservedQuantity only, with unchanged physicalQuantity. Order creation, all items, reservations, and ledger entries commit together or roll back together. When two requests reserve 80 and 50 from 100, the second waits and checks the committed remainder, so both cannot succeed. The same locks serialize reservations against transfers, adjustments, legacy movements and challan confirmations. Database constraints provide a final invariant guard. Locks are deliberately conservative (per product across locations) for correctness; this may reduce write throughput for very busy products.

Orders require an idempotencyKey; retrying it returns 409 without reserving again. New inventory adjustments also require one. The legacy `/api/stock-movements` API accepts an optional `Idempotency-Key` header; old callers can still omit it, but identical POSTs without a key represent separate movements. Preserve the key across retries. Transfer action keys are generated from the transfer ID and action.

## Backward compatibility

Legacy product creation/opening stock and IN movements use batch LEGACY at `warehouseLocation`; OUT movements and challan confirmations allocate available stock across buckets in stable ID order. They cannot consume customer-reserved stock. Product currentStock edits are interpreted as changes to total physical stock and applied through Inventory. Changing warehouseLocation edits the legacy default receipt location; it does not relocate existing inventory. Use transfers for relocation.

Old screens still show total physical stock under their existing stock labels; some previously called it available stock. The new `/api/inventory` response is the correct source for availability. Backend validation protects reservations even if a legacy screen overstates availability. The unmodified frontend role type/session allowlist does not yet recognize Operations; use Admin or existing Warehouse accounts in that UI until the frontend phase adds Operations support. The Operations account works through backend authentication and APIs now. No frontend screens or files were changed in this backend-only phase.

All inventory writers must use the shared transactional helpers. Product.currentStock should not be edited directly in SQL; it is a cached compatibility total. Existing CRM/challan routes remain available. No automatic link between an order reservation and a challan is introduced.

## Verification and commands

`npm test` uses the existing Node test runner plus a development-only `embedded-postgres` dependency. It starts native PostgreSQL on loopback in a fresh temporary directory, exercises real independent sessions, and shuts it down/removes only its temporary directory. It never reads the app DATABASE_URL as a test target. The integration suite checks the five required cases, concurrency, migration backfill, duplicate order/adjustment keys, transaction rollback, work-order rules, database constraints, and legacy stock compatibility. A separate empty disposable database validates Prisma migration deploy/status and repeated seed execution.

If embedded binaries cannot run (for example, a root-only CI container), set TEST_DATABASE_URL to an explicitly designated PostgreSQL test-server connection with CREATEDB permission. The suite creates and drops only new randomly named `erp_test_*` and `erp_seed_*` databases. It never resets existing databases.

PowerShell commands for the existing project:

```powershell
Set-Location D:\mini-erp-crm\server
npm ci
npx prisma validate
npx prisma generate
npm run typecheck
npm run build
npm test
# Ensure local .env DATABASE_URL and DIRECT_URL target the intended development database.
npx prisma migrate deploy
npx prisma migrate status
npm run db:seed
npm run dev
```

The database migration/seed commands above apply to your configured development database and have deliberately not been run against it by this upgrade. No production environment variables were modified.

Verified on 2026-09-11: Prisma validation and client generation passed; backend build passed; application and test TypeScript checks passed; `npm test` passed all 24 tests (zero failures/skips), including all five mandatory cases, simultaneous 80/50 reservations, migration deploy/status and two seed runs on native PostgreSQL. `git diff --check` passed. The configured application database was not migrated or seeded.
