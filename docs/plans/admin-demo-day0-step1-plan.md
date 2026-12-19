# Admin demo pivot: Day 0 evidence and Step 1 plan (plan only, no code)

Date: 19 Dec 2026. Scope: Day 0 and Step 1 only. Nothing here is committed. Day 0 ran on a local scratch Postgres with services built from `main` at `6f10ce2`. No server, no JBC data and no live host was touched.

## 0. Correction to my earlier walkthrough

I said there was "no payment concept anywhere". That was wrong. `BookingRule.prepaymentRequired` (Boolean, default true, per pool, `schema.prisma:349`) exists and is written and validated in slot-engine and shown in admin-web. Nothing reads it when booking or confirming. So R1 has to reconcile two sources of truth (see 2.1).

## 1. Day 0 evidence (raw results and the script are committed under `docs/plans/evidence/admin-demo-day0/`)

| # | Question | Result |
|---|----------|--------|
| a1 | Confirm via `simulate-capture` with no payment (F-350) | **Yes.** `NODE_ENV=development`. Guest JWT, own HELD booking, intent created: `simulate-capture` 200, intent `captured` (`pay_mock_...`), booking `CONFIRMED`. No gateway involved. Needs terms accepted first (`TERMS_NOT_ACCEPTED` otherwise). |
| a2 | Confirm route with no PaymentIntent (F-351) | **Yes.** Zero intent rows, internal key: 200, `CONFIRMED`. Guest JWT: 401. Exposure is internal callers only. |
| b | CLOSED override vs guest and admin booking | **Does not block anything already generated.** Window list for the day was 4 before and 4 after closing. Guest `POST /bookings` on the closed day: 201. Admin cash `POST /bookings/manual`: 201. CLOSED set *before* generation: 0 windows generated (works only that way). |
| c | BlockedWindow vs admin booking | **Blocks both.** Guest 409 `SLOT_BLOCKED`, admin cash 409 `SLOT_BLOCKED`. **New finding:** the check is inclusive at both ends (`lte/gte`, `index.ts:4333-4334`), so a window ending at 14:00 also blocks the adjacent 14:00-15:00 slot (409). The non-adjacent control booked (201). Not yet a register row; I propose F-352 (Low) if Chief agrees. |
| d | Member routes fully entitlement-gated? | **No.** `POST/GET /groups`, `/member-group-assignments*`, roster, collision-preview: gated `MEMBER_MANAGEMENT` (live probe 403 `MODULE_NOT_ENTITLED`). **Ungated:** `GET /member/today-assignment`, `POST /member/today-assignment/confirm`, `.../decline`, `GET /member/calendar` (member-JWT only, `requireMemberJwt`), and `GET /branches/:id/member-attendance` (admin or internal auth, no entitlement). Without the entitlement there is no way to create a group or assignment, so the ungated routes return empty, but a non-entitled tenant is still not "fully" gated. Static scan also lists `guest-month-summary`/`guest-ledger` (guest side, not member). |
| e | What provisioning leaves out for an owner login | `scripts/provision-tenant.mjs` on a copy of `jbc.json` (exit 0): tenant, branches, pools, rules, patterns created; **0 entitlements, 0 users, 0 role assignments, 0 bookings**; logo set from the config (`/logo-jbc.png`, a URL). Admin login (`POST /auth/admin/google/verify`) needs a `User` with the owner's email plus an OWNER `RoleAssignment`; admin-v2 nav also hides everything without entitlements (fail-closed). So the script must also: create the owner user, assign OWNER, grant GUEST_BOOKING (and whatever the nav needs), and optionally seed sample bookings. Also missing: any payment-mode or hold-policy setting (Step 1). |

Not covered: R5 pool-create and R6 per-slot override have no routes or UI (unchanged from the walkthrough), and are on the cut line.

## 2. Step 1 design

### 2.1 Fields (migration)

Add to `Tenant` (tenant-wide, one place; demo tenant is single-owner):

- `paymentMode String @default("OFFLINE")` or an enum `TenantPaymentMode { OFFLINE ONLINE }`. Chief ruling: online is visible as "coming soon", not selectable, and cannot confirm anything. So `ONLINE` must not be accepted by the API yet (400 `PAYMENT_MODE_NOT_AVAILABLE`); only `OFFLINE`. Default `OFFLINE` for new tenants. **Existing tenants:** default must preserve today's behaviour. JBC is not live, but the migration must not change what existing rows do, so I propose the column default `OFFLINE` and no backfill, with R2 enforced by the mode (2.2). Confirm with Chief.
- `holdPolicy String @default("MINUTES_30")`, values `MINUTES_30` or `UNTIL_SLOT_START` only (Chief ruling). Resolved to `heldUntil` at hold creation: now+30 min, or the first window's `startTime` (never later than slot start; if the slot starts sooner than 30 min, clamp to slot start).
- `prepaymentRequired` stays on `BookingRule` for now, **unread**. Proposal: tenant `paymentMode` is authoritative for R2; `prepaymentRequired` is left as is (no migration) and documented as not enforced, to be retired or folded in later. Alternative: derive R2 from `prepaymentRequired` per pool. I recommend the tenant field because Chief asked for a tenant-level payment mode and the per-pool flag is unread, and I do not want two live sources of truth. **Ambiguity for Chief/Bala.**
- Hold sites to change (all hard-code 5 min): `slot-engine/src/index.ts` ~4430, ~4849, ~5033 (and `heldUntil: now` at ~2171 is a release, leave). One shared helper `resolveHeldUntil(tenant, windows, now)`.
- Expired holds: admin screen relabels `RELEASED_NO_SHOW` rows that were HELD-expired as "Hold expired" (display only). **Do not change the enum.** The admin list needs to tell them apart from real no-shows: use `checkedInAt`/`memberAttendance*` null plus `heldUntil < updatedAt`... to be proven, since both end in `RELEASED_NO_SHOW`. Open question: if they cannot be distinguished from stored fields, the relabel needs a non-enum marker (for example a nullable `releaseReason` string). That is a column, not an enum change. Flag for decision.
- API: `PATCH /tenants/:id` (owner) accepts `paymentMode`, `holdPolicy`; tenant GET returns them; admin-v2 settings screen shows them with the "coming soon" online option disabled. Logo stays a URL field (already accepted by `PATCH /tenants/:id`).

Migration: one new Prisma migration, additive, nullable-free with defaults, no data rewrite. Rollback: down-migration drops the two columns (no code reads them after revert); the code revert restores 5-minute holds.

### 2.2 R2 enforcement on every confirm path

HELD to CONFIRMED happens in these places (verified by grep):

| Path | Location | Today | Change |
|------|----------|-------|--------|
| `POST /bookings/:id/confirm` | slot-engine `5109` (updates at `5141/5147`) | internal key only, no payment check (F-351) | Require a `captured` PaymentIntent for the booking **or** an explicit offline-confirmation marker passed by the caller (below). Otherwise 409 `PAYMENT_NOT_CAPTURED`. |
| Razorpay webhook | payment `375` | calls confirm after capture | unchanged behaviour: intent already `captured`, passes the check |
| verify-payment | payment `500` | calls confirm after capture | same |
| `POST /bookings/manual` | payment `1347` (cash / upi_qr / razorpay_link) | creates intent captured, then confirm | passes the check because the intent is created captured first. This is the **admin offline path**; keep it. Method is encoded in the `gatewayRef` prefix (`cash_`, `upi_`, `plink_mock_`); no recorder column. |
| reconcile job `payment_confirm_reconciliation` | slot-engine `~7111-7130` | only picks bookings that already have a captured intent; confirms inline, skipping the route | already payment-checked by its query; keep, add a comment and a test |
| member attendance confirm | slot-engine `5662` | member-assigned bookings, not paid per booking | out of R2 scope; unchanged (members pay by subscription). Flag. |
| `simulate-capture` | payment `1530` | see 2.3 | creates a captured intent then confirms, so it still passes the check; it is gated off by the flag |

In `OFFLINE` mode the payment is collected by staff (cash/UPI) and recorded through `/bookings/manual`, which creates a captured intent first, so the guard is satisfiable on every legitimate path. In `ONLINE` mode (not selectable yet) the same rule applies. So the guard is simply "no captured intent, no confirm", independent of mode, and the mode controls only what the guest UI offers. This avoids a mode-dependent bypass.

**Check real callers before adding the guard (done, list):**
- Production callers: payment `375`, `500`, `1347` only (all after a captured intent).
- Test and seed callers that confirm with **no intent** and will break: `services/slot-engine/src/regression/{low-occupancy-release,daily-booking-cap,f044-phase2-scheduler,member-collision-sweep,member-multi-batch-attendance,member-flow,multi-slot-booking}.regression.ts`, `apps/admin-web/tests/seed-admin-web-data.mjs:199`, `apps/guest-member-pwa/tests/{f023-full-system,member-self-confirm}.spec.ts`, `scripts/generate-flow-diagram.mjs` (reference only, to check), payment `regression/manual-booking.regression.ts`. Each must be classified: seed a captured intent through a shared test-harness helper, or call the confirm route with an explicit test override. I have not yet read each one; that is the first task of Step 1 and sizes the risk (this is the main cost).
- Frontend: guest PWA `BookingPay`/`bookingPayLogic` do not call the slot-engine confirm route directly (they use payment routes); `main.tsx:379` is member attendance, a different route.

Test override proposal: none in product code. Tests create a captured intent via a harness helper (`captureForBooking(db, bookingId)`), so no bypass flag exists to leak.

### 2.3 `simulate-capture` on an explicit flag

Replace `NODE_ENV === 'production'` with: route returns 404 unless `ENABLE_TEST_PAYMENT_ROUTES === 'true'` (default off), and still 404 if `NODE_ENV === 'production'` (both must permit). Callers of the route (real): the guest PWA "Simulate Payment" button (`import.meta.env.DEV` only), PWA e2e specs, payment regression suites, `docker-compose`/CI env. Each caller's environment needs the flag set: CI regression and integration env files, local `.env.example`/`.env.ci`, the e2e web-server env. The deployed demo VM (new, later, by Bala) sets it **off**, and the demo then takes payment only through `/bookings/manual` (offline). Rollback: unset the flag requirement (revert one conditional).

### 2.4 Tests

- Unit/regression: confirm without intent 409; confirm with captured intent 200; manual cash path still 201+CONFIRMED; reconcile job unchanged; simulate-capture 404 without the flag, 200 with it; hold policy 30 min and until-slot-start (including slot starting in <30 min clamp and near-midnight); tenant PATCH rejects `ONLINE` and unknown policies; existing tenants default `OFFLINE`/30 min.
- Update the regression suites listed in 2.2 to capture via the harness helper; run full `regression` locally on scratch DB, and keep CI green. Note F-337/F-349: avoid adding anything that depends on the time left in the UTC day.

### 2.5 Rollback

Code: revert the PR (guard, flag, hold helper). DB: down-migration drops the two Tenant columns. No enum change, no data backfill, so rollback is clean. Nothing deploys: no VM work until Bala creates the new VM (24-25 Dec block per Chief).

## 3. Sequence (Step 1 only, after sign-off)

1. Classify and fix test callers (harness helper) with no behaviour change. 2. Migration and tenant fields. 3. `resolveHeldUntil` and the three hold sites. 4. Confirm-route guard. 5. Flag for `simulate-capture` plus CI/env updates. 6. Admin settings fields and the "Hold expired" relabel. 7. Full local regression, then PR for review. Local first; no server touched.

## 4. Chief rulings (19 Dec 2026) and conditions

1. Tenant `paymentMode` is the single source of truth. `BookingRule.prepaymentRequired` stays unread; documentation note only (schema comment and register/plan note, no code).
2. `paymentMode` default OFFLINE, no backfill. The hold default moves existing tenants from 5 to 30 minutes, deliberately (JBC is not live). Tests that assume the 5-minute TTL are updated.
3. No inference of expired holds from stored fields. Add a nullable `Booking.releaseReason` (string), set only by the `held_booking_expiry` job (`HOLD_EXPIRED`), no backfill, no enum change, in the same migration. The admin screen shows "Hold expired" from it.
4. F-352 (Low): BlockedWindow inclusive boundary. Logged.
5. F-353 (Medium, provisional): CLOSED override does not block already-generated windows. Logged; **not fixed in Step 1**.
6. F-354 (Low): `/member/*` and `member-attendance` have no entitlement check. Logged; **not fixed in Step 1**.
7. F-349 reworded to name the F-065, F-022 and F-048 guards. F-048 is not in the cited file: it reaches the guard through `withinTodayUtc` (`_fixtures.ts`), so the row cites both locations.

Conditions: time-box the test-caller fixes to one working day, report back if over; new branch, merge `main` in (never rebase); local only, no server, no merge or promote; Sonar items parked until Step 1 is done. Before any CLOSED-override work, read how far ahead windows are generated and report it; that work gets its own plan.

Changes to section 2 that follow from the rulings: 2.1 drops the "alternative: derive from `prepaymentRequired`" option and the open question on relabelling (answered by `releaseReason`); the `held_booking_expiry` job (`slot-engine/src/index.ts` ~6844) sets `releaseReason = 'HOLD_EXPIRED'` when it moves HELD to `RELEASED_NO_SHOW`; the migration adds `Tenant.paymentMode`, `Tenant.holdPolicy` and `Booking.releaseReason` together; rollback drops all three columns.

## 5. Dated deviation: 5-minute floor on holds (19 Dec 2026, accepted by Chief 19 Dec 2026)

Section 2.1 said the hold would be "now + 30 minutes, or the first window's start time (never later than slot start; clamp to slot start if the slot starts sooner than 30 minutes)". The implementation (`services/slot-engine/src/holdPolicy.ts`) adds a **5-minute floor**: a hold never ends sooner than 5 minutes from now, so a guest booking a slot that starts in two minutes still has time to pay. This equals the old fixed TTL for that case, so nothing is worse off than before. Chief accepted the deviation on 19 Dec 2026.

Test coverage for a slot starting in under 5 minutes: `Step 1 (R2): computeHeldUntil clamps a near-start slot to a 5-minute floor...` (pure cases: slot in 2 minutes and an already-started slot, for both policies) and `Step 1 (R2): a slot starting in 2 minutes is held for the 5-minute floor through the real route` (guest `POST /bookings` on a window starting 2 minutes from now, for both policies), both in `services/slot-engine/src/regression/payment-guard-and-hold-policy.regression.ts`.

## 6. Related findings logged during Step 1

F-352 to F-354 (Day 0), F-355 (payment routes that set a status and then throw a bare `Error` answer 500; found while testing the F-350 gate; not audited, not fixed).
