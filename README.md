# Mini ERP + CRM

An existing React/Vite/TypeScript and Node/Express/Prisma/PostgreSQL application, upgraded on `case-study-2-upgrade`. Case Study 1 customer CRM, follow-ups, products, stock-movement history and challans remain available.

See [backend setup](server/README.md) and [frontend setup](client/README.md) for the original deployment and configuration details. No production deployment is performed by these changes.

## Case Study 2 - Mini Operations ERP Upgrade

**Inventory → Work Order → Stock Check → Internal Transfer / Shortage → Customer Reservation**

The existing layout now includes Inventory, Work Orders, Internal Transfers and Customer Orders, with role-aware desktop/mobile navigation. The backend remains the authority for permissions, availability and state transitions.

| Role | Workflow |
| --- | --- |
| Admin | Inventory, work-order creation/assignment/status, transfers, customer reservations |
| Operations | Inventory adjustments, work orders assigned to them, transfer request/dispatch/receipt |
| Sales | Inventory visibility, customer orders with stock reservation; existing CRM/challans |
| Warehouse | Backward-compatible Operations permissions |
| Accounts | Existing read-only Case Study 1 pages and movement ledger |

Demo users: `admin@erp.com / Admin@123`, `operations@erp.com / Operations@123`, `sales@erp.com / Sales@123`. These are public assessment credentials, not production secrets. Re-running seed preserves existing passwords and inventory.

### Inventory and stock checks

Multi-location inventory is stored per product, location and batch, with physical and reserved quantities. Available is calculated on the backend:

```text
available = physical - reserved
shortage = max(required - available at the work-order product/location, 0)
```

The Inventory page displays quantities, products/SKUs/categories, locations and batches, with product/location/batch filters. Summaries total the returned server values across filtered buckets. `LEGACY` batches preserve Case Study 1 opening stock. The legacy `Product.currentStock` remains a synchronized total of physical stock for older screens.

Admin creates work orders and assigns an eligible operations user. ASSIGNED → IN_PROGRESS → COMPLETED is the supported lifecycle. Backend-derived shortage is visible, and “Arrange transfer” prefills the destination/product/quantity. Work orders themselves do not reserve or consume stock.

### Internal transfers

- **Requested:** stock remains unchanged at both locations.
- **Dispatched:** source physical stock decreases after available-stock validation; destination remains unchanged.
- **Received:** destination physical stock increases once, after the stock arrives.

State-aware buttons and confirmation panels explain each action. The transfer row lock, state validation and unique movement keys prevent duplicate dispatch/receipt. All stock effects and status changes share a database transaction.

### Customer reservations and concurrency

Customer orders support 1–100 distinct inventory buckets. Reserving 60 from physical 100/reserved 0 results in physical **100**, reserved **60**, available **40**. Reservation does not issue goods physically.

PostgreSQL product/bucket row locks serialize competing reservations and stock movements. Availability is checked after locking. Two users requesting 80 and 50 from 100 cannot both succeed. Database CHECK constraints prevent negative inventory or reserved quantities exceeding physical stock. Unique idempotency keys prevent duplicate orders and adjustment transactions; frontend retries preserve the same key for unchanged payloads.

Axios attaches JWTs, handles 401 logout and 403 permission messages, and invalidates the shared read cache on mutations. Pages refetch their data after stock changes; stock is never changed optimistically in the frontend.

### Run locally

Node.js 24 and PostgreSQL are used by this project. Keep real environment values only in ignored local `.env` files. The frontend uses `VITE_API_BASE_URL`; its fallback is the relative `/api`, never a hardcoded production localhost URL.

```powershell
cd D:\mini-erp-crm\server
npm ci
npx prisma generate
npx prisma migrate status
# Only when migrations are pending, against the intended development database:
npx prisma migrate deploy
# Only when demo data is needed:
npm run db:seed
npm run dev
```

In a second terminal:

```powershell
cd D:\mini-erp-crm\client
npm ci
# Local client/.env: VITE_API_BASE_URL=http://localhost:5000/api
npm run dev
```

Open `http://localhost:5173`. No changes to Render/Vercel environments are required for local testing.

### Quality checks

```powershell
cd D:\mini-erp-crm\server
npm run typecheck
npm run build
npm test
npx prisma validate
npx prisma generate
npx prisma migrate status
cd ..\client
npm run typecheck
npm run build
```

Backend tests allocate disposable native PostgreSQL databases, check all five mandatory inventory/security cases, concurrency, rollback, migrations and repeatable seeding. They do not reset the configured app database.

### Assignment deliverables

- [ER diagram](docs/CASE_STUDY_2_ER_DIAGRAM.md)
- [API contracts and examples](docs/CASE_STUDY_2_API.md)
- [Postman collection v2.1](docs/Mini-Operations-ERP.postman_collection.json)
- [Six-minute demo script](docs/CASE_STUDY_2_DEMO_SCRIPT.md)
- [Live verification preparation](docs/LIVE_VERIFICATION_NOTES.md)
- [QA and security results](docs/CASE_STUDY_2_QA.md)
- [Backend implementation notes](server/CASE_STUDY_2.md)

Optional damaged stock, partial receipt, reservation cancellation and location restrictions are intentionally not implemented. See the study notes for proposed extension points.

### Repeatable browser verification

Google Chrome must be installed. The browser suite uses the existing frontend/backend against its own fresh, seeded native PostgreSQL cluster and local ports 5001/5174. It never changes the configured application database. It exercises role logins, the complete 100 → transfer 30 → physical 130 → reserve 60 → available 70 flow, duplicate receipt, over-reservation, forbidden role actions, mobile navigation and console errors.

```powershell
cd D:\mini-erp-crm\client
npm run test:e2e
```

For a fresh interactive demo, start `node --import tsx scripts/demo-server.ts` from `server`, then from `client` run:

```powershell
$env:VITE_API_BASE_URL = 'http://127.0.0.1:5001/api'
npm run dev -- --port 5174
```

Open `http://localhost:5174`. Stop the disposable demo server when finished; its temporary database is discarded. These are process-local environment overrides, not edits to production configuration.
