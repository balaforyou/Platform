# Step 3 plan: demo tenant polish (read-only plan, no code, not committed)

## 1. Seed the demo tenant (owner, OWNER role, GUEST_BOOKING only)
Reuse `scripts/provision-tenant.mjs` (idempotent, JSON config like `scripts/tenants/jbc.json`; it already does tenant, branches, pools, resources, booking rules, availability patterns through internal-key calls). Add `scripts/tenants/demo.json` for the NEW demo tenant (own subdomain, never JBC data). The script does not create users or entitlements, so extend it (or add a sibling `scripts/seed-demo-owner.mjs`) with:
- owner `User` (STAFF, verified email of Bala's choice) and `RoleAssignment` role OWNER, `branchId` null, same shape the Step 1 and Step 2 proofs seed through Prisma;
- one `ModuleEntitlement` GUEST_BOOKING (start 2020-01-01, no MEMBER_MANAGEMENT, so the nav shows only guest screens);
- defaults stay `paymentMode` OFFLINE, `holdPolicy` MINUTES_30 (Step 1 defaults).
Guard: refuse to run against `badminton_db` rows that belong to other tenants (only creates by subdomain), print what it created; `--dry-run` supported. Size: S (half a day). Needs one input from Bala: demo subdomain, owner email, branch name and timezone, court names and prices.

## 2. Sample bookings so the dashboard looks live
New `scripts/seed-demo-bookings.mjs` (or a `--bookings` flag): through the real API with a few demo guests (names and phones clearly fictional): a spread of CONFIRMED (cash and UPI, via the new record-payment route so recorder fields are real), 2-3 HELD with future deadlines (shows "Awaiting payment"), 1 expired hold ("Hold expired"), 1 cancelled, over today and the next 6 days, respecting the daily cap of 3 per guest (use several guests). Re-runnable: tags by a guest-phone prefix and clears only its own rows first. Caveat: HELD deadlines age (30 minutes), so the script is re-run right before the demo (documented in the runbook line), or the demo tenant uses UNTIL_SLOT_START for the demo hours. Size: S-M (1 day with the dashboard read-back).

## 3. Logo URL field and guest header
Facts found: `Tenant.logo` exists; PATCH `/tenants/:id` already accepts `logo`; the public tenant response and the manifest route (`/tenants/:id/manifest.json`, one 512x512 icon from `logo`) already use it; the push icon already reads the tenant logo (F-334, `pushBranding.ts`). Missing: no admin field, and the guest header does not render the logo (only `/logo.png` default and the PWA's static icons).
- admin-v2: a "Logo URL" text field in Branch Settings next to the existing tenant fields, owner only, https URL validation (client and the PATCH route: scheme https, max length), live preview, Save through the existing tenant PATCH.
- guest PWA: render `tenant.logo` in the header (fallback to the current wordmark on load error).
- Check list (evidence, not code): manifest JSON shows the icon; push icon cache entry written (`tenant-branding-v1`); install prompt icon. Known limits to state: manifest icon is declared 512x512 for any image, so a non-square or small image will look off; the logo must be hosted by Bala (allowed image host, https); the service worker icon is cached per origin on first load.
Size: M (1.5 days incl. tests and a Chromium check).

## 4. Wording pass (top screens only)
Dashboard, Ledger, Guest Management/Walk-in, Branch Settings headers, and the guest pay, confirmation and history screens: replace internal terms ("Pending" for held -> "Awaiting payment", "Released" etc.), make deadline, "pay at the venue" and cancellation copy consistent. Text-only, no logic. Beyond the top screens is on the cut line. Size: S (0.5-1 day).

## 5. Schedule (today is Sat 19 Dec; checkpoint 22 Dec: Step 2 core merged)
| Day | Work | Gate |
|---|---|---|
| Sat 19 | Step 2 core built, PR #158 open, plans PR #157 open | Bala reviews |
| Sun 20 | Address review on #158; seed script (section 1) can start on a separate branch, no overlap with booking paths | #158 merged on Bala's go (target 20-21) |
| Mon 21 | F-353 plan check (short) then Option A: shared `assertDateNotClosed`, three booking paths, guest availability hide, conflict count includes HELD | needs #158 merged |
| Tue 22 | F-353 PR with regression and Chromium proof; sample bookings script (section 2) | **Checkpoint: if #158 is not merged by end of 22 Dec, report at once** |
| Wed 23 | Logo field and guest header (section 3), wording pass (section 4), full local rehearsal of the demo script on the demo tenant | Local build and test complete (Chief's date) |
| 24-25 Dec | VM work (Bala's separate task), no code from here | |
| 26 Dec | Demo | |
Risk order if time runs short (cut line): refund row/"Mark returned", wording beyond top screens, pool-create form, per-slot price override. F-353 must not run in parallel with Step 2 (same booking paths).

## 6. Open points for Bala
1. Demo tenant details (subdomain, owner email, branch, courts, prices, timezone).
2. Logo: hosted URL, or should the repo carry a file? (A file in the repo needs a static path on the tenant host; a URL is simpler.)
3. Demo hold policy: UNTIL_SLOT_START avoids deadlines ageing out mid-demo.

## 7. Defaults ruled by Bala (19 Dec 2026), until the demo-tenant details arrive
- Logo: a file committed in the repo (served from the tenant host's static path) plus a second, URL-based option (the admin "Logo URL" field). Both are supported; the manifest and push icon read `Tenant.logo`, so a repo file is referenced by its site-relative or absolute https path.
- Branch timezone: `Asia/Kolkata`.
- Seeded holds use `UNTIL_SLOT_START`, so deadlines do not age out during the demo (replaces open point 3 above).
- Still needed from Bala: subdomain, owner email, branch and court names and prices.
- Status: plan only. Nothing is built until the details arrive. Refund row and "Mark returned" come only if time remains after Step 3.
