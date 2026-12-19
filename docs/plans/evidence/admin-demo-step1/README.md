# Admin demo pivot Step 1: live proof of the admin screens (19 Dec 2026)

`uiproof.mjs` starts tenant-management, slot-engine and identity-auth from `dist/` against a **local scratch Postgres**, starts the admin-v2 Vite dev server, seeds a throwaway tenant and owner, then drives a real headless Chromium:

1. Branch Settings shows the "Payments and holds" card: **Online payments is disabled** with a "Coming soon" badge; the hold policy starts at "30 minutes".
2. Selecting "Until the slot starts" saves (`Tenant.holdPolicy` read back from the DB as `UNTIL_SLOT_START`) and survives a reload.
3. A hold is created through the real guest API (30-minute TTL), forced past its `heldUntil`, and released by the **real** `held_booking_expiry` job (`releaseReason = HOLD_EXPIRED`). The Ledger then shows it as **"Hold expired"**.

Files: `uiproof-results.json` (assertions), `1-branch-settings-before.png`, `2-branch-settings-after-save.png`, `3-ledger-hold-expired.png`.
Run: from a built checkout with a scratch `DATABASE_URL`, `INTERNAL_SERVICE_KEY` and `NODE_ENV=development` exported; `OUT_DIR` for output; `CHROMIUM_PATH` if the Playwright browser is not installed for the repo's Playwright version. No server, no JBC data.
