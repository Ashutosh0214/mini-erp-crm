# Case Study 2 QA and security report

Verified on 2026-09-12 against the existing project on `case-study-2-upgrade`.

## Results

| Check | Result |
| --- | --- |
| Backend application/test/demo-helper TypeScript check | PASS |
| Backend build | PASS |
| Prisma validate / generate | PASS, Prisma 7.10.0 preserved |
| Configured database migration status | PASS: all 3 migrations applied; read-only status check |
| Full backend suite | PASS: 25 tests, 0 failures, 0 skipped |
| Frontend application/Playwright TypeScript check | PASS |
| Frontend production build | PASS |
| Chrome browser workflow | PASS: 1 complete end-to-end scenario with desktop/mobile assertions |
| Browser page errors / unexpected console errors | None in final passing scenario |
| Postman collection | PASS against the official Collection v2.1 JSON schema using a draft-04 validator |
| Secret scan | No findings in tracked history and current unignored project files |

The configured database was not reset, reseeded or changed by the browser tests. Browser tests use isolated ports 5001/5174 and a disposable seeded native PostgreSQL cluster. The existing local app can run separately on 5000/5173. Production environment files, Render/Vercel settings and deployment configuration were not changed. Nothing was pushed or merged to main.

## Required business-rule tests

All five mandatory cases pass: cannot reserve beyond availability; cannot transfer beyond availability; destination increases only after receipt; duplicate receipt is rejected; unauthorized operations are rejected. The concurrent 80/50 reservation test against 100 also passes with independent native PostgreSQL sessions. Further tests cover rollback, duplicate keys, work-order state transitions, safe assignee lookup, database constraints, legacy stock compatibility, migration backfill/deploy/status and repeated seed execution.

The Windows-only test cleanup issue discovered during QA was corrected by setting the disposable PG18 cluster's disk I/O method to synchronous. This avoids detached I/O workers during teardown; it does not serialize database sessions or disable row locking. The final backend test run exited normally with 25 passing tests.

## Browser scenario actually exercised

Verification method: automated Chrome via Playwright, with visual inspection of captured desktop/mobile screenshots.

1. Admin login; Ranchi mouse batch verified physical 100 / reserved 0 / available 100; Kolkata physical 80.
2. Admin creates requirement 130 assigned to Operations; backend shortage 30 appears.
3. Operations login survives reload; restricted customer-order navigation is absent; assigned work starts.
4. Shortage action prefills a Kolkata → Ranchi transfer for 30. REQUESTED leaves both locations unchanged.
5. Dispatch reduces Kolkata to 50 while Ranchi remains 100.
6. Receipt increases Ranchi to 130; receive action disappears. A repeated API receipt returns 409; Ranchi stays 130. Work-order stock check becomes sufficient.
7. Sales creates a multi-item reservation: mouse 60 and keyboard 10. Mouse becomes physical 130 / reserved 60 / available 70.
8. Reserving 71 more mouse units shows the backend insufficient-inventory error.
9. Sales transfer API request returns 403; direct forbidden frontend route shows a permission message.
10. Mobile navigation works at 390 px without page overflow; the orders table scrolls horizontally for additional columns. Accounts retains its movement ledger; Warehouse retains inventory adjustments.

Screenshots are written to ignored `client/test-results/`. The first browser attempts identified a test locator mismatch and a missing favicon; both were corrected before the final successful run.

## Security and dependency audit

`node server/scripts/scan-secrets.cjs` examines tracked history and the current tracked/unignored files. It checks for real local DATABASE_URL/DIRECT_URL/JWT_SECRET values and database passwords without printing them, environment files accidentally tracked, private-key/token signatures, and non-placeholder environment examples. No findings were reported. The examples contain placeholders/local development URLs. Public seeded assessment passwords in README/Postman/tests are intentional demo credentials.

The scan is a targeted check, not a guarantee that every possible secret format can be recognized. Real `.env` files and browser artifacts remain ignored.

Frontend audit: 0 vulnerabilities. Backend audit: 4 high-severity package reports in the existing Prisma dependency chain (`prisma`, `@prisma/config`, `deepmerge-ts`, `mysql2`). npm's offered remediation is a Prisma downgrade to 6.19.3, not a safe non-breaking fix for this project. Prisma was not downgraded/upgraded; no release candidate, forced audit fix or dependency override was applied. Recheck stable upstream fixes before production deployment. See advisories [GHSA-ggr8-5vv4-36mx](https://github.com/advisories/GHSA-ggr8-5vv4-36mx), [GHSA-3f6p-5ww8-9rcr](https://github.com/advisories/GHSA-3f6p-5ww8-9rcr), and [GHSA-rgwj-5xj2-c3m3](https://github.com/advisories/GHSA-rgwj-5xj2-c3m3).

## Reproduce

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
npm run test:e2e
cd ..
node server/scripts/scan-secrets.cjs
git diff --check
```

The browser test requires installed Google Chrome and free local ports 5001/5174. Start a fresh isolated demo for the exact initial 100/80 quantities; instructions are in the root README. Existing used databases should not be reset for presentation.

**Verdict: READY FOR LOCAL DEMO.** The dependency audit findings remain documented for production review; no production deployment was requested or performed.

Final configured-app smoke check: Admin, Operations and Sales each logged in successfully (HTTP 200) through the local API. Read-only inventory verification confirmed Ranchi mouse 100 physical / 0 reserved / 100 available and Kolkata mouse 80 / 0 / 80. Thus the exact baseline remains available in the configured database; only the isolated browser database was changed during the workflow test.
