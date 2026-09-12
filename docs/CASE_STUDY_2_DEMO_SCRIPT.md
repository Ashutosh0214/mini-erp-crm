# Case Study 2 demo — 6 minutes

Use a fresh isolated demo database for the exact quantities below. Never reset existing assessment/production data for a demo. Seed Ranchi mouse 100/0 and Kolkata mouse 80/0 in WM-BATCH-001. On an already-used database, first read the actual quantities and adapt the required quantity/transfer; do not claim the initial stock is still 100. Keep Postman ready for the rejection checks. Use seeded public assessment credentials from the README.

| Time | Action | Ready-to-speak script |
| --- | --- | --- |
| 0:00–0:30 | Login as Admin | “This is our existing Mini ERP and CRM, extended for operations. Admin assigns work; Operations handles stock transfers; Sales reserves customer stock. The API enforces these permissions.” |
| 0:30–1:05 | Inventory: filter Wireless Mouse, Ranchi, WM-BATCH-001 | “Inventory is specific to product, location and batch. Physical is 100, reserved is zero, and available is 100. Available equals physical minus reserved. Kolkata also has 80 units.” |
| 1:05–1:50 | Work Orders: create Ranchi / Wireless Mouse / 130 / operations@erp.com | “Admin assigns a requirement of 130. The server reports 100 available and a shortage of 30. Work orders do not themselves move or reserve stock.” |
| 1:50–2:35 | Arrange transfer; login as Operations if demonstrating separation; Kolkata → Ranchi / WM-BATCH-001 / 30 | “Operations requests 30 units from Kolkata. The transfer is Requested. Neither location changes yet.” |
| 2:35–3:15 | Dispatch and confirm; check Inventory | “Dispatch removes 30 from Kolkata, leaving 50. Ranchi is still 100 because goods are in transit. The server validates available source stock inside the transaction.” |
| 3:15–3:55 | Receive and confirm; check Inventory and Work Orders | “Receipt increases Ranchi to 130. The transfer is Received and the receive button disappears. Available stock now covers the work requirement. Repeating receipt through Postman returns 409 and adds nothing.” |
| 3:55–4:55 | Logout; login Sales; Customer Orders; reserve 60 from Ranchi mouse batch | “Sales selects the exact inventory bucket and reserves 60. Physical stays 130, reserved becomes 60, and available becomes 70. This is a reservation, not a physical dispatch.” |
| 4:55–5:35 | Try reserving 71; attempt restricted Sales transfer through Postman | “Over-reservation is rejected. A Sales transfer request is rejected with 403. Hidden buttons are only a convenience; backend authorization is authoritative.” |
| 5:35–6:00 | Show passing mandatory/concurrency tests | “With 100 available, simultaneous reservations of 80 and 50 cannot both succeed. PostgreSQL locks, transactions and database constraints protect stock. Unique keys and transfer state checks prevent duplicates.” |

Before recording: close unrelated tabs, verify local API/frontend are running, and refresh stock after each step. Copy actual IDs to Postman with its location/inventory/login scripts. Do not run the optional adjustment request during this baseline demo. Keep the same order idempotency key for retries, but change it for a new logical order.
