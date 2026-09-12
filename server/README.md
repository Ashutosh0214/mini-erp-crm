# Mini ERP + CRM API

Node.js 24, TypeScript, Express, PostgreSQL, Prisma, JWT, bcrypt and Zod.

## Setup (PowerShell)

Create a Neon project/database if you do not already have one. In Neon's Connect dialog, enable connection pooling and copy the supplied pooled URL into `DATABASE_URL` for runtime. Then disable pooling and copy the direct URL for the **same branch/database** into `DIRECT_URL` for Prisma CLI migrations. Keep `sslmode=require` and every other security parameter supplied by Neon. Do not construct hostnames or credentials manually. Existing single direct-URL configurations still work: Prisma CLI falls back to `DATABASE_URL` when `DIRECT_URL` is unset.

```powershell
cd D:\mini-erp-crm\server
npm install
if (!(Test-Path .env)) { Copy-Item .env.example .env }
# Set DATABASE_URL (pooled runtime) and DIRECT_URL (direct CLI) from Neon in .env.
# Set JWT_SECRET to a random secret (32+ characters).
npx prisma migrate deploy
npm run db:seed
npm run build
npm run dev
```

For a compiled server use `npm start` instead of `npm run dev`. Port defaults to 5000.
`npm run typecheck` and `npm test` run static checks and database-independent HTTP smoke checks.

DATABASE_URL format (placeholders only): `postgresql://USERNAME:PASSWORD@HOST/DATABASE?sslmode=require`.
Replace any localhost or YOUR_PASSWORD placeholder in your existing `.env`. Never commit real credentials; `.env` is ignored by Git. No local PostgreSQL installation is needed.
Percent-encode special characters in username/password (`@` becomes `%40`).
The checked-in initial migration is applied by `prisma migrate deploy`; this command does not require a shadow database. The seed creates/resets the four assessment users. Successful live migration and seeding require a valid reachable Neon database.

## Authentication and permissions

POST `/api/auth/login` with `{ "email": "admin@erp.com", "password": "Admin@123" }`.
Use the returned token as `Authorization: Bearer <token>`. Tokens expire after eight hours.
Only login and GET `/api/health` are public.

| Role | Email | Password | Access |
| --- | --- | --- | --- |
| Admin | admin@erp.com | Admin@123 | All endpoints |
| Sales | sales@erp.com | Sales@123 | Read all; create/update customers, followups, create/confirm challans |
| Warehouse | warehouse@erp.com | Warehouse@123 | Read all; create/update products and stock movements |
| Accounts | accounts@erp.com | Accounts@123 | Read all |

Seed is repeatable and resets these four assessment passwords.

## API

| Method | Path | Body / behavior |
| --- | --- | --- |
| GET | /api/health | Process health |
| POST | /api/auth/login | email, password |
| POST | /api/customers | customerName, mobile, email, businessName, customerType, address; optional gstNumber, status, followUpDate, notes |
| GET | /api/customers | Search customerName/mobile/email/businessName with `search`; `page=1&limit=20` |
| GET | /api/customers/:id | Customer with followup history |
| PUT | /api/customers/:id | Any subset of customer fields |
| POST | /api/customers/:id/followups | notes; optional followUpDate (also updates customer next followup) |
| POST | /api/products | productName, sku, category, unitPrice, warehouseLocation; optional currentStock, minimumStock |
| GET | /api/products | Search name/SKU/category; page, limit |
| GET | /api/products/:id | Product |
| PUT | /api/products/:id | Any subset of product fields; stock changes produce adjustment movements |
| GET | /api/stock-movements | page, limit; optional productId |
| POST | /api/stock-movements | productId, quantity, movementType (IN/OUT), reason |
| POST | /api/challans | customerId, items: [{ productId, quantity }] |
| GET | /api/challans | page, limit |
| GET | /api/challans/:id | Challan with customer and snapshot items |
| POST | /api/challans/:id/confirm | No body required |

Lists return `{ data, total, page, limit, totalPages }`, with limit at most 100.
IDs are UUIDs. Dates accept `YYYY-MM-DD` or ISO timestamps with timezone; nullable followUpDate clears it.
Customer types: Retail/Wholesale/Distributor; statuses: Lead/Active/Inactive.
Quantities are positive integers; stock/minimumStock and prices cannot be negative. Prices accept at most two decimal places and serialize as decimal strings.
Create responses use 201; validation errors 400; invalid credentials 401; forbidden role 403; missing records 404; stock/status/unique conflicts 409.

Challans start Draft and snapshot product name, SKU and price at creation. Duplicate product lines are rejected. Numbers use an atomic per-UTC-year counter (`CH-2026-0001`). Drafts do not reserve or deduct stock.
Confirmation locks the challan and all products in stable order inside a Prisma transaction, checks every quantity, then deducts stock and creates OUT movements. Concurrent/repeated confirmation cannot issue stock twice. Insufficient stock rolls the entire transaction back. Cancelled is represented in the schema; no cancellation endpoint was requested.
Opening stock and manual product stock adjustments are recorded in the movement ledger. All stock mutations acquire the same product locks.

## Performance and connections

Runtime already uses one shared PrismaPg/pg connection pool per process. A Neon pooled runtime URL helps reuse database connections across application instances; it does not eliminate network round trips or compute wake-up. No pool-size/timeout changes or credentials are required by this code change. For Prisma 7 the CLI URL belongs in prisma.config.ts (DIRECT_URL preferred), while src/db.ts uses DATABASE_URL. See [Prisma connection configuration](https://www.prisma.io/docs/orm/prisma-client/setup-and-configuration/databases-connections).

Migration 20260909000000_list_read_indexes adds indexes for the existing createdAt DESC, id ASC list ordering on customers, products, movements and challans, plus the product-filtered movement ordering. It replaces two narrower indexes instead of retaining duplicates. Existing customerName, SKU, challan number, customer-followup and challan-item indexes remain. No speculative status/creator indexes are added: current routes do not filter on them. Name/email searches use case-insensitive contains, so ordinary B-tree indexes would not accelerate them. Trigram indexes would require a separate evidence-based decision for larger catalogs.

Apply the checked-in migration with npx prisma migrate deploy after configuring the CLI connection. It is not applied by a build. Regular CREATE INDEX can block writes during the build; schedule deployment appropriately for a large database. No rows, constraints, or business rules change. Exact counts still scan matching rows; deep offset pagination and full-catalog selectors retain their existing semantics.

To measure, run npm run dev and compare the endpoint timing logs across repeated navigation. The client development console logs only actual network requests taking more than 500 ms, including failed requests. Cache hits produce no network timing. Compare the first request after idle with warm requests separately. Use EXPLAIN (ANALYZE, BUFFERS) on representative SELECT queries after deploying indexes to verify query plans on your data; no live database speedup is claimed from build checks alone.

Client reads retain stale data during refresh, including refresh failures, and keep error messages visible. Record edit forms opt out so background defaults cannot overwrite or mismatch edits. All writes still clear the read cache before and after the request (including failures); this deliberately covers related customer/challan/product/inventory/dashboard views. Login/logout and cross-tab session changes clear all cached data. Only same-resource mounted content is preserved during a reload; page/record/user keys remain isolated.

Login prefetches only the dashboard customer-count page and five recent challans. A loaded dashboard prefetches the first ten customers and products; all prefetches share existing request/resource keys, never block navigation, and do not fetch further pages. No component-wide memoization was added without profiling evidence; inventory already uses a memoized product lookup.

## Case Study 2 backend upgrade

See [CASE_STUDY_2.md](CASE_STUDY_2.md) for the inventory migration, API payloads, Operations role, transactional transfer/reservation rules, native PostgreSQL tests, legacy compatibility details and setup commands.
