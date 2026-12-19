# Step 3 plan (rev 2, 19 Dec 2026): the Coimbatore Sports Club demo tenant

Supersedes rev 1. Plan only: no code until Bala reviews. Build starts after the F-353 PR is up. Local only, no server work. Parked, no work: R11 (aggregator), R12 (CSV onboarding).

## 0. Inputs from Bala (the spec)
- Tenant "Coimbatore Sports Club", subdomain `csc`, owner `balaforyou@gmail.com` with the OWNER role (Google sign-in), timezone `Asia/Kolkata`. Badminton only, so the wording pass is dropped.
- Branches (Coimbatore): **RS Puram**, Courts 1-4; **Saravanampatti**, Courts 1-3. Hours 5:00 am to 11:00 pm, 60-minute slots, both.
- Guest prices: RS Puram 400 standard / 600 peak; Saravanampatti 350 / 500. Peak window 6:00 to 10:00 daily.
- Entitlements: GUEST_BOOKING only. Seed hold policy `UNTIL_SLOT_START`. `paymentMode` stays OFFLINE (the only settable mode).
- Logos: two generated placeholder files in the repo. Logo 1: a green "CSC" mark. Logo 2: a different colour and shape, used for the live change.
- Sample bookings: a mix of confirmed, held, cancelled and one expired hold, over the past few days and the coming week. The script must be re-runnable and idempotent.

## 1. Priority 1: rename existing courts
**Finding:** no rename route exists. Slot-engine has only `POST /resource-pools/:id/resources` (create); there is no PATCH or DELETE for a `Resource`. `Resource.name` is unique per pool (`@@unique([resourcePoolId, name])`).
**Plan (create and delete stay out of scope):**
- Slot-engine: `PATCH /resource-pools/:id/resources/:resourceId` with `{ name }`, placed next to the create route and built the same way: `getInternalOrAdminAuth`, `requireModuleEntitlement(GUEST_BOOKING, write)`, `requirePoolScope` (owner, or manager of that branch), the resource must belong to the pool (404 otherwise), name trimmed, 1-60 characters, unique in the pool case-insensitively (409 `RESOURCE_NAME_TAKEN`; the DB unique also maps P2002 to the same code). Returns the updated resource.
- admin-v2: a "Court names" card in Branch Settings (all roles that can open Branch Settings see it; owner and in-scope manager can edit): one row per court with an inline editable name, per-row Save, inline error for 409/validation. Data from the existing `usePools` resources, invalidating the pools query on success.
**Real callers to list at build time:** every reader of `Resource.name` (guest availability court labels via `describeCourtAssignment`, admin inventory grid, ledger "Court" column, walk-in flow, AuthorizedCourts), all read-only; nothing writes the name today except create. Bookings reference `resourceId`, not the name, so a rename never touches booking data.
**Tests:** regression (rename ok; duplicate name 409; other branch's manager 403; non-admin 403; entitlement off 403; cross-pool resource id 404), vitest for the form, live Chromium proof (rename shows in admin inventory and in the guest court label).
**Size:** S-M, about 1 day.

## 2. Priority 2: "Apply to all branches" on branch pricing
**Finding:** guest pricing is per branch (`Branch.guestStandardRate`, `guestPeakRate`, `guestPeakWindows`), saved by `PATCH /tenant/branches/:id/guest-pricing`. That route is owner-only (or internal key), GUEST_BOOKING-gated and validates the whole body (peak rate required when windows exist). It already accepts all three fields in one call, so **no new server route is needed**.
**Plan:** in `PricingRates.tsx` (owner only) add an "Apply to all branches" action with a confirmation dialog that names the other branches and shows exactly what will be copied (standard rate, peak rate, peak windows). It sends all three fields in one PATCH per other branch, one after another, and shows a per-branch result (so a partial failure is visible and safe to repeat; the call is idempotent). It copies the values currently saved for this branch, so if the form has unsaved edits the button asks to save first. Tenant-level inheritance is out of scope. Member pricing is untouched.
**Real callers:** `useSaveGuestPricing` (PricingRates only); readers of the branch fields are the guest price resolver and the Pricing screen, unchanged.
**Tests:** vitest (dialog contents, sequencing, partial failure), regression only if a server change appears (none planned), Chromium proof with two branches.
**Size:** S, about half a day.

## 3. Priority 3: logo URL field, guest header, manifest and push icon
**Facts found:**
- `Tenant.logo` exists. `PATCH /tenants/:id` already accepts `logo`. The public tenant response, the manifest route (`GET /tenants/:id/manifest.json`, one 512x512 icon from `logo`, none if unset) and the push icon (F-334: `pushBranding.ts` writes the tenant logo to the `tenant-branding-v1` cache for the service worker) all already read it.
- Missing: no admin field, and the guest header does not render the logo.
**Plan:**
- admin-v2: "Logo" field in Branch Settings, owner only: an https URL or a site-relative path starting with `/`; server-side validation added to the tenant PATCH (scheme https or leading `/`, max 500 characters, no `javascript:`/`data:`), live preview with a broken-image fallback, Save through the existing tenant PATCH.
- guest PWA: render `tenant.logo` in the header, falling back to the current wordmark on error or when unset.
- The two placeholder PNGs live under `apps/guest-member-pwa/public/tenants/csc/` (logo-1.png green "CSC" mark, logo-2.png different colour and shape), both 512x512 so the manifest's declared size is true. Tenant.logo is set to `/tenants/csc/logo-1.png` first, then switched to logo-2 live (or to any hosted URL: the second input option Bala asked for).
**What the Chromium proof will show:** change the logo in admin; reload the guest site; header shows the new logo; `manifest.json` lists the new icon; the push-branding cache entry holds the new logo. **Known limits to state in the PR:** an already-installed PWA keeps its old home-screen icon until the browser re-reads the manifest (not controllable from our side); the service worker's push icon updates when the guest app next loads; a relative `/tenants/csc/...` path resolves against the tenant host, so it works on any host that serves that tenant's PWA, while an https URL is host-independent.
**Size:** M, about 1.5 days.

## 4. Priority 4: the seed (`scripts/provision-tenant.mjs` plus a bookings script)
**Findings that shape the work:**
- The provisioning script is idempotent only for the tenant (by subdomain) and branch (by name). It `POST`s a new resource pool, resources, booking rule and availability pattern on **every** run, so a second run would duplicate courts. It must be made truly idempotent first: look up the pool by (branch, name) and the resources by name, upsert the booking rule, and skip a pattern that already exists.
- It creates no users, entitlements, pricing or hold policy. Add, all through existing internal-key routes: `POST /tenants/:id/entitlements` (GUEST_BOOKING only), `PATCH /tenants/:id` (`holdPolicy: UNTIL_SLOT_START`, `timezone`/branding), `PATCH /branches/:id` (working hours 05:00-23:00, timezone `Asia/Kolkata`), `PATCH /branches/:id/guest-pricing` (standard/peak and window `06:00-10:00`; the window end is checked at build against slot edges so that the 6, 7, 8 and 9 o'clock slots are peak and 10:00 is not).
- Owner: a STAFF `User` (email `balaforyou@gmail.com`, verified) plus `RoleAssignment` OWNER (branch null). No existing script creates one (the proofs do it through Prisma), so the seed does it through Prisma, guarded to the tenant's own rows. First Google sign-in links `googleId` to that user by email within the tenant (`findOrCreateMemberUser` matches on email), and roles come from tenant-management. **Risk to flag:** real Google verification cannot be exercised locally (only the dev login can); the real sign-in is first provable on the VM (24-25 Dec).
- Config: `scripts/tenants/csc.json` (two branches, each one pool "Courts" POOLED, capacity = court count, named resources Court 1..N, rules, pattern 05:00-23:00 daily with 60-minute slots, prices in the pool's default rate equal to the standard rate).
**Sample bookings (`scripts/seed-demo-bookings.mjs`):**
- Guests: 8 clearly fictional guests via the existing walk-in user route (phone prefix `+91900000…`).
- Future (next 7 days): through the real API with the internal key (`/bookings/negotiated` holds with the tenant's `UNTIL_SLOT_START` policy, then `record-payment` for cash/UPI so recorder fields are real): a spread of CONFIRMED, several HELD ("Awaiting payment"), one CANCELLED.
- Past (last 3-4 days) and the one expired hold: the API refuses started slots (`This slot has already started...`), so these are written directly through Prisma, as CONFIRMED/CHECKED_IN with captured intents and one `RELEASED_NO_SHOW` with `releaseReason HOLD_EXPIRED`. Local databases only: the script refuses to run unless the database name ends in `_test` or `_demo` (or an explicit `--i-know` flag).
- Idempotent and re-runnable: every row it creates carries an `idempotencyKey`/gateway-ref prefix `csc-demo-`; a re-run deletes only rows with that prefix, then recreates them relative to today, so dates roll forward. Never touches JBC or any other tenant.
**Tests/evidence:** run twice and show identical counts; DB read-back of the tenant, 2 branches, 7 courts, prices, entitlements (only GUEST_BOOKING), owner role; dashboard and ledger screenshots in Chromium; a negative check that re-running does not duplicate pools or resources.
**Size:** M, about 1.5-2 days (the idempotency fix and the past-row writer are the bulk).

## 5. Pull requests
1. PR A: court rename route and UI, "Apply to all branches" (items 1 and 2, admin only).
2. PR B: logo field, guest header, the two placeholder files, manifest/push check (item 3).
3. PR C: seed (item 4): script fixes, `csc.json`, bookings script.
Each branches from `main` (merge `main` in, no rebase), carries full local regression where code changed, and stops for Bala's go.

## 6. Day-by-day schedule against 23 Dec (today Sat 19 Dec)
| Day | Work | Gate |
|---|---|---|
| Sat 19 | This plan (PR); #158 awaiting Bala's go | Bala reviews plan |
| Sun 20 | F-353 Option A PR up (needs #158 merged); start PR A: rename route + regression | F-353 PR opened first, as ruled |
| Mon 21 | PR A: rename UI + "Apply to all branches" + Chromium proof, PR A open; start PR C: provisioning idempotency fix | PR A up |
| Tue 22 | PR B (logo, header, manifest/push) with proof, PR B up; PR C seed config + owner/entitlement/pricing/hold policy | **Checkpoint: if #158 is not merged by end of 22 Dec, report at once** |
| Wed 23 | PR C sample-bookings script, idempotency proof, full local rehearsal of the demo on `csc`, full regression, PR C up | Local build and test complete (Chief's date) |
| 24-25 Dec | VM work (Bala's task), no code from me; real Google sign-in first testable there | |
| 26 Dec | Demo | |
If time runs short, cut in this order: refund row and "Mark returned" (not started), "Apply to all branches" polish (the per-branch loop stays), second-logo URL option (the repo-file path stays), sample-bookings variety (confirmed + held stay).

## 7. Questions and ambiguities for Bala
1. Placeholder logos: I generate them as 512x512 PNGs (green "CSC" mark; second one a different colour and shape). Confirm PNG and that "different shape" can be, for example, a rounded square vs circle.
2. Peak window end: "6:00 am to 10:00 am" is read as slots starting 6, 7, 8 and 9 (10:00 slot is standard). Confirm.
3. Court names stay "Court 1..N"; should the pool be named "Courts" per branch? (Only visible in Court pool selectors when a branch has several pools.)
4. The owner's real Google sign-in is only provable on the VM; locally I prove the same user through the dev login. Is that acceptable for the 23 Dec "local done" date?
5. Sample bookings use fictional guests only; none of Bala's real contacts.
