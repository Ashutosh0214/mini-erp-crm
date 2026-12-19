# Mini ERP + CRM

A full-stack operations workspace for customer relationship management, product cataloguing, inventory control, work orders, internal transfers, stock movements, and customer challans/reservations.

The project is split into a React/Vite frontend and a Node.js/Express API backed by PostgreSQL and Prisma. The API is the source of truth for authentication, authorization, inventory availability, and stock-changing transactions.

## Features

### CRM and sales

- Customer CRUD with search, pagination, status, type, contact, and business details.
- Follow-up history with next-follow-up dates and notes.
- Product catalog with SKU, category, price, warehouse location, and minimum-stock threshold.
- Challan creation, product-line snapshots, yearly numbering, detail view, and confirmation.
- Confirmed challans issue stock atomically; drafts do not reserve or deduct inventory.

### Operations ERP

- Multi-location, multi-batch inventory with physical, reserved, and available quantities.
- Work-order creation, operations assignment, stock checks, shortage calculation, and status lifecycle: `ASSIGNED -> IN_PROGRESS -> COMPLETED`.
- Internal transfer lifecycle: `REQUESTED -> DISPATCHED -> RECEIVED`.
- Stock movement ledger for receipts, issues, adjustments, dispatches, and receipts.
- Customer reservations that increase reserved quantity without reducing physical stock.
- Row locking, database constraints, transactions, and idempotency keys for safe concurrent stock operations.

### Frontend experience

- Responsive desktop/mobile navigation and protected routes.
- Role-aware actions and pages.
- Shared Axios API client with JWT attachment, 401 logout handling, 403 messages, cache invalidation, and read prefetching.
- INR formatting, loading/error states, pagination, retry controls, and workflow confirmations.

## Roles

| Role | Main access |
| --- | --- |
| Admin | Full access; creates and assigns work orders; manages transfers and reservations |
| Operations | Inventory adjustments, assigned work orders, transfer request/dispatch/receipt |
| Sales | Inventory visibility, customers, follow-ups, customer orders/reservations, challans |
| Warehouse | Backward-compatible inventory and product management permissions |
| Accounts | Read-only access to the existing CRM and movement ledger |

Seeded assessment accounts:

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@erp.com` | `Admin@123` |
| Operations | `operations@erp.com` | `Operations@123` |
| Sales | `sales@erp.com` | `Sales@123` |
| Warehouse | `warehouse@erp.com` | `Warehouse@123` |
| Accounts | `accounts@erp.com` | `Accounts@123` |

These credentials are for local/demo use only.

## Architecture

```text
React 19 + Vite + TypeScript
        |
        | Axios / JWT / JSON API
        v
Express 5 + TypeScript + Zod validation
        |
        | Prisma 7 + pg adapter
        v
PostgreSQL
```

Important backend rules:

- `available = physical - reserved`.
- A work order checks availability but does not reserve or consume stock.
- A requested transfer changes no stock.
- Dispatch reduces source physical stock; receipt increases destination physical stock once.
- A reservation increases reserved stock while physical stock stays unchanged.
- Challan confirmation deducts physical stock and writes `OUT` movements in one transaction.
- Database checks prevent negative physical/reserved quantities and reserved quantities above physical quantities.
- Idempotency keys protect stock movements, reservations, and transfer actions from duplicate retries.

## Repository layout

```text
client/                 React/Vite application
  src/pages/            Dashboard, CRM, inventory, orders, transfers, and work orders
  src/services/         API, operations, caching, and prefetch logic
  tests/                Playwright browser workflows
server/                 Express/Prisma API
  src/app.ts            Routes, auth, validation, and error handling
  src/inventory.ts      Inventory and stock transaction logic
  prisma/schema.prisma  Database model and constraints
  prisma/migrations/    Versioned database migrations
  prisma/seed.ts        Repeatable demo data seed
  tests/                API, cache, concurrency, and case-study tests
docs/                   API, ER diagram, Postman, QA, and demo documentation
```

## Requirements

- Node.js 24+
- PostgreSQL 14+ or a compatible hosted PostgreSQL database such as Neon
- Google Chrome for the Playwright suite

## Local setup

### Configure the API

```powershell
cd D:\mini-erp-crm\server
npm ci
Copy-Item .env.example .env
```

Set `DATABASE_URL`, `DIRECT_URL` (preferred for Prisma CLI), `JWT_SECRET`, `PORT=5000`, and `CORS_ORIGIN=http://localhost:5173` in `server/.env`. Keep credentials and secrets out of Git.

```powershell
npx prisma generate
npx prisma migrate deploy
npm run db:seed
npm run dev
```

The API runs at `http://localhost:5000`.

### Start the frontend

```powershell
cd D:\mini-erp-crm\client
npm ci
Copy-Item .env.example .env
npm run dev
```

The frontend runs at `http://localhost:5173`. `client/.env` should contain `VITE_API_BASE_URL=http://localhost:5000/api` when the API is local.

## Useful commands

Backend: `npm run dev`, `npm run build`, `npm start`, `npm run typecheck`, `npm test`, `npm run db:seed`.

Frontend: `npm run dev`, `npm run build`, `npm run preview`, `npm run typecheck`, `npm run test:e2e`.

## API overview

Only `GET /api/health` and `POST /api/auth/login` are public. All other endpoints require `Authorization: Bearer <JWT>`.

| Resource | Endpoints |
| --- | --- |
| Auth/health | `GET /api/health`, `POST /api/auth/login` |
| Customers | `GET/POST /api/customers`, `GET/PUT /api/customers/:id`, `POST /api/customers/:id/followups` |
| Products | `GET/POST /api/products`, `GET/PUT /api/products/:id` |
| Stock | `GET/POST /api/stock-movements` |
| Challans | `GET/POST /api/challans`, `GET /api/challans/:id`, `POST /api/challans/:id/confirm` |
| Operations | Inventory, work-order, transfer, location, and customer-reservation routes implemented in `server/src/app.ts` and `server/src/inventory.ts` |

List endpoints support pagination and return `data`, `total`, `page`, `limit`, and `totalPages`. IDs are UUIDs. Validation errors return `400`; authentication and permission failures return `401`/`403`; missing records return `404`; business conflicts return `409`.

## Verification

```powershell
cd server
npm run typecheck
npm run build
npm test
npx prisma validate

cd ..\client
npm run typecheck
npm run build
```

The browser suite uses disposable test infrastructure and covers role login, inventory movement, transfers, reservations, duplicate actions, forbidden actions, mobile navigation, and console errors:

```powershell
cd client
npm run test:e2e
```

## Documentation

- [Backend guide](server/README.md)
- [Frontend guide](client/README.md)
- [Case Study 2 backend notes](server/CASE_STUDY_2.md)
- [API contracts](docs/CASE_STUDY_2_API.md)
- [ER diagram](docs/CASE_STUDY_2_ER_DIAGRAM.md)
- [Postman collection](docs/Mini-Operations-ERP.postman_collection.json)
- [Demo script](docs/CASE_STUDY_2_DEMO_SCRIPT.md)
- [QA results](docs/CASE_STUDY_2_QA.md)
- [Live verification notes](docs/LIVE_VERIFICATION_NOTES.md)

## Security notes

Never commit `.env` files, database credentials, or production JWT secrets. Frontend Vite variables are public and must not contain secrets. Replace all demo credentials before using the application outside local development or assessment use.
