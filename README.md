Mini ERP + CRM

A full-stack workspace for managing customers, products, inventory, work orders, internal transfers, stock movements, and customer challans and reservations.

Built with a React/Vite frontend and a Node.js/Express API backed by PostgreSQL and Prisma. The API is the single source of truth for authentication, authorization, and all stock-changing transactions.

Features

CRM and Sales

Customer management with search, pagination, and follow-up history
Product catalog with SKU, category, price, and minimum-stock threshold
Challans with yearly numbering. Confirming a challan deducts stock atomically; drafts do not.

Operations ERP

Multi-location, multi-batch inventory with physical, reserved, and available quantities
Work orders: ASSIGNED -> IN_PROGRESS -> COMPLETED
Internal transfers: REQUESTED -> DISPATCHED -> RECEIVED
Stock movement ledger and customer reservations
Row locking, transactions, and idempotency keys for safe concurrent stock updates

Frontend

Responsive layout, protected routes, and role-aware pages
Shared Axios client with JWT handling, caching, and prefetching
Roles
Role	Main access
Admin	Full access, including work orders, transfers, and reservations
Operations	Inventory adjustments, assigned work orders, and transfers
Sales	Customers, follow-ups, reservations, and challans
Warehouse	Inventory and product management
Accounts	Read-only access to CRM and the movement ledger

Demo accounts (local use only): admin@erp.com / Admin@123, operations@erp.com / Operations@123, sales@erp.com / Sales@123, warehouse@erp.com / Warehouse@123, accounts@erp.com / Accounts@123

Architecture
text
React 19 + Vite + TypeScript
        |  Axios / JWT / JSON API
Express 5 + TypeScript + Zod
        |  Prisma 7 + pg adapter
PostgreSQL

Key rules

available = physical - reserved
Work orders and transfer requests do not change stock
Dispatch reduces source stock; receipt increases destination stock once
Reservations increase reserved stock only
Challan confirmation deducts stock and writes OUT movements in one transaction
Project Structure
text
client/   React/Vite app and Playwright tests
server/   Express/Prisma API, migrations, seed data, and tests
docs/     API contracts, ER diagram, Postman collection, QA, and demo notes
Requirements
Node.js 24+
PostgreSQL 14+ (or a hosted option such as Neon)
Google Chrome (for Playwright tests)
Getting Started

1. API

powershell
cd server
npm ci
Copy-Item .env.example .env

In server/.env, set DATABASE_URL, DIRECT_URL, JWT_SECRET, PORT=5000, and CORS_ORIGIN=http://localhost:5173. Then run:

powershell
npx prisma generate
npx prisma migrate deploy
npm run db:seed
npm run dev

2. Frontend

powershell
cd client
npm ci
Copy-Item .env.example .env
npm run dev

Set VITE_API_BASE_URL=http://localhost:5000/api in client/.env. The app runs at http://localhost:5173.

Testing
powershell
cd server
npm run typecheck && npm test

cd ../client
npm run typecheck && npm run test:e2e
API Overview

Only GET /api/health and POST /api/auth/login are public. All other routes need Authorization: Bearer <JWT>.

Resource	Endpoints
Customers	/api/customers, /api/customers/:id, /api/customers/:id/followups
Products	/api/products, /api/products/:id
Stock	/api/stock-movements
Challans	/api/challans, /api/challans/:id, /api/challans/:id/confirm
Operations	Inventory, work-order, transfer, location, and reservation routes

List endpoints return data, total, page, limit, and totalPages. Errors use 400 (validation), 401/403 (auth), 404 (not found), and 409 (conflict).

Documentation

See the docs/ folder for API contracts, the ER diagram, the Postman collection, QA results, and the demo script. Setup details for each app are in server/README.md and client/README.md.

Security

Never commit .env files or secrets, and never put secrets in VITE_ variables. Replace all demo credentials before any use beyond local development.
