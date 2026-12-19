# Admin demo pivot: Day 0 evidence (19 Dec 2026)

- `day0.mjs`: the script. It starts slot-engine, payment and tenant-management from `dist/` against a **local scratch Postgres** and a throwaway tenant. It touches no server and no JBC data. Run from a built checkout with `INTERNAL_SERVICE_KEY`, `DATABASE_URL` (scratch DB) and `NODE_ENV=development`. Adjust `REPO` at the top.
- `day0-results.json`: the output of the final run, services built from `main` at `6f10ce2`.
- Findings drawn from it: F-350, F-351 (T1, T2), F-353 (T3), F-352 (T4), F-354 (T5); T6 is the provisioning gap. See `docs/plans/admin-demo-day0-step1-plan.md`.
- `day0-results-after-step1.json`: the same script re-run against the Step 1 build (PR for demo pivot Step 1): T1 `simulate-capture` is now 404 (flag unset, `NODE_ENV=development`), T2 confirm with no payment is now 409 `PAYMENT_NOT_CAPTURED`; T3 (CLOSED override, F-353) is unchanged because it is deliberately not fixed in Step 1.
