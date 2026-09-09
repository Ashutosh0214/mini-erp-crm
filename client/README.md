# Ledger — Mini ERP + CRM frontend

React, Vite, TypeScript, Tailwind CSS, React Router and Axios. The backend is unchanged.

```powershell
cd D:\mini-erp-crm\client
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm run dev
```

Set `VITE_API_BASE_URL=http://localhost:5000/api` in `client/.env`. This is also the development fallback, so `.env` is optional for local use. Restart Vite after changing environment values. Vite environment variables are public; never put secrets in them.

The frontend runs at http://localhost:5173 (strict port to match backend CORS). Keep the backend running at http://localhost:5000 in another terminal. For a fresh checkout run `npm ci` first. Run `npm run typecheck` and `npm run build` to verify; `npm run preview` previews the compiled build. Production hosting must route unknown paths to `index.html` for React Router.

Includes login, protected routing, dashboard, customer CRUD/follow-ups, product creation/editing, inventory ledger and stock forms, challan creation/details/confirmation. Admin can edit all modules, Sales can edit CRM/challans, Warehouse can edit products/inventory, and Accounts has read access. Test credentials are under the collapsible assessment account section on login.

JWT and user identity are stored in localStorage. Logout clears this application's session keys; API 401 responses clear authentication and redirect to login. Backend permissions remain authoritative.

Dashboard totals use API totals and every product page for an exact low-stock count. Selectors load all records. Stock is issued only by backend confirmation. Failed confirmations remain Draft and show the server error. Financial values are shown in INR; challan values are product totals, without tax. The movement API supplies creator IDs, so the ledger shows the current user's email where known and the original ID otherwise.
