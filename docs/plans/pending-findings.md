# Pending Findings — awaiting Chief confirmation

Added Batch 8, as the structural enforcement for the ID-assignment rule in root `CLAUDE.md`'s
"Source of truth" section. That rule ("new findings get described, not numbered, until Chief
confirms") has failed twice despite being written down — F-173 (Batch 5/6), then F-174–F-178
(Batch 7) — both times because an implementing thread assigned and committed an ID before Chief
actually saw the content. Restating the rule again wasn't the fix; this file plus
`scripts/check-register.mjs`'s pending-findings check is.

## How this works

1. Whichever thread surfaces a new finding appends it below, under "Awaiting confirmation" —
   **described, not numbered.** No ID column exists here for a reason: there is nothing to
   self-assign.
2. Chief reviews (relayed by Bala) and confirms by adding `Confirmed-ID: F-NNN` and
   `Confirmed: <date>` directly onto that entry. This is the only edit Chief-side makes to this
   file, and it's what turns "Chief reviewed it" from an in-conversation exchange into a durable,
   checkable artifact.
3. Only once `Confirmed-ID:` exists does the implementing thread write the register row for that
   ID, then move the entry below into "Promoted" (kept for audit, not deleted).
4. `pnpm register:check` enforces this mechanically for every register ID at or above **F-179**
   (the first ID this mechanism governs — the existing 174 findings predate it and are not
   retroactively checked): that ID must have a matching `Confirmed-ID:` line somewhere in this
   file's "Promoted" section, or the check fails. See `scripts/CLAUDE.md` for the check's own
   internals.

Entry template:

```
### <short slug>
Batch: <N>
Surfaced: <date>
Description: <full finding text — context, description, impact>
Confirmed-ID: <blank until Chief fills this in>
Confirmed: <blank until Chief fills this in>
```

## Awaiting confirmation

### upcoming-slots-widget-single-window-display
Batch: 20
Surfaced: 26 Aug 2026
Description: guest-member-pwa's dashboard "Upcoming Slots" widget (apps/guest-member-pwa/src/main.tsx)
has the same single-window display gap F-187 fixed in BookingPay/BookingConfirmation/BookingHistory —
a multi-window (F-183) booking's extra hours don't render, only the parent's base window shows.
Deliberately left out of F-187's scope (a summary dashboard tile, not a payment-decision screen).
Not fixed here.
Confirmed-ID: F-188
Confirmed: 26 Aug 2026
26 Aug 2026 filing correction: moved back here from "Promoted" — this finding is still genuinely
unimplemented (see Description above, "Not fixed here"), so it does not belong in an audit trail of
resolved work. No `findings_register.md` row exists for it. `Confirmed-ID`/`Confirmed` kept as-is;
only the section changed.

### closed-override-no-retroactive-window-suppression
Batch: 21
Surfaced: 27 Aug 2026
Description: A CLOSED availability override only takes effect at generation time — it does not
retroactively hide AvailabilityWindow rows already materialized for that date. Confirmed at
services/slot-engine/src/availabilityGeneration.ts:213-221: when a CLOSED override exists,
generation correctly reports createdCount: 0 (no new windows created), but still returns
windowIds: existingForDate.map(w => w.id) — every window that already existed before the override
was created, with no filtering applied against the override at all. Enforcement-gap bug, not a
"CLOSED overrides are broken" bug — CLOSED overrides work correctly against ungenerated dates; they
just don't reach back and suppress windows generated before the override existed. Found during
F-190's live journey-check (admin block/remove-slot verification), confirmed pre-existing and
unrelated to F-190. Not fixed here.
Confirmed-ID: F-191
Confirmed: 27 Aug 2026

### shipped-images-base-tags-not-digest-pinned
Batch: 23
Surfaced: 28 Aug 2026
Description: The two Dockerfiles that build every shipped image use moving base-image tags, not
digests: `deploy/gcp-vm/Dockerfile.node-service` builds and runs on `node:22-bookworm-slim`
(lines 1 and 28); `deploy/gcp-vm/Dockerfile.caddy-static` uses `node:22-bookworm-slim` for its
build stage and `caddy:2-alpine` for the final stage (lines 1 and 37). No `sha256:` pin appears
anywhere in `deploy/gcp-vm/`. Consequence, surfaced by F-193 sub-batch 3 making CI push a
`:<svc>-<full-sha>` "immutable" tag per commit: that tag is immutable once pushed, but it is not
a reproducibility guarantee — re-running CI on the *same* application commit is not guaranteed
to produce byte-identical images if an upstream base tag moved between runs (Debian point
release, a new `caddy:2-alpine`). F-193's Option-1 push design does not make this worse (within
a run, the bytes `verify-deployment.mjs` approves are the exact bytes pushed), so it was
deliberately not folded into F-193. The fix — pin the two `FROM` base images by digest, with a
refresh mechanism (Renovate/Dependabot or a documented periodic bump) — touches the shipped
Dockerfiles and equally the local manual-deploy path (`deploy_via_dockerhub_reference.md` steps
2-4 build from the same Dockerfiles), so it is its own finding, not a Batch 23 fold-in.
Confirmed-ID: F-194
Confirmed: 28 Aug 2026
Addendum, 28 Aug 2026 (Chief-directed): Folding in a second item, confirmed during F-193's own
closure review — the e2e suite in `integration` runs `continue-on-error: true` (pre-existing
baseline: 4 passed / 4 failed / 1 skipped, documented in `apps/guest-member-pwa/CLAUDE.md`), so
today's pipeline verifies deployment deterministically via `verify-deployment.mjs` but only
advises on e2e/behavioral correctness. F-194 now also covers clearing that fixture debt so the
e2e step can be flipped to blocking. Two related but separable reproducibility/coverage gaps,
same finding, fix in due course — not urgent, not folded into a live batch.

Addendum, 30 Aug 2026 (surfaced during admin-v2 Slice 1 close-out — new evidence about this
existing finding, staged as a candidate, not merged into the text above):

The e2e suite's current CI state is **0 passed / 8 failed / 1 skipped**, not the "4 / 4 / 1"
baseline recorded in `apps/guest-member-pwa/CLAUDE.md` and hardcoded into `ci.yml`'s summary line.
Verified identical across four `main` runs spanning 28–29 Aug at different times of day
(runs 33183500194, 33227663577, 33227758953, 33242182694) and on the admin-v2-slice-1 PR run
(33287588578) — so this is a stable regression on `main`, not the admin-v2 branch, and not pure
time-of-day flake.

Two distinct failure modes, which should not be folded together:
1. **Documented, time-of-day-dependent** — `tests/seed-test-data.ts`'s `alignTimeToBoundary`
   mixes local-hour `getHours`/`setHours` with a +2h offset; near a day boundary the generated
   booking window and the booking screen's default date disagree, failing `guest-booking` and
   window-dependent specs. This is the mechanism `CLAUDE.md:22` warns about.
2. **Apparently newer, time-stable** — the guest-pwa login screen never renders its phone input
   in the CI stack: all seven login-based specs (`f023`, `f041`, `f061`×2, `guest-booking`,
   `member-self-confirm`, `pwa-install-dismissal`) time out on
   `locator('input[placeholder="9999999999"]')` in `loginByOtp`/`loginAs` — i.e. the app is not
   reaching the phone-entry screen at all, structurally different from (1)'s date-misalignment.
   `f043` fails separately in `beforeAll` (`spawn … node ENOENT`).

Not investigated further here (out of scope for that batch — F-194 already owns it). Flagged for
whoever picks up F-194: mode (2) is the bigger lift and its onset should be bisected before the
"flip e2e to blocking" work the addendum-of-28-Aug describes.

### guest-occupancy-branch-endpoint-date-unvalidated
Batch: 24 (adminHub week-over-week trend — Overview dashboard)
Surfaced: 29 Aug 2026
Description: `GET /branches/:id/guest-occupancy` (`services/slot-engine/src/index.ts:1686`) reads
`const { date } = request.query` raw at `:1689` and forwards it straight into
`computePoolGuestOccupancy(poolIds, date)` (`:1704`) with no validation. `dayBounds(date?)`
(`:280-288`) does `new Date(date)` with no `Number.isNaN(day.getTime())` guard, unlike the
sibling member-attendance compute path (`:676-692`) and the guarded helper at `:326-330`. An
unparseable `?date=` therefore produces an Invalid-Date / downstream Prisma error rather than a
clean `400 INVALID_DATE`. `dayBounds`'s own source comment (`:281`, `:290-297`) notes it is
deliberately kept UTC-only and separate from `branchDayBounds` because it is shared with
availability generation (Stage-2 / F-066 scope) — i.e. the UTC semantics are intentional; the
missing NaN/format guard on the endpoint input is the gap, not the UTC behaviour. Surfaced during
the adminHub week-over-week trend investigation (which adds a second frontend call to this same
endpoint at `date − 7d`). That feature does NOT depend on a fix — its `shiftIsoDate` helper always
emits a valid `YYYY-MM-DD` — so this was deliberately not folded into that batch (rule 9). Severity
read: low — no live exploit path, existing authenticated branch-scoped endpoint, missing input
hygiene only. Described here for Chief to assign an ID and prioritise separately; do not self-number.
Confirmed-ID: F-201
Confirmed: 29 Aug 2026

### guest-occupancy-parallel-generation-transaction-exhaustion
Batch: F-195 Phase 1 (admin-web toolchain upgrade — dependency-only)
Surfaced: 29 Aug 2026
Description: `computePoolGuestOccupancy` (`services/slot-engine/src/index.ts:616`) fans every pool's
on-demand window generation out in parallel with no concurrency bound —
`await Promise.all(pools.map((pool) => ensureAvailabilityWindowsForDate(pool.id, date)))` (`:625`).
Each `ensureAvailabilityWindowsForDate` (`services/slot-engine/src/availabilityGeneration.ts:153`)
opens its own interactive `prisma.$transaction` holding a connection + a `FOR UPDATE` row lock
(`availabilityGeneration.ts:184`). So one `GET /branches/:id/guest-occupancy?date=<uncached date>`
request opens N concurrent interactive transactions where N = pool count. On a branch with many
pools this exceeds Prisma's connection/transaction-slot pool and the surplus transactions fail with
`P2028: "Transaction API error: Unable to start a transaction in the given time."` → HTTP 500.
Live-fire evidence (29 Aug 2026, dev stack, real `badminton_db`):
  - courtowner1 branch `22222222-2222-2222-2222-222222222222`, **88 resource pools** (test-data
    pollution from prior F-183/F-184/F-186 regression runs), date needing generation:
    - single request → `200 OK`
    - **two concurrent requests → both `500` with `P2028`** (request/response pair captured)
  - JBC branch `6c9c1e5e-...`, **1 pool**, same date, two concurrent requests → both `200 OK`
Exposure path: the adminHub week-over-week trend feature (F-201's batch) adds a *second* concurrent
`guest-occupancy` call (`date` and `date − 7d`) from `Overview()`, and React `<StrictMode>` in dev
double-invokes each `useQuery`, so a single dev page load can fire up to 4 concurrent requests →
4 × N transactions. Production is not StrictMode-doubled, and a real tenant has 1–2 pools, so this
is **dev-visible / large-pool-count-visible, not a general production 500** — but the unbounded
`Promise.all` is a real latent scalability bug in the endpoint regardless of the adminHub feature.
Pre-existing; not introduced by F-195 Phase 1 (proven: 1-pool concurrent = 200, and Phase 1 changes
no backend code). Not fixed here — scope discipline (rule 9). Likely fix direction: bound the
fan-out (`p-limit` / sequential-with-small-concurrency) in `computePoolGuestOccupancy`, and/or skip
generation for pools that already have windows for the date. Revisit if courtowner1 becomes a real
second demo tenant with a realistic pool count (that removes the "just test pollution" mitigation).
Confirmed-ID: F-202
Confirmed: 29 Aug 2026

### otp-verify-existing-user-isphoneverified-not-refreshed
Batch: F-228 Step 4, 11 Sep 2026
Surfaced: 11 Sep 2026, during F-228 Step 4's investigation of whether the booking-flow phone gate
had a remaining gap.
Description: `POST /auth/otp/verify` (`services/identity-auth/src/index.ts`) never updates
`isPhoneVerified` on its existing-user branch. The route runs a real OTP check
(`verifyOtpCode`) unconditionally before the `findUnique`/`if (!user)` split, so a caller has
always just proven live possession of the phone by the time execution reaches either branch —
but only the `!user` (brand-new signup) branch writes `isPhoneVerified: true` at creation. If an
existing row already has `isPhoneVerified: false` (the walk-in-created shape, [[F-229]] Step 2 —
an admin types in a phone they have not verified), and that same guest later completes a real OTP
login through the actual app for that phone, the match falls straight through to session
creation with zero `prisma.user.update` in between — the DB flag stays permanently `false` even
though the account has since been proven live. Confirmed by reading the code path directly: no
update call exists on that branch at all, not a race or an edge case.
Does not affect F-228's own booking-flow phone gate — `ProtectedRoute` gates on the JWT's `phone`
claim (always live-OTP-proven at token-issuance time via `verifyOtpCode`), not on the DB's
`isPhoneVerified` column, so the gate behaves correctly regardless of this staleness. This is a
DB-consistency bug, not a security or booking-access gap. Pre-existing (predates all six F-228
steps); not introduced or worsened by any of them. Not fixed here — scope discipline (rule 9).
Likely fix direction: have the existing-user branch of `/auth/otp/verify` also
`prisma.user.update({ where: { id: user.id }, data: { isPhoneVerified: true } })` when the
stored value is `false`, mirroring what the brand-new-signup branch already does at creation.
Confirmed-ID: F-231
Confirmed: 11 Sep 2026

### shared-service-worker-registration-failure-both-apps
Batch: F-228 Steps 3 and 6, 11 Sep 2026 (misattributed once, corrected same day)
Surfaced: 11 Sep 2026, during F-228 Step 3's live-fire verification, and corrected during Step 6's
sign-off review after the Technical Lead thread asked for the origin to be checked independently.
Description: both `admin-v2` (`http://localhost:5175`) and `guest-member-pwa`
(`http://localhost:8080`) fail to register their own service worker in the local dev stack —
confirmed independently for each origin, same error shape both times:
`TypeError: Failed to register a ServiceWorker for scope ('<origin>/') with script
('<origin>/sw.js'): An unknown error occurred when fetching the script.` Neither app's real
`public/sw.js` or its registration code (near-identical in each app's `main.tsx`) was touched by
any of the six F-228 steps. First reported (Step 3 live-fire) as "already seen for
guest-member-pwa specifically, since Step 1" — that specific attribution was wrong, sourced from
a stale memory rather than a check of that session; independently re-verified per-origin during
Step 6's review (`navigator.serviceWorker.register('/sw.js')` called directly in each app's own
tab), which is what surfaced that it is **not** app-specific — both fail, independently, the same
way. Root cause unconfirmed — likely something in how Vite's dev server serves a static file
outside its module graph under this docker/Caddy stack, not yet diagnosed. Whether it also
reproduces in the actual deployed/production build (the one that matters for real PWA
installability, [[F-197]]) has not been checked. Not fixed here — out of scope for any of the six
F-228 steps and root cause not yet established.
Confirmed-ID: F-232
Confirmed: 11 Sep 2026

### pooled-walkin-tapped-court-ignored
Batch: F-269 (PR #100), 25 Sep 2026
Surfaced: 25 Sep 2026, during F-269's investigation; described (not numbered) in PR #100 and the
F-269 batch-log entry, Chief-assigned the same day.
Description: for a POOLED pool, admin-v2's walk-in flow sends the tapped court's `resourceId`, but
`POST /bookings/negotiated` (`services/slot-engine/src/index.ts`) ignores it and always re-picks the
first free court via `assignPooledCourt`. An admin who taps Court 3 can see the booking land on
Court 1 or 2. Masked until F-269: the Guest Slot Inventory grid used to draw every POOLED booking
across all courts, so the mismatch was never visible. Real UX bug, admin-facing.
Confirmed-ID: F-304
Confirmed: 25 Sep 2026

### guest-inventory-grid-ignores-guestbookable
Batch: F-269 (PR #100), 25 Sep 2026
Surfaced: 25 Sep 2026, during F-269's investigation; described (not numbered) in PR #100 and the
F-269 batch-log entry, Chief-assigned the same day.
Description: the Guest Slot Inventory grid (`GET /branches/:id/guest-inventory-grid`) ignores a
court's `guestBookable` flag (F-225). A court not open to walk-in guests still renders
`guest-vacant`, although a walk-in booking can never be assigned to it. Low severity,
cosmetic-adjacent.
Confirmed-ID: F-305
Confirmed: 25 Sep 2026

### f133d-enddate-window-assertion-timing-sensitive
Batch: F-269 (PR #100), 25 Sep 2026
Surfaced: 25 Sep 2026, in F-269's full local regression run -- one run failed only F-133D's
`Remove -- PATCH .../:id to SUSPENDED sets endDate to the real suspension moment` section
(`services/slot-engine/src/regression/group-relocate-remove.regression.ts`): `Expected endDate
within [2026-09-25T01:13:53.103Z, 2026-09-25T01:13:53.124Z], got 2026-09-25T01:13:53.128Z` --
4 ms past the upper bound. The full re-run passed 5/5. Chief-assigned the same day.
Description: the section's `[before, after]` bracket for `endDate` is timing-sensitive -- the stored
suspension moment can land a few milliseconds outside the window the test measures. Test-infra
flake, not a product bug; needs a wider tolerance or a deterministic clock. Not urgent.
Confirmed-ID: F-306
Confirmed: 25 Sep 2026

## Promoted (audit trail)

### booking-rule-route-missing-owner-and-entitlement-gate
Batch: F-220 §3.3 (Cancellation & Refund Policy)
Surfaced: 4 Sep 2026
Description: `PUT /resource-pools/:id/booking-rule` (`services/slot-engine/src/index.ts:2298`) —
the write route §3.3's Cancellation & Refund Policy section depends on — has neither an owner-only
check nor a `GUEST_BOOKING` module-entitlement check. Confirmed by reading the route directly: it
composes only `getInternalOrAdminAuth` + `requirePoolScope`, and `requirePoolScope` explicitly
permits `branch_manager` (not owner-only, per its own in-file comment). Its sibling create route,
`POST /booking-rules`, does call `requireModuleEntitlement(auth, GUEST_BOOKING, ..., {write:true})`
— the PUT route omits it. Every other admin write route this same Setup Rules screen already calls
(`guest-pricing` [[F-224]], `guest-court-eligibility` [[F-225]], `availability-overrides` after
[[F-223]]) is owner-gated; this one is not, as of today. Same class of gap as [[F-221]] (missing
entitlement check) and [[F-223]] (missing owner check), combined on one route. Real risk: a
branch_manager (not just an owner) can currently change a pool's cancellation/refund policy — a
real revenue-affecting setting — and a tenant with a lapsed `GUEST_BOOKING` entitlement can still
write to it. Not confirmed against live production auth data whether JBC currently has any
branch_manager-role admin who could exercise this; flagged as real regardless. §3.3's frontend
ships owner-gated in the UI per this screen's established convention, so the UI never promises a
non-owner an action the backend should also reject — this finding tracks closing the gap
server-side, same "log now, resolve after the section ships and verifies" precedent as F-221/F-223.
Confirmed-ID: F-227
Confirmed: 10 Sep 2026

### f220-guest-management-branch-settings-v2-rebuild
Batch: F-220 whole-pass close-out
Surfaced: 2 Sep 2026 (Chief → Technical Lead "Admin-v2 Slice 2 / Guest & Member Management"
handover, §1a addendum "F-220 assigned, sequencing revised" — Bala's direct request, 2 Sep 2026,
to port Guest Booking Management court/slot configuration into admin-v2, entitlement-gated per
[[F-206]] and Bala's 2 Sep call). No pending-findings entry was opened at assignment time; this
one is written at whole-pass close-out so the register's F-220 summary row has the `Confirmed-ID`
the `check-register.mjs` gate requires (F-220 ≥ F-179), matching how [[F-206]] — also assigned in
that same handover — carries a Promoted entry.
Description: Guest Management + Branch Settings rebuild for admin-v2. The signed-off v1 plan built
`admin-web`'s `ResourcesPage`/`SchedulingPage` functionality onto the wrong screen (`/court-groups`);
Bala's manual test caught the mismatch, traced to the real mobile mockup (`AdminDashboard.jsx`)
having a "Guest Management" screen with a "Settings & Setup Rules" pane, plus a missing branch
operating-hours screen ([[F-210]]). v2 rebuilt it UI-first against the real mockup, one section at
a time, each independently verified. Delivered: new Branch Settings screen (`/branch-settings`,
[[F-210]]) — §1a display/edit-toggle cards over the real `PATCH /tenant/branches/:id`, §1b Special
Hours CRUD against `AvailabilityOverride` fanned across a branch's pools ([[F-221]]/[[F-222]]
surfaced). New Guest Management screen (`/guests`, replacing the `/court-groups` port which reverts
to a plain stub): Reservations tab (honest `EmptyState`, [[F-204]]) + Setup Rules tab with
Authorized Guest Courts ([[F-225]]), Custom Pricing Rates ([[F-224]]), and Cancellation & Refund
Policy (built with no dedicated finding — `BookingRule.cancellationPolicyJson` already existed and
was live; surfaced [[F-227]]). The originally-planned fourth section, Dynamic Guest Scheduler, is
explicitly descoped from this MVP pass — Bala's reasoned call, reviewed and agreed by Chief 10 Sep
2026 (`admin-web`'s live `/resources`/`/scheduling` cover the fallback capability; [[F-224]]/[[F-225]]
answer the real product questions). Spec preserved for post-MVP in
`claude/technical-lead-plan-f220-3.4-dynamic-guest-scheduler.md`. Full evidence in [[F-224]]/[[F-225]]'s
own rows and in `docs/plans/batch-log.md` Batches 30–33.
Confirmed-ID: F-220
Confirmed: 2 Sep 2026

### admin-v2-branch-operating-hours-no-save-path
Batch: F-211/F-237/F-238 close-out, 13 Sep 2026
Surfaced: 31 Aug 2026 (`chief-handover-slice2-guest-member-findings.md` §5, Chief-assigned
standalone). Delivered 10 Sep 2026 inside [[F-220]] §1a's Branch Settings rebuild, no dedicated
implementation pass of its own. **Backfill, not a correction** — this entry, and the register row
it backs, never existed until now despite the finding having shipped three days earlier under
F-220. Same honest framing as F-205's own backfill; the closer precedent is [[F-224]]/[[F-225]] —
both Chief-assigned findings that shipped inside F-220's larger pass and still got their own
dedicated rows rather than being folded silently into F-220's text.
Description: `Branch.workingDays`/`workingHoursStart`/`workingHoursEnd` had no admin save path
anywhere — the data model existed, this was a UI gap only.
Confirmed-ID: F-210
Confirmed: 31 Aug 2026

### tenant-module-entitlement-system
Batch: F-206 close-out
Surfaced: 31 Aug 2026 (discovery-admin-v2-slice2-guest-booking-mgmt.md §8; consolidated into
the Slice-2 Chief→Technical Lead handover as "F-206 — Module entitlement system", sized "Large",
sequenced ahead of F-207 because F-220 must land already entitlement-gated per Chief's Q7)
Description: `Tenant.plan` was a decorative string with zero enforcement; no feature-flag/module
concept existed. Delivered: `TenantModule` enum + `ModuleEntitlement` model (one row per
(tenant, module), `@@unique`, no row = not entitled / fail-closed). State computed from
(now, startDate, endDate, disabledAt) via `resolveEntitlementState` in `@badminton/shared-types`
(shared by both services, no new dependency edge), never stored — active / read-only wind-down /
hidden. slot-engine: `requireModuleEntitlement` composed into the existing getInternalOrAdminAuth
chain on 18 admin-config endpoints (internal-key bypass); `GET /branches/:id/resource-pools` made
caller-aware (guest tokens pass, admin tokens gated) since it serves both audiences — Bala's call,
applying the handover's Decision 2 correctly rather than leaving a "never UI-only" gap.
tenant-management: grant/renew (internal-key), read (any admin), Owner-only early wind-down.
admin-v2: `AdminTenantContext` entitlements fetch + `nav.ts` module tags + sidebar/bottom-nav/
overflow filtering (null fetch = hide nothing). Guest-facing booking endpoints deliberately not
gated (larger scope, own future finding). JBC's two entitlement rows seeded by a migration that
ships atomically with the gate. One plan-accuracy correction folded in: pre-F-206 regression
sections that hit gated routes with admin JWTs needed the regression tenant seeded with an ACTIVE
entitlement + `tenantId` on the fixture tokens. Verified: whole-repo typecheck + build clean;
full 5-service regression green (slot-engine 68/68, tenant-management 9/9, +12 new sections);
live-fire on the dev stack against real JBC data (entitled 200, no-row/lapsed 403, wind-down
read-200/write-403, caller-aware endpoint); browser pass on admin-v2 (7 destinations entitled,
"Manage Members" hidden when MEMBER_MANAGEMENT lapses, restored on re-grant).
Confirmed-ID: F-206
Confirmed: 31 Aug 2026

### slot-exhaustion-ux-date-level
Batch: F-212 close-out
Surfaced: 31 Aug 2026 (discovery-admin-v2-slice2-guest-booking-mgmt.md; consolidated into the
Slice-2 Chief→Technical Lead handover, "F-212 — Slot-exhaustion UX, date level")
Description: F-187 auto-advances an empty period tab to the first non-empty one within a day, but
a fully-exhausted date only showed a generic "No slots available on this date" message — no
pointer to which date actually has availability. Fixed: new unauthenticated
`GET /resource-pools/:id/next-available-date?from=<YYYY-MM-DD>` — forward-only server-side search,
returns `{ date: <first date with a bookable window> }` or `{ date: null }`. The per-window
bookability rules were factored out of `GET /availability`'s loop into a shared `windowBookable`
helper (no behaviour change to that route); `poolHasAvailabilityOnDate` short-circuits on the
first free window. Search ceiling is `min(from + 14, today + guestOpenWindowDays)`, not the
handover's flat 14 — a date past `today + guestOpenWindowDays` is one `GET /availability` itself
rejects (BROWSE_AHEAD_LIMIT_EXCEEDED), so returning it would mislead; 14 stays only as an outer
cap. Frontend (`CourtBooking.tsx`): a fetch-completed effect calls the endpoint on an empty
date, auto-navigates, and shows an announced inline notice (not F-187's silent jump — Bala's
call, 2 Sep 2026). Guards mirror F-187: one search per distinct date, no re-search off the
endpoint's own navigation, any manual pick re-arms. `{ date: null }` / failed call → the generic
message stays. Verified: whole-repo typecheck + build clean; full 5-service regression green,
slot-engine 60/60 (55 + 5 new `next-available-date.regression.ts` sections); live-fire against
the local dev stack (real JBC Coimbatore branch, `badminton_db`) — exact free date returned with
a DB read-back, `{ date: null }` when exhausted and when `from` is past the horizon, 400 on a bad
date; browser pass on all paths including the fallback (no search loop). One implementation
deviation from the plan, reported not hidden: the plan's §2 asked for a per-query call-count
assertion proving `poolHasAvailabilityOnDate` short-circuits, which the HTTP black-box regression
harness cannot express without a unit-test framework slot-engine does not have — covered instead
by a correctness section (earliest window full → later free window on the same date still makes
the date count) plus the 1-line `return true` being visible in the diff.
Confirmed-ID: F-212
Confirmed: 31 Aug 2026

### court-slot-index-guest-ui-display
Batch: 20 (surfaced), F-189 close-out (implemented)
Surfaced: 26 Aug 2026
Description: F-186 shipped courtSlotIndex as a backend field only, and F-205 later added a real
assigned Resource — but no guest-facing UI anywhere displayed the court to the guest.
`GET /bookings/:id` and `GET /bookings/my` returned the scalars but never the related `Resource`
row. Fixed: `resource: true` added to the `include` on both endpoints (additive, no schema change,
no new route); `BookingConfirmation.tsx` shows a "Court" row between Venue and Players,
`BookingHistory.tsx` a hash-icon row per card. One fallback expression on both: real `resource.name`
(F-205), else the cosmetic `Court N` from `courtSlotIndex` (F-186), else no row (a legacy
pre-F-205 booking with both null). `BookingPay.tsx` deliberately unchanged; `main.tsx` "Upcoming
Slots" widget out of scope (F-188). Verified: whole-repo typecheck + build clean; slot-engine
regression 55/55 unchanged; live-fire against the local dev stack (real JBC Coimbatore pool in
`badminton_db`) — real negotiated POOLED booking assigned "Court 1", DB read-back + raw API
responses on both endpoints carried `resource.name`, legacy `resourceId: null` booking fell back
correctly; browser pass on both screens.
Confirmed-ID: F-189
Confirmed: 26 Aug 2026

### slot-engine-pooled-booking-real-court-assignment
Batch: F-205 close-out
Surfaced: 30 Aug 2026 (discovery-admin-v2-slice2-guest-booking-mgmt.md §3)
Description: POOLED booking creation hardcoded `resourceId: null` in both booking-creation flows
(`POST /bookings` and `POST /bookings/negotiated`), so per-court identity was never tracked at the
booking level despite the pools having real Resource rows. 21 live JBC POOLED bookings carried
resourceId=null. Fixed: `assignPooledCourt` picks the first free real Resource (stable createdAt
order) across the booking's window(s); courtSlotIndex is derived from its position so F-186's
cosmetic number and the real court always agree; graceful fallback to resourceId:null + F-186's
occupancy scan when a pool's Resource count != capacity. Two plan corrections folded in during
implementation (two code paths not one; two live JBC pools not one) — scope-precision, not new
findings. courtSlotIndex/Resource consistency was a design decision (force agree), settled with
Bala. Verified: CI regression 55/55 (its own run on the merge commit), +5 new sections with real
DB read-backs on both JBC pool shapes and both flows, whole-repo typecheck + build clean.
Confirmed-ID: F-205
Confirmed: 30 Aug 2026

### admin-v2-enrollpasskeyprompt-render-phase-setstate-crash
Batch: Phase 0 close-out
Surfaced: 31 Aug 2026
Description: `EnrollPasskeyPrompt` called `onResolved()` — a setter on the parent `App` component
— synchronously during render when `!passkeysSupported()`, the "update a different component
during render" anti-pattern that desyncs React's reconciler from the real DOM and throws
`NotFoundError: Failed to execute 'removeChild' on 'Node'` on the next unmount. Pre-existing
Slice-1 defect, not new code from sub-slice 0.1 — surfaced because 0.1's live-fire was the first
real device pass since the defect landed. 100% reproducible on every mobile device tested:
`passkeysSupported()` returns false without a secure context, and Android testing runs over
`http://192.168.x.x:5175` (LAN IP, not HTTPS/localhost), so `window.PublicKeyCredential` is
undefined and the bad branch fires on every sign-in. Intermittent on desktop (localhost is a secure
context, so the branch doesn't normally fire; StrictMode's double-mount plus 0.1's new
`AdminTenantProvider` render widened the timing window enough to trip it occasionally). Not seen
during Slice 1 itself because a `localStorage` dismissal flag skipped this screen once dismissed;
clearing site data while chasing a separate bug (the SW stale-cache defect, described separately)
removed that flag and exposed the transition fresh. Fixed:
`EnrollPasskeyPrompt.tsx` resolves from a `useEffect`, guarded by a `canEnrol` boolean, never during
render; `App.tsx`'s `onResolved` is now a `useCallback`-stable reference. Verified: forced
`window.PublicKeyCredential` undefined in sandbox — clean flow, no crash; 2 real Android devices +
desktop Chrome/Edge clean; Playwright e2e criteria 3-5 (this exact transition) pass.
Confirmed-ID: F-215
Confirmed: 2 Sep 2026

### admin-v2-service-worker-stale-vite-dev-module
Batch: Phase 0 close-out
Surfaced: 31 Aug 2026
Description: `public/sw.js`'s `isShellRequest()` matched any `.js`/`.css` path too broadly,
including Vite's pre-bundled dependency bundles at `/node_modules/.vite/deps/*.js`, routing them
through `cacheFirst`, which does `cache.match(request, { ignoreSearch: true })`. Vite's deps carry a
`?v=<hash>` query string that rotates on re-optimization; `ignoreSearch: true` matches a `?v=NEW`
request against a cached `?v=OLD` response. Sub-slice 0.1 added a new export (`hexToOklch`) to
`@badminton/ui-shared` — any device with a pre-0.1 cached dependency bundle kept being served the
old one, so `applyAccentRamp.ts`'s import failed with `Uncaught SyntaxError: ... does not provide an
export named 'hexToOklch'` and the whole module graph died, producing a blank page. Confirmed via
direct `curl` against the stale dep URL, which returns Vite's own `504 Outdated Optimize Dep` signal
— the service worker's `cacheFirst` served the cached `200` instead, so the app never saw the signal
to reload. Pre-existing Slice-1/F-197-adjacent defect (the minimal install-ready service worker),
dev-only in practice — production builds emit nothing under the affected paths, confirmed not
assumed. Fixed: `isShellRequest()` now excludes `/node_modules/`, `/@`, `/src/` from `cacheFirst`;
`activate()` also purges any already-cached dev-module entries so affected devices self-heal on next
load. Verified: e2e service-worker cache-naming + stale-cache cleanup suite passes; confirmed on a
real device after one cache clear, automatic thereafter.
Confirmed-ID: F-216
Confirmed: 2 Sep 2026

### admin-v2-tailwind-preflight-img-height-override-audit
Batch: Phase 0 close-out
Surfaced: 31 Aug 2026
Description: Tailwind v4's preflight ships `img, video { max-width: 100%; height: auto }` in
`@layer base`. An HTML `height` *attribute* has CSS specificity 0, so `height: auto` from preflight
silently wins over it; `width` is unaffected by preflight, so a square asset with both attributes
survives by coincidence, not design. Sub-slice 0.1's `LandingPage.tsx` tenant-logo `<img>` used
`height={24}` only; once 0.1 made `tenant.logo` resolve to a real, existing asset for the first time
(previously 404ing), the logo rendered at its full 512px intrinsic height instead of 24px. Fixed at
the two sites 0.1 touched (`LandingPage.tsx`, `TokenKitchenSink.tsx`) — sizing moved into inline
`style={{ height: 24, width: 'auto' }}`. **Left deliberately unfixed and flagged as its own item,
per rule 9**: `LoginScreen.tsx`'s `/icon-192.png` (`width={48} height={48}`) is the one other
instance of this pattern in admin-v2, currently safe only by coincidence (square asset + surviving
`width` attribute). Chief independently confirmed (2 Sep 2026) that `AppShell.tsx`'s own header
logo, built later in sub-slice 0.3, already sizes via `style` and does not carry this trap — so the
open scope is narrower than "every future logo site," specifically `LoginScreen.tsx` plus a
systemic grep-based audit across admin-v2 and guest-member-pwa (same Tailwind v4 preflight) before
more logo/icon instances land elsewhere.
Confirmed-ID: F-217
Confirmed: 2 Sep 2026

### admin-v2-google-identity-services-detached-dom-mount
Batch: Phase 0 close-out
Surfaced: 31 Aug 2026
Description: `LoginScreen` originally passed a React-managed `<div ref>` directly to
`google.accounts.id.renderButton()`, which injects/mutates DOM inside it directly — a known
fragility class when React later reconciles or unmounts that subtree (third-party DOM injection
colliding with React's own commit cycle). A `?nogis` isolation switch used while diagnosing F-215
(the render-phase crash) proved GIS was *not* the actual cause of that blank screen — the
fragility is real and well-documented as a class of bug, but nothing live actually broke because of
it during this project. Not a proven defect — a proactive hardening made while the area was already
open, made explicit rather than presented as a fix for a confirmed symptom. Fixed:
`LoginScreen.tsx`'s effect now creates a detached `<div>` (`document.createElement`), appends it to
the React-managed host, hands that detached node to `renderGoogleButton`, and removes it on cleanup
with try/catch. React only ever sees a host with zero children; GIS's own DOM churn is fully
isolated from React's reconciliation. Chief's ruling (2 Sep 2026): keep, not revert — F-215 is
itself the argument for keeping this, since it's the same underlying risk category (a render-phase/
DOM-reconciliation desync) that produced a 100%-reproducible real crash elsewhere; foreclosing the
same risk class here costs nothing. Verified: e2e login-screen and transition criteria pass; real
desktop + Android sign-in via both Google and the dev-token path clean.
Confirmed-ID: F-218
Confirmed: 2 Sep 2026

### admin-v2-identity-pipeline-discards-google-name-photo
Batch: Phase 0 close-out
Surfaced: 2 Sep 2026
Description: Admin-v2's identity pipeline captures no real display name or profile photo anywhere,
for either the Google-login or dev-login path — `AdminUser`
(`apps/admin-v2/src/lib/claims.ts`) is `{ userId, email, phone, tenantId, userType, roles }`, no
`name`, no `picture`. Traced to source: `verifyGoogleIdToken`
(`services/identity-auth/src/adminGoogleAuth.ts:53-84`) extracts only `email` and `sub` from the
verified Google ID token — Google's real `name`/`picture` claims are present in that same token
(this is the plain `accounts.id` ID-token button flow, no scope restriction, so Google's default
profile claims should already be arriving in every token — a code-level read, not yet live-fire
confirmed) and are simply never read, never stored on the `User` row, never forwarded into the JWT.
Surfaced while building a topbar account-menu addendum for sub-slice 0.3 — not an admin-v2 UI issue,
a systemic identity-auth gap that would affect any future consumer of `AdminUser`, not just one
topbar. Full remediation plan already written, not just described:
`claude/technical-lead-plan-admin-v2-identity-name-photo.md` — persists `displayName`/`photoUrl` on
the `User` row (chosen over a JWT-only forward, which would visibly flicker: appear after a fresh
Google login, then silently revert to initials on the next token refresh or passkey login, since
neither re-touches Google). Real migration, cross-service, own sign-off track — deliberately not
folded into the topbar addendum itself, per rule 9.
Confirmed-ID: F-219
Confirmed: 2 Sep 2026
Resolved: 12 Sep 2026 (commit `dd7e278` on branch `f219-admin-google-name-photo`; not yet merged
to `main`, merge timing is a separate decision). Not a same-session find-and-fix — implementation
was held after the 2 Sep 2026 confirmation and picked up fresh in this session against a handover
that re-verified every claim against `main`@`7e3aa71` before coding began.

### admin-v2-build-initiative
Batch: 25 (Slice 1; track opened Batch 24)
Surfaced: 29 Aug 2026
Description: Umbrella track for the admin console rebuild. Originally the "adminHub build track"
in `batch-log.md` Batch 24 — a retrofit of the existing `apps/admin-web`. Superseded mid-course
by the decision to build a wholly separate PWA, `apps/admin-v2`, on its own domain
`admin.elitecourts.duckdns.org`. The original 9-sub-area `admin-web` investigation (guest
bookings, inventory, ledger, analytics, member management, …) stays valid as reference material,
feeding the new app one slice at a time — it is not being implemented on `admin-web`. Stays
Open / in-progress: Slice 1 (login foundation — Google OAuth F-203, WebAuthn step-up F-196,
installable PWA + service worker F-197, landing page) delivered in Batch 25; further slices ahead.
Honest note (30 Aug 2026): F-195 has been used as a work-track ID in `batch-log.md` since Batch 24
and in the Slice 1 plan/handover documents and commit messages since 29 Aug 2026, but no
`Confirmed-ID` line or register row existed for it until this entry. Chief confirmed the number
as-is (no renaming) on 30 Aug 2026 during Slice 1 close-out. Recorded as a dated append, not a
silent backfill.
Confirmed-ID: F-195
Confirmed: 30 Aug 2026

### admin-v2-real-google-oauth
Batch: 25
Surfaced: 29 Aug 2026
Description: New capability — real Google OAuth for admin sign-in, replacing (not extending) the
dev-mock as the only admin login method (no phone/OTP for admin, confirmed decision). New
`POST /auth/admin/google/verify` in `identity-auth`, separate from the members/staff mock.
Client-side ID-token flow: Google Identity Services issues the token to the browser,
`identity-auth` verifies the signature against Google's JWKS via `jose` and checks `iss`/`aud`/
`exp`; only the Client ID is needed, no server-side code exchange. `src/adminGoogleAuth.ts` (pure,
unit-tested): `resolveAdminUser()` matches `User` by `googleId` OR `email` with no `tenantId`
filter, then `roleAssignment.count` scoped explicitly to `(userId, that user's own tenantId)` with
`role in (OWNER, BRANCH_MANAGER)` — zero-match / role-excluded / multiple-tenant each a distinct
rejection code, never a silent tenant pick. `NODE_ENV !== 'production'` dev fallback
(`dev-admin-token-<email>`) so CI/e2e never touches live Google. First `vitest` in the repo
(package-local to `identity-auth`). Frontend: `apps/admin-v2` login screen (Google button only,
no phone/OTP) + landing page showing the signed-in email and role.
Honest note (30 Aug 2026): implementation (commit `8979467`, 29 Aug 2026), its commit message,
and the `.env.example` / `docker-compose.yml` comments all cite F-203 — written before any
`Confirmed-ID` line existed for the number (the register's confirmed IDs ran F-194 → F-201 at the
time). Chief confirmed F-203 as-is on 30 Aug 2026 during Slice 1 close-out. Recorded as a dated
append, not a silent backfill.
Confirmed-ID: F-203
Confirmed: 30 Aug 2026

### admin-v2-webauthn-fingerprint-stepup
Batch: 25
Surfaced: 29 Aug 2026
Description: New capability — WebAuthn / passkey step-up for admin-v2. Step-up, not a replacement:
Google OAuth (F-203) stays primary/fallback; a passkey is a device shortcut enrolled by an
already-authenticated admin, and a successful assertion re-checks the OWNER/BRANCH_MANAGER gate
before a session is issued. New `WebAuthnCredential` model + `User` back-relation + migration
`20260829120000_webauthn_credential_f196` (additive `CREATE TABLE`; `prisma migrate diff` against
the applied schema is empty). `@simplewebauthn/server` 13. Four routes under
`/auth/admin/webauthn/`: register options+verify (admin JWT), login options+verify (unauthenticated,
discoverable credentials). Challenge round-tripped in a 5-minute signed httpOnly cookie — no
challenge table. Cloned-authenticator replay guard (`assertCounterProgress`). `resolveRpConfig`
env-driven (`WEBAUTHN_RP_ID`/`_ORIGIN`/`_NAME`), localhost dev default, prod
`admin.elitecourts.duckdns.org`, throws on a non-suffix rpID. Session issuance extracted to a
shared `issueAdminSession` helper used by both the Google and WebAuthn login paths so they cannot
drift.
Honest note (30 Aug 2026): implementation (commit `7638695`, 29 Aug 2026), its commit message,
the migration filename, and the schema comments all cite F-196 — written before any `Confirmed-ID`
line existed for the number. Chief confirmed F-196 as-is on 30 Aug 2026 during Slice 1 close-out.
Recorded as a dated append, not a silent backfill.
Confirmed-ID: F-196
Confirmed: 30 Aug 2026

### admin-v2-pwa-installability-and-service-worker
Batch: 25
Surfaced: 29 Aug 2026
Description: New capability — admin-v2 PWA installability plus a real (non-stub) service worker.
Installability: static `public/manifest.json` (fixed "Slotflow Admin" branding, `standalone`,
192/512 icons), `<link rel="manifest">` in `index.html`, root-scope `sw.js` registration from
`main.tsx`. Service worker (plan §7, added retroactively after the step-4 pass-through stub):
cache name `admin-v2-shell-<build-sha>` stamped post-build by `scripts/stamp-sw.mjs`; `activate()`
deletes every other `admin-v2-shell-*` cache; cache-first shell with clone-to-cache; network-first
`/api/*`; both-miss returns a real 503 `Response`; `push`/`notificationclick` listeners wired for
F-044 Phase B (no backend trigger yet). Notification opt-in — the `POST /devices/register` flow —
is explicitly deferred out of Slice 1 per the acceptance criteria, so F-197 stays Open for that
half.
Honest note (30 Aug 2026): `sw.js`'s own header, the §7 plan amendment (commit `e3909f9`), and
the step-4a commit (`1d35b84`) all cite "F-197 / §7" — written before any `Confirmed-ID` line
existed for the number. Chief confirmed F-197 as-is on 30 Aug 2026 during Slice 1 close-out.
Recorded as a dated append, not a silent backfill.
Confirmed-ID: F-197
Confirmed: 30 Aug 2026

### admin-v2-walkin-booking-manual-payment
Batch: 25 (ID confirmed — not yet implemented)
Surfaced: 29 Aug 2026
Description: New capability, scoped and specified, not built. Admin creates a walk-in booking and
records a manual payment. Final minimal shape (from the corrected Slice 1 handover): no QR
handling of any kind in our system — the venue shares whatever QR they already have, entirely
outside the app. Two fields only — payment mode (`cash` or `upi`) and a free-text reference
number (required only when mode is `upi`). Booking created at the standard listed price, no
custom-pricing logic. Not part of admin-v2 Slice 1 — sequenced later, independent of it.
Honest note (30 Aug 2026): F-204 appears in the Slice 1 plan/handover finding table as an
already-numbered item, but no `Confirmed-ID` line or register row existed for it. Chief confirmed
F-204 as-is on 30 Aug 2026; its register row reflects Open / not-yet-implemented. Recorded as a
dated append, not a silent backfill.
Confirmed-ID: F-204
Confirmed: 30 Aug 2026

### unified-gmail-login-guest-member-identity
Batch: F-228 Step 0 (register relay), 11 Sep 2026
Surfaced: 10 Sep 2026, Business Discovery Checklist
(`claude/discovery-unified-login-manual-booking.md`, §10) — Chief Architect thread, same batch
that assigned [[F-229]].
Honest note (11 Sep 2026): assigned in the same §10 as F-229 on 10 Sep 2026, but explicitly held
back "out of scope" of F-229's own relay (Batch 34's decision record) and again named in Batch
41's close-out as "still owned by Chief, not done here." No `Confirmed-ID` line or register row
has existed for it until now — this entry and the accompanying register row are that relay,
11 Sep 2026, not a silent backfill.
Description: One Google Sign-In button serves both guest and member accounts — no separate
member-only mock gate, no separate guest phone-first flow. A guest signing in with Google for the
first time gets a real account immediately (`GUEST`, no phone yet) instead of being rejected into
a phone-verification detour; they complete their phone once, at the point they actually need it
(booking), not as a signup gate. Real production need: JBC's owner account and any future member
should be able to sign in with the same Google button a guest uses, and a phone-unverified guest
must never reach a booking screen without completing that step first.
Confirmed-ID: F-228
Confirmed: 10 Sep 2026

### admin-assisted-manual-booking-cash-payment
Batch: F-229 Step 0 (register relay), 10 Sep 2026
Surfaced: 10 Sep 2026, Business Discovery Checklist
(`claude/discovery-unified-login-manual-booking.md`, §9–§10) — Chief Architect thread.
Supersedes [[F-204]] (`Walk-in booking + manual payment recording`, Open, never implemented) —
same real gap F-204 always named, now fully scoped: an admin can book a court for a guest who's
physically present or on the phone, with real cash and UPI-QR capture (immediate confirm, no
webhook) plus a Razorpay-payment-link fallback, replacing F-204's narrower two-field/no-QR/
standard-price-only scope. Depends softly on F-228 (`unified-gmail-login-guest-member-identity`,
also Chief-assigned 10 Sep 2026, not yet relayed into git — separate finding, not part of this
hand-off) for its shared search-or-create identity component; the capture route itself has no
hard dependency and sequences first here.
Confirmed-ID: F-229
Confirmed: 10 Sep 2026

### deploy-pipeline-consolidation
Batch: 23
Surfaced: 28 Aug 2026
Description: Chief-directed, not surfaced during batch work — the ID was assigned in the F-193
implementation handover brief itself (from the Chief thread). Every deploy to the GCP VM was
fully manual: build locally, hand SHA-check, SSH, retag, bump .env, eyeball the UI; and
locally every code change meant standing the whole stack up and tearing it down. Four
sub-batches, each with its own plan → sign-off → live-fire evidence: (1) local compose files
(docker-compose.dev.yml hot-reload loop, docker-compose.gcp-verify.yml shipped-stack overlay,
Caddyfile.dev); (2) CI pipeline (.github/workflows/ci.yml — checks / regression / integration
jobs, register:check + diagram:verify made real gates, Node 22 + pnpm 11); (3) Docker Hub
push from the integration job (:<svc> movable + :<svc>-<full-sha> immutable, every main
push); (4) deploy/gcp-vm/promote.sh — one script consolidating the reference doc's steps 5-10.
Two pre-existing masked gates surfaced and fixed as separate commits (lint debt, typecheck
needing a workspace build). Two readiness races (CI Wait-for-Caddy, promote.sh verify step)
caught and fixed. Base-image digest-pinning raised as a separate finding for Chief.
Confirmed-ID: F-193
Confirmed: 28 Aug 2026

### guest-pwa-organic-migration-completion
Batch: 22
Surfaced: 27 Aug 2026
Description: Completes the guest-member-pwa visual migration onto the Organic design system that
F-190 (Batch 21) started. F-190 migrated the six booking-flow screens but left the venue-selection
path (BranchSelect, BranchDashboard, BranchAbout), the dashboard (MainDashboard body,
renderMemberSessionCard), the tenant-resolution loading/error screens (TenantContext, shared),
and PwaInstallPrompt still on the F-146 palette, and CourtBooking only half-migrated (F-190 Slice
2a/2b did shape/layout but the slot-state colours still resolved through --brand-primary).
Migration only — no new capability. Six review-gated slices A-F: A = foundation tokens (additive),
B = tenant-resolve screens + BranchSelect + a shared dark band via the Layout header, C =
BranchDashboard + BranchAbout, D = CourtBooking completion (the --slot-* token repoint), E =
BookingPay + a stacked-dark-band cleanup (Slice B's shared band had made CourtBooking's and
BookingPay's own local dark headers redundant), F = MainDashboard/renderMemberSessionCard/the
Booking* loading-error states/CancelBookingModal/LoginScreen band/PwaInstallPrompt. End state:
zero --brand-primary styling consumers anywhere in the app (both the bg-[var(--brand-primary)]
and the brand-primary Tailwind-class forms); the variable stays defined and set at runtime by
TenantContext, fully dormant, not aliased. Real fixes found along the way, not assumed from the
plan: the stacked-dark-band regression (Slice E); a WCAG contrast failure on the reserve button
(2.25:1 -> 6.83:1, Slice D); a sub-44px close-target on the cancel modal (Slice F); two hotlinked
Unsplash photo fallbacks replaced with an honest empty state (Slice C); Razorpay's checkout
overlay showing a hardcoded 'Badminton Hub' / '#e11d48' instead of the real tenant name/theme
(Slice E). Discharges F-167 (the weak 10% selected-slot tint it describes is exactly what Slice
D's solid-fill replacement fixes). Wireframe frames 03 (NEW name-capture modal) and 04 (NEW
dashboard restructure) confirmed as genuinely new feature work with no existing code or design to
build against -- deferred, needs its own scoping pass when scheduled.
Confirmed-ID: F-192
Confirmed: 27 Aug 2026

### fast-grid-guest-booking-visual-revamp
Batch: 21
Surfaced: 26 Aug 2026
Description: Full visual revamp of guest-member-pwa's booking flow (LoginScreen, CourtBooking,
BookingPay, BookingConfirmation, BookingHistory, CancelBookingModal) adopting the Organic design
system's shape language and typography (Caprasimo/Figtree, spacing/radius scale, pill buttons,
.card/.field/.dialog component shapes) from the Claude Design wireframe. Real architectural
conflict surfaced and resolved during investigation, not assumed: ds.css's accent colors are a
fixed JBC-specific palette, but the app is genuinely multi-tenant (--brand-primary set at runtime
from Tenant.themeColor, packages/ui-shared/src/context/TenantContext.tsx:115, confirmed used
across 6+ components) — adopting the wireframe literally would have hardcoded JBC's terracotta for
every tenant. Resolved: --color-accent becomes tenant-derived via a new OKLCH ramp-generation
utility (9 steps, 100-900, built new — today's runtime theming is a single hex swap only, no ramp
logic exists yet); --color-accent-2 (sage) stays fixed/universal across tenants, preserving the
existing "one tenant-derived color, everything else universal" convention rather than doubling it.
Six build slices, each stopping for review before the next: Slice 0 (foundation tokens + the ramp
generator, no screen changes), Slice 1 (LoginScreen), Slice 2 (CourtBooking, largest), Slice 3
(BookingPay), Slice 4 (BookingConfirmation), Slice 5 (BookingHistory/CancelBookingModal). Confirmed
correctly excluded: 1a/1c picker variants (Chief already ruled out), courtSlotIndex court-chip
display (F-189's own scope, not this), player +/- stepper (F-114/MVP, already absent), booking
code/PDF receipt/directions (no backend support or already exists elsewhere per F-157). Wireframe's
literal copy for daily-cap ("one booking per number per day") and cancellation refund examples
explicitly overridden to render from real BookingRule fields, never hardcoded text, per F-187's
own established decisions #4/#5.
Confirmed-ID: F-190
Confirmed: 26 Aug 2026
27 Aug 2026 filing correction: this entry sat under "Promoted" once already, with no
`findings_register.md` row ever written for it — breaking the pattern F-183/F-184/F-186/F-187 each
correctly followed. Moved back to "Awaiting confirmation" to correct the record honestly (see
`docs/plans/batch-log.md` Batch 21 and commit `1785967`), and only re-promoted here in the same
commit as its real register row, which also corrected the row's `Resolved` date to 27 Aug 2026 —
the date the final commit (`93218ad`) actually landed, not the 26 Aug 2026 filing date, since the
work genuinely crossed the IST midnight boundary.

### fast-grid-guest-booking-integration
Batch: 20
Surfaced: 26 Aug 2026
Description: Guest booking PWA redesign (Organic design system, Claude Design wireframe) —
Fast Grid slot picker with Morning/Afternoon/Evening period grouping, a duration stepper wired to
F-183's existing (previously unpopulated) additionalWindowIds parameter, daily-cap and
cancellation-policy copy read directly from BookingRule fields already included on the
existing GET /branches/:id/resource-pools response (no new fetch, no backend change), a visual
reskin of the existing dev-mock Google sign-in flow (real OAuth explicitly deferred to its own
future kickoff), graceful guest-facing handling for both GOOGLE_LOGIN_ONLY_FOR_MEMBERS and
PHONE_VERIFICATION_REQUIRED rejection codes (previously surfaced as raw errors, F-034's failure
pattern), default token-based splash/loading/confirmation states (badminton-specific illustration
work explicitly deferred), and multi-window (F-183) display support in BookingConfirmation.tsx and
BookingHistory.tsx — surfaced during investigation as a real pre-existing gap the duration stepper
would otherwise immediately expose, not optional follow-on scope. All changes confined to
CourtBooking.tsx, LoginScreen.tsx, BookingConfirmation.tsx, BookingHistory.tsx — no backend routes
touched, no migration, since every underlying capability already exists and is already fetched.
26 Aug 2026 correction, added during implementation: two deviations from the approved four-file
scope, both confirmed via blast-radius check and explicit sign-off before proceeding — (1)
GET /bookings/:id and GET /bookings/my needed an additive `include: { childBookings: { include:
{ window: true } } }` (no schema change, no new route) since neither previously returned child
booking rows past the initial creation response; (2) BookingPay.tsx was added to the file list for
the same multi-window display gap as BookingConfirmation.tsx/BookingHistory.tsx, one screen earlier
in the guest flow, on the direct payment-decision screen. main.tsx's dashboard "Upcoming Slots"
widget has the same gap and was deliberately left out of this batch.
Confirmed-ID: F-187
Confirmed: 26 Aug 2026

### court-slot-index-pooled-display
Batch: 20
Surfaced: 26 Aug 2026
Description: New capability — a display-only courtSlotIndex (Int, nullable) on Booking, giving
guests a stable "Court N" number on POOLED pools that have no real per-court resourceId tracking.
Assigned once per booking: union the occupied courtSlotIndex values across every AvailabilityWindow
the booking touches (not just the first, since F-183 multi-window bookings span several
independently-checked windows), assign the lowest index in 1..pool.capacity absent from that union
to the parent and every child identically. If no common index exists across the full span, the
booking is NOT rejected — the underlying per-window capacity check already independently confirms
validity — courtSlotIndex is left null instead, degrading to today's no-court-shown state rather
than displaying an unstable or per-segment-different number. Mirrors, without copying, F-183's
FIXED_INSTANCE resource-continuity check: same shape (one value must hold across every window in a
multi-hour booking), different failure mode (FIXED_INSTANCE hard-rejects via RESOURCE_MISMATCH
because a specific resource was explicitly requested; here the index is a cosmetic convenience over
generic capacity, so it degrades gracefully). Also applied to POST /bookings/negotiated's creation
transaction — same pool of capacity as self-service, confirmed at services/slot-engine/src/index.ts,
so a staff-created booking with no index would otherwise be invisible to self-service's
occupied-index computation.
Confirmed-ID: F-186
Confirmed: 26 Aug 2026

### booking-branchid-unvalidated-client-scalar
Batch: 19
Surfaced: 26 Aug 2026
Description: `Booking.branchId` (services/slot-engine/src/index.ts:2277, :2584, :2616) is a bare
scalar destructured directly from POST /bookings' and POST /bookings/negotiated's request bodies
and written to the Booking row with no cross-check against the resourcePool it actually belongs
to (pool.branchId). Pre-existing, not introduced or touched by F-183 or F-184. Surfaced during
F-184's investigation because its own cross-pool daily-cap query deliberately avoids this column,
joining Booking → AvailabilityWindow → ResourcePool.branchId instead — the untrusted column is
why that join path is correct, not incidental. Not fixed here — scope discipline (rule 9).
Confirmed-ID: F-185
Confirmed: 26 Aug 2026

### daily-booking-cap-guest-per-branch
Batch: 19
Surfaced: 26 Aug 2026
Description: New capability, not a bug — supersedes the original multi-court group booking
discovery, which would have required linked-booking atomicity and a real pricing-model fork.
Reframed after investigation showed nothing currently prevents a guest from booking multiple
courts sequentially today; the actual gap was an upper bound, not a missing capability. Guest-only
cap of maxDailyBookingsPerGuest (Int, default 3, admin-configurable per BookingRule, same
per-pool-not-per-branch precedent as F-183's maxAdditionalWindows) on active (HELD + CONFIRMED)
Booking rows per guest per branch-local calendar day, counted across every pool in the branch via
Booking → AvailabilityWindow → ResourcePool.branchId (not the untrusted Booking.branchId scalar —
see the separate candidate finding filed alongside this one). Enforced inside POST /bookings'
existing transaction, gating on HELD + CONFIRMED (not CONFIRMED-only) specifically to prevent a
guest holding several bookings in parallel and getting them all confirmed independently via
separate payment webhooks after the cap should have blocked the later ones. F-183 parent/child
rows count as one reservation toward the cap (parentBookingId: null filter), matching the
GET /bookings/admin and GET /bookings/my precedent — a guest's extended-duration booking isn't
penalized relative to the same guest making several short separate bookings. POST /bookings/negotiated
deliberately left unguarded — staff retain override capacity, and the row-count approach still
correctly caps a guest's own next self-service attempt even against a mix of negotiated and
self-service bookings. Real corrections during investigation, preserved: an initial insertion-point
proposal referenced a variable (horizonTimeZone) before it was actually in scope at that point in
the transaction — caught before implementation, moved to the correct location. Original evidence
anchor for the superseded multi-court discovery (Playo comparison, 10-player scenario) carries
forward as this feature's anchor too — founder judgment and market comparison, not an observed JBC
complaint.
Confirmed-ID: F-184
Confirmed: 26 Aug 2026

### multi-slot-time-booking-phase1-contiguous-extension
Batch: 18
Surfaced: 26 Aug 2026
Description: New capability, not a bug — single-court contiguous booking extension (base 1 hour,
extendable in fixed 60-minute increments up to an admin-configurable `maxAdditionalWindows` cap
on `BookingRule`). Evidence anchor: market comparison (Playo and other EU booking platforms
support 2-hour+ bookings) plus founder judgment that additional duration options help the
business — explicitly not a direct JBC guest request or an observed booking failure, built ahead
of confirmed demand deliberately. Design: hybrid parent/child `Booking` rows — one billable
parent (real price, idempotencyKey, existing HELD→CONFIRMED lifecycle, one PaymentIntent) plus
N-1 lightweight child rows (new nullable `parentBookingId` self-relation, price/idempotencyKey
null) occupying the remaining windows so every existing windowId-keyed availability/capacity
query stays correct unmodified. New `$transaction` wrappers added to /confirm, /cancel, /check-in
(none existed previously) to cascade parent→children atomically, each also gaining a guard that
rejects a direct call on a child booking id (`400 CHILD_BOOKING_NOT_MUTABLE`) — added after
catching that a guest could otherwise call `/cancel` directly on their own child row's id (passes
the existing ownership check, since they do own it) and free that court's capacity while the
parent booking silently kept the full paid price with no refund computed. `GET /bookings/admin`
and `GET /bookings/my` both filter out `parentBookingId`-carrying rows; `cancel-preview` rejects
child rows with 400. All N AvailabilityWindow rows locked FOR UPDATE in startTime ASC order in
one transaction at booking creation — all-or-nothing. Cancellation is whole-booking-only in Phase
1 (parent + all children together), no partial refund logic needed. `FIXED_INSTANCE`
resourceId-continuity guard included per Chief decision (both real JBC pools are POOLED with null
resourceId today — guard is dormant but scoped for correctness on any future FIXED_INSTANCE
tenant). Non-contiguous multi-select explicitly deferred to a possible Phase 2, not built now.
Confirmed-ID: F-183
Confirmed: 26 Aug 2026

### dateOnly-silent-calendar-overflow
Batch: F-176/F-173 fix pass
Surfaced: 22 Aug 2026
Description: `dateOnly()` (`services/slot-engine/src/index.ts:303`) has the same vulnerability class
as F-176: it parses a date-only string via `new Date(`${value}T00:00:00.000Z`)` and only checks for
`NaN`, with no calendar-range validation, so an invalid day-of-month silently normalizes to a
different real date rather than being rejected. Live-fire confirmed directly: `dateOnly("2026-02-30")`
returns `2026-03-02T00:00:00.000Z`; `dateOnly("2026-04-31")` returns `2026-05-01T00:00:00.000Z`.
Callers: `datesInRange` (`index.ts:320-321`), used by `fromDate`/`toDate` on both
`POST /resource-pools/:id/availability-overrides` and its `GET` counterpart's query filter
(`index.ts:1477-1478`) — both admin-scoped, gated by `requirePoolScope`. Unlike F-176's own two
endpoints, `availability-overrides` is genuinely wired into the live `/scheduling` admin-web page
today. Real-world exposure is softened because a native `<input type="date">` element normally cannot
produce an invalid calendar date, so the realistic trigger is direct API access rather than a UI typo
— the same caveat F-176 itself carries. Two other call sites of `dateOnly()` (`index.ts:2106`, passing
a `Date` object; `index.ts:2136`, also a `Date` object by that point) go through the safe
object-input branch and are not affected. Surfaced during F-176/F-173's blast-radius investigation;
deliberately not fixed as part of that pass — described here for Chief to assign an ID and prioritize
separately.
Confirmed-ID: F-179
Confirmed: 22 Aug 2026

### production-db-credential-exposure-two-mechanisms
Batch: 13-15 close-out
Surfaced: 22 Aug 2026
Description: Production DB credential exposure via two independent mechanisms during a
deployment close-out. A `sed` mask searching for `postgres://` against the real
`postgresql://` scheme silently failed to match, allowing plaintext passthrough; separately,
`sudo`'s command-line audit logging to `/var/log/auth.log` captured inline secrets regardless
of the command's own output — two distinct leak vectors, not one. Resolved via a third
rotation using heredoc/stdin exclusively, confirmed clean end-to-end across sed-mask,
sudo-log, and session-transcript surfaces by tracing the real log/transcript data directly.
Tracing itself surfaced a third incident (`sed -i` orphaning `rsyslogd`'s open file
descriptor, recovered via `/proc/<pid>/fd/` and a `SIGHUP`). Two `deploy/gcp-vm/CLAUDE.md`
traps added for the original vectors (7, 8), a third (9) for the `sed -i`/rsyslog incident.
Residual: two dead passwords remain in the local session transcript and the systemd journal,
both inert and accepted as reasonable residual risk given genuine technical constraints
against safe per-entry scrubbing.
Confirmed-ID: F-180
Confirmed: 22 Aug 2026

### health-endpoint-liveness-not-readiness
Batch: 17
Surfaced: 22 Aug 2026
Description: `/health` on all 7 components reports `{status:"ok"}` while database
authentication is actively failing platform-wide. Discovered during the 22 Aug 2026
`jbc.elitecourts.duckdns.org` outage: for roughly 2 hours, every DB-backed request on
`tenant-management` (and, by the same mechanism, the other 4 `DATABASE_URL`-consuming
services) failed with Prisma `P1000` — a stale credential left in the running containers'
environment after Batch 15's third Postgres rotation updated `.env` without recreating
them (exact repeat of `deploy/gcp-vm/CLAUDE.md` trap 10). `/health` on every affected
service kept returning `200 {"status":"ok"}` throughout, confirmed live at the same moment
`/api/tenant/tenants/by-subdomain/jbc` was returning `500` with the raw Prisma auth-failure
message. The check verifies the service process is running and answering HTTP, not that
its actual dependencies — here, database authentication — are functional, so it masked a
platform-wide P0 for its full duration; discovery was a user report, not the health check
that should have caught it first. Fix direction: `/health` (or a companion readiness check)
should exercise a real DB query, not just process liveness.
Confirmed-ID: F-181
Confirmed: 22 Aug 2026

### branch-schedule-schema-weak-client-regex
Batch: 16
Surfaced: 22 Aug 2026
Description: `branchScheduleSchema`'s `workingHoursStart`/`workingHoursEnd`
(`apps/admin-web/src/main.tsx:193-196`) validate with the same digit-count-only regex
(`/^\d{2}:\d{2}$/`) F-174 fixed on `patternSchema`/`overrideSchema` — accepts out-of-range values
like `25:99` client-side. Same file, immediately adjacent to F-174's two schemas, single consumer
(`main.tsx:817`, `PATCH /tenant/branches/:id` via `saveBranch`). Now correctly backstopped
server-side by `tenant-management`'s `WORKING_HOURS_RE` (`services/tenant-management/src/index.ts:219`,
added under F-175/F-177 in Batch 11) — `/^([01]\d|2[0-3]):([0-5]\d)$/`, explicitly commented as
mirroring `slot-engine`'s `validateTimeString`. Natural continuation of the domain sweep's own
pattern: F-175 tightened the server side of this exact field back in Batch 11, but the client-side
regex was never revisited to match — same class of cosmetic papercut as F-174 itself, just surfacing
on a field that only recently got its own server-side backstop. Surfaced during F-174's investigation
(Batch 16), deliberately not folded into that fix or self-numbered — described for Chief to assign an
ID separately.
Confirmed-ID: F-182
Confirmed: 22 Aug 2026

### branch-settings-special-hours-guest-booking-entitlement-gate
Batch: F-220 §1b (Special Hours)
Surfaced: 3 Sep 2026
Description: Branch Settings (`/branch-settings`, F-210) was deliberately designed with no F-206
module gate — branch operating hours/closures aren't a sellable module, same reasoning as
Dashboard/Communications/Ledger/Inventory (F-220 v2 plan, Decision 3). That's true at the
navigation layer: the route and its nav entry carry no `module` in `nav.ts`, always visible. It is
not true at the API layer for the Special Hours card (F-220 §1b): every real backend route it
depends on — `GET /branches/:id/resource-pools` and all four
`/resource-pools/:id/availability-overrides` routes (`services/slot-engine/src/index.ts`) — calls
`requireModuleEntitlement(auth, TenantModule.GUEST_BOOKING, ...)` for any owner/branch_manager
caller, inherited from these routes' other, guest-booking-facing callers. A tenant whose
`GUEST_BOOKING` entitlement is inactive would see the Special Hours card render (no UI gate) but
get a 403 on every list/add/edit/delete call — directly contradicting the "branch hours aren't a
sellable module" premise the screen was built on. Confirmed directly by reading
`requireModuleEntitlement`'s call sites, not assumed. Dormant for JBC specifically: the F-206 seed
migration (`20260902120100_seed_jbc_module_entitlements_f206`) grants JBC's tenant `GUEST_BOOKING`
from 1 Jan 2025 to 1 Jan 2030, so this doesn't affect the real customer today. Real fix is backend
surgery — either exempt admin (owner/branch_manager) callers to these specific routes from the
`GUEST_BOOKING` check, or split "browse a branch's pools for operational config" from "browse a
branch's pools to book a guest slot" into genuinely separate authorization paths — not something
to improvise as a side effect of the §1b UI hand-off. Bala's call (3 Sep 2026): track now, resolve
after §1b ships and is verified, not before — doesn't block or risk JBC today.
Confirmed-ID: F-221
Confirmed: 3 Sep 2026

### branch-settings-special-hours-no-booking-conflict-awareness
Batch: F-220 §1b (Special Hours)
Surfaced: 3 Sep 2026
Description: Creating a Special Hours override (`AvailabilityOverride`, `CLOSED` or `MODIFIED`)
has no awareness of existing bookings. Confirmed by tracing every read/write site of
`availabilityOverride` in `services/slot-engine`: it is only ever consulted at future
slot-generation time, never against `Booking` rows that already exist. An admin closing a branch
or shortening its hours for a date that already has confirmed guest or member bookings gets no
warning, and nothing cancels, flags, or notifies the affected bookings — real notification
infrastructure exists (`services/notification`, a real event-type/channel-policy matrix) but no
event type or call site exists for this case. Related but distinct from F-191
(a `CLOSED` override not retroactively hiding already-generated, still-empty windows — a
supply-visibility gap): this is about bookings that already exist, not slots that are still open.
Real fix needs a write-time conflict query, a product decision on outcome (auto-cancel+refund vs.
block-until-resolved vs. notify-only), a new notification event type, and admin review UX before
committing a change — genuine scope, not improvised here. Bala's call (3 Sep 2026): ship a
read-only stopgap as part of §1b itself (a non-blocking booking count shown in the Add/Edit
modal, backed by a new `GET /resource-pools/:id/booking-conflicts` route, no auto-action, no
notification — see the F-220 plan doc's §1b spec for the exact design), and resolve this finding
for real once real guest-slot volume exists to design and validate against, not before.
Confirmed-ID: F-222
Confirmed: 3 Sep 2026

### branch-settings-special-hours-owner-gate-ui-only-not-backend-enforced
Batch: F-220 §1b (Special Hours) — small patch before §2
Surfaced: 3 Sep 2026
Description: Special Hours' Add/Edit/Delete controls are now gated to `isOwner` in the UI
(`SpecialHours.tsx`), matching Operating Hours/Open days' existing owner-only editability on the
same `/branch-settings` screen. Confirmed directly this only closes the gap in the UI, not all the
way down: Operating Hours/Open days' real save route (`PATCH /branches/:id`,
`services/tenant-management/src/index.ts`) enforces a genuine server-side check
(`verifyTenantOwnerOrInternal` — a non-owner caller gets a real 403 `FORBIDDEN`, "Owner privilege
required"). Special Hours' backend routes (`requirePoolScope` + `requireModuleEntitlement` on
`services/slot-engine/src/index.ts`'s `availability-overrides` CRUD) authorize by branch scope
only, with no owner check — a `branch_manager` who calls these routes directly (not through the
UI) can still create, edit, or delete Special Hours overrides today, unchanged by the UI patch.
Low risk for JBC specifically (no real `branch_manager` account is expected to call the API
directly), but a real inconsistency with how the sibling Operating Hours/Open days fields are
actually enforced. Bala's call (3 Sep 2026): ship the UI-only patch now, track this gap
separately rather than block the patch on a backend change.
Confirmed-ID: F-223
Confirmed: 3 Sep 2026

### guest-only-standard-peak-pricing-arbitrary-windows
Batch: F-220 §3.2 (Custom Pricing Rates)
Surfaced: 3 Sep 2026
Description: Surfaced during F-220 §3.2 (Custom Pricing Rates, the "Setup Rules" tab). Bala's
real product call: Standard/Peak Rate must be guest-only — member pricing is separate, slated
for F-209, and the two must not share a field. Confirmed directly against `main`:
`resolvePrice()` (`slot-engine/src/index.ts:919`) has exactly two call sites — member
auto-booking (`:1125`, inside `ensureTodayMemberBooking`'s transaction) and guest self-service
booking (`:2890`) — already architecturally separate, not one function branching on booker type.
No guest/member price distinction exists in the schema today; no "peak hours" concept exists
anywhere (zero matches, confirmed). Own finding, not folded into F-220, because F-220's own plan
stated "no backend change of any kind" — this is a real schema migration plus a changed
resolution call site.

Two rounds of direct clarification with Bala evolved the shape from Chief's originally-resolved
per-`ResourcePool` design (one fixed Standard/Peak Rate per pool) to the following, each change
independently re-verified against real code, not taken on the discussion's word:

1. **Branch-wide, not per-pool.** One Standard Rate and one Peak Rate for the whole branch, no
   per-court/per-court-type differentiation. Safe because `resolvePrice`'s existing `window.price`
   override (per `AvailabilityWindow`/pattern) is untouched and still wins first in the chain — a
   pool that genuinely needs to diverge still can. Removes a layer of granularity JBC's real data
   (one pool per branch today) doesn't need, not real capability.
2. **Arbitrary number of peak windows**, not one fixed window — the business is busy morning and
   evening, not one block. Stored as `Branch.guestPeakWindows` (`Json?`, array of
   `{start:"HH:mm", end:"HH:mm"}`), reusing the same structured-JSON-array-in-one-column pattern
   already proven for `BookingRule.cancellationPolicyJson`.
3. **One shared Peak Rate** across all windows, not a rate per window.
4. **Peak Rate and windows fully optional** — no configuration means flat-rate pricing, unchanged
   from today's behavior.
5. **Hard validation, both client and server**: no two windows identical, no two windows
   overlapping (real interval check), each window's `HH:mm` shape validated, `start < end` (no
   overnight wraparound for MVP). A shared, reusable `nonNegativeAmount` zod helper (extending the
   proven `poolSchema.defaultRate: z.coerce.number().min(0)` pattern) rejects negative and
   non-numeric rate input on both fields.
6. **Real component reuse** — time selection reuses the existing `TimeField` component
   (`apps/admin-v2/src/components/TimeField.tsx`) rather than a new picker.

**Schema:** three new nullable columns on `Branch` — `guestStandardRate` (`Decimal(10,2)?`),
`guestPeakRate` (`Decimal(10,2)?`), `guestPeakWindows` (`Json?`). No new table, `defaultRate`
untouched.

**API — corrected after review:** `PATCH /branches/:id/guest-pricing`, inside
**`tenant-management`** (not `slot-engine`), `GUEST_BOOKING`-gated by a local
`requireModuleEntitlement`-equivalent wrapper (the real pattern already used in `slot-engine`,
`services/slot-engine/src/index.ts:262-273`, is a ~15-line wrapper around
`resolveEntitlementState`/`entitlementAllows` — both already exported from the shared
`@badminton/shared-types` package, trivially reproducible locally in `tenant-management`).
Confirmed directly: `slot-engine` has never written to `Branch` (four read-only call sites, zero
`update`/`create`/`delete`/`upsert`); every real `Branch` write, including the existing
`PATCH /branches/:id`, has always lived in `tenant-management`
(`services/tenant-management/src/index.ts:300,324,354`). Routing the new write through
`slot-engine` instead would have been that service's first-ever `Branch` write and was an
unforced error in the original proposal — the gate this was meant to guarantee doesn't require
crossing that boundary.

**`resolvePrice` guest call site (`:2890`) only — the member call site (`:1125`) is untouched:**
`window.price` (existing override, still wins first) → does the booking's real branch-local time
fall inside any `guestPeakWindows` entry, using `branchMinutesOfDay`/`branchLocalToUtc`
(`services/slot-engine/src/branchTime.ts:135,171` — named explicitly per review, not the
looser "F-066 helpers" citation the original proposal used, and not `slotStartForDate`, which is
a differently-shaped tool: it computes a slot's start instant, not a minutes-of-day comparison)
— and is `guestPeakRate` set? → use it → else if `guestStandardRate` is set → use it (covers both
"no window matched" and "window matched but no peak rate configured") → else → `pool.defaultRate`
(unchanged fallback).

**Both corrections above were raised on review of the original proposal and independently
re-verified against real `main` before being folded in here** — not asserted on the reviewer's
word alone: `slot-engine`'s zero `Branch` writes confirmed by grepping every
`prisma.branch.*` call site in `services/`; `branchMinutesOfDay`/`branchLocalToUtc` confirmed
real, already imported and in active use throughout `slot-engine/src/index.ts`.

Mock built and reviewed (repeatable peak-window rows, add/remove, live overlap/duplicate
validation, conditionally-required Peak Rate, TimeField-styled time pickers) — UI-only, no real
code written yet.
Confirmed-ID: F-224
Confirmed: 4 Sep 2026 (Bala, standing in for Chief per Chief's own already-given §1f/§1g
resolution in this Project's `chief-handover-slice2-guest-member-findings.md` — that
confirmation was real but never landed in this file; this entry lands it. Both of Chief's review
corrections re-verified against real `main` before being folded in — see Description.)

### authorized-guest-courts-real-enforcement
Batch: F-220 §3.1 (Authorized Guest Courts)
Surfaced: 4 Sep 2026
Description: §3.1's per-court guest-eligibility toggles are UI-only by design (confirmed
directly: `AuthorizedCourts.tsx` is `useState` only, no `mutate`/`api.patch`/`api.post` calls
anywhere in the file; `Resource` has no guest-eligibility column — `schema.prisma`'s `Resource`
model has none). This was flagged as an open product question from the original F-220 v2 plan
onward, not a bug: does per-court guest eligibility even make sense when a `POOLED` pool's
courts are assigned automatically ([[F-205]]) and are interchangeable by design?

**Real business need confirmed directly with Bala, 4 Sep 2026: yes — real enforcement, not just
visibility.** Some courts (reserved for members/coaching) must never be offered to a guest
booking at all, not merely "shown as preferred."

**Real technical grounding, investigated directly against `f220-guest-management` before this
was scoped (not assumed):** [[F-205]]'s `assignPooledCourt(pool, activeBookings)`
(`services/slot-engine/src/index.ts:116-138`) is the one function that decides which real
`Resource` a `POOLED` booking gets. It has two real correctness traps that make this bigger than
"add a schema field + a route" if implemented naively:

1. **The `ordered.length === pool.capacity` check governs whether real-court assignment happens
   at all** (`:121`) — if the excluded court is simply filtered out of the resource list before
   calling `assignPooledCourt`, that count check fails for the *whole pool*, and every guest
   booking silently falls back to the pre-F-205 cosmetic-index-only path (`resourceId: null`,
   `:130-136`) — not just the excluded court. F-205's real-court assignment would quietly stop
   working for that pool's entire guest traffic, not just steer around the reserved court.
2. **`courtSlotIndex` is derived from a resource's position in the full, unfiltered
   `createdAt`-ordered list** (`free + 1`, `:123-126`) — the doc comment at `:104-109` is explicit
   that this position is forced to agree with the real "Court N" numbering. Filtering the list
   before it reaches `assignPooledCourt` would shift every later court's computed index, so a
   guest could be told "Court 2" while actually holding the resource that is really "Court 3."

**Correct shape, grounded in the existing code rather than invented:** `assignPooledCourt`'s
`findIndex` predicate (`:123`, `!taken.has(r.id)`) gains a second, guest-only condition
(`&& (opts?.guestOnly ? r.guestBookable !== false : true)`, or equivalent) — applied while
iterating the *full* `ordered` array, so position/numbering and the resource-completeness check
both stay correct. The guest call site (`:2972`) passes `{ guestOnly: true }`; the member call
site (`:3222`) passes nothing — a court "reserved for members" must still be assignable to
members, so the member path is deliberately unfiltered, mirroring exactly how [[F-224]]'s
`resolvePrice` change kept its member call site untouched via an optional param.

**One real edge case, documented rather than silently resolved:** the guest booking-acceptance
capacity check (`activeCount >= w.capacity`, `:2925`) is intentionally untouched by this — it
still governs against the pool's *full* capacity, not the guest-eligible subset. On a fully
booked pool with one court excluded, the last accepted guest booking would fall back to
`resourceId: null` (the same pre-existing, explicitly-harmless fallback `assignPooledCourt`
already uses today — not a rejection, not a new failure mode). Matches this codebase's existing,
documented stance on capacity-sharing edge cases (see [[F-184]]'s own "documented, not solved in
code" note for the same class of question) — flagging so it isn't silently assumed away, not
proposing to solve it here.

**Scope, once resolved:** one nullable/defaulted column (`Resource.guestBookable Boolean?`, or
equivalent — absence/`null`/`true` = guest-bookable, `false` = excluded), a gated write route
(owner-only + `GUEST_BOOKING`-entitled, same pattern as [[F-224]]'s `guest-pricing` route,
likely also `tenant-management` since `Resource` writes should be checked against the same
"where do writes to this table already live" discipline [[F-224]]'s review applied), the
`assignPooledCourt` change above, and wiring `AuthorizedCourts.tsx`'s already-built toggle UI
(currently local `useState`) to a real save — the frontend interaction pattern (a single batched
"Save" for the section, live "N of M" count, no per-toggle auto-save, no confirm dialog since
it's a reversible toggle) was already proposed and is sound.

Reviewed by Chief directly against `f220-guest-management`, 4 Sep 2026: PATCH route confirmed
real and in `tenant-management` (not `slot-engine`); peak-window matching confirmed using
`branchMinutesOfDay`, not an ad-hoc comparison; member call site confirmed untouched — all three
F-224 sign-off conditions independently re-verified as honored. This finding's technical shape
confirmed sound: `Resource` has no eligibility column today (re-confirmed); the proposed
in-loop-filter fix (not pre-filtering the array) correctly avoids both the whole-pool
real-assignment regression and the "Court N" numbering desync. `AuthorizedCourts.tsx` being
`useState`-only, which Chief could not check directly, independently re-confirmed by Technical
Lead against the real file (`apps/admin-v2/src/screens/guestManagement/sections/AuthorizedCourts.tsx`):
`useState<Record<string, boolean>>({})`, zero `mutate`/`api.patch`/`api.post` calls. Cited line
numbers for `assignPooledCourt` have drifted a few lines from other work landing on the branch
since this was written — described behavior unaffected, only the exact pointers.
Confirmed-ID: F-225
Confirmed: 4 Sep 2026

### bookings-manual-guest-court-authorization-gap
Batch: F-229 close-out follow-up, 11 Sep 2026
Surfaced: 11 Sep 2026, Technical Lead review thread (Bala), directly against `f229-manual-booking`
post-merge-review.
Description: `POST /bookings/manual` (F-229's walk-in-guest booking route) reuses
`createHeldNegotiatedBooking` → slot-engine's `POST /bookings/negotiated`, which F-225 deliberately
built to call `assignPooledCourt(pool, active)` with no `{ guestOnly: true }` — correct for its
original and only caller at the time, `/payment-links/negotiated` (an admin negotiating a booking
*on behalf of a member*, who may legitimately use a court reserved away from walk-in guests).
F-229 later gave `/bookings/manual` — a real walk-in-**guest** path, not a member-negotiated one —
the same unfiltered call, so a walk-in guest booked through it could be assigned a court the branch
had explicitly reserved away from guests via F-225's own `guestBookable` gate. Confirmed for real:
a POOLED pool (capacity 2, only court 1 guest-authorized) with court 1 taken, a second walk-in
guest through `/bookings/manual` landed on court 2 (the reserved one) instead of the expected
`resourceId: null` fallback F-225's own guest self-service path uses in the identical situation.
Confirmed-ID: F-230
Confirmed: 11 Sep 2026

### razorpay-key-drift-ci-baked-vs-vm-production
Batch: F-228 production deploy, Round 2 (Razorpay key-drift fix), 11-12 Sep 2026
Surfaced: 11 Sep 2026, during the F-228 deploy's own required live-fire OTP-booking check
(`BK-8CC5D6FD`) — the real Razorpay Test Mode checkout returned "Payment Failed" on the frontend,
with a `401` from Razorpay's own `standard_checkout/preferences` endpoint in the browser console.
Description: `deploy/gcp-vm/.env.ci`'s `RAZORPAY_KEY_ID` (the value CI bakes into guest-member-pwa's
shipped bundle as `VITE_RAZORPAY_KEY_ID`, per the 30 Aug 2026 "Bug 2" fix) was `rzp_test_TJllXnaezST7MV`,
while the production VM's own `.env` (what the payment backend actually runs with) has carried a
different key, `rzp_test_TLWpMFXUprxFba`, since at least 19 Aug 2026 — confirmed via two on-VM `.env`
backups dated 19 Aug and 27 Aug, both predating the 30 Aug fix that introduced the mismatched value.
Real-world effect: checkout.js opens with the frontend's baked-in key, fetches order preferences from
Razorpay, and Razorpay correctly 401s because the order was created server-side under a different key
entirely — every real Razorpay checkout on jbc.elitecourts.duckdns.org was silently broken for the
~12 days between the 30 Aug fix and this 11 Sep catch. No automated suite could have caught this: real
Razorpay checkout requires a static IP/HTTPS domain and is only testable on the deployed VM. No
evidence of a paying customer hitting this in that window (JBC is not yet live with real paying
customers). Root cause class: `.env.ci` (CI-build-time, PUBLIC values baked into shipped frontend
images) and the VM's own `.env` (SECRET, backend-runtime-only) are two separate files by design
(root `CLAUDE.md`'s deployment model), and the 30 Aug fix changed one without reconciling the other.
Fixed same session: `deploy/gcp-vm/.env.ci`'s `RAZORPAY_KEY_ID` aligned to the VM's real value
(commit `8672d03`, PR #26 `fix-razorpay-key-drift` → `main` at `3b98e86b6f97e8e2d2c72dafb52e5ae3a1902358`),
CI rebuilt and pushed the corrected image, redeployed via `promote.sh`, both frontend bundle and
backend confirmed on `rzp_test_TLWpMFXUprxFba` post-deploy. Re-verified live: `BK-8CC5D6FD` completed
a real Razorpay Test Mode checkout end-to-end, `HELD → CONFIRMED`, DB read-back confirmed. Chief's
independent verification: fresh clone of `main`, `HEAD` confirmed at `3b98e86`, `git show 8672d03`
read in full and matches this description exactly, `pnpm register:check` and `diagram:verify` both
re-run clean against the new HEAD with no drift from the pre-deploy state.
Confirmed-ID: F-233
Confirmed: 12 Sep 2026
Resolved: 12 Sep 2026 (same session — commit `8672d03` / merge `3b98e86b6f97e8e2d2c72dafb52e5ae3a1902358`)

### branch-local-time-rendering-guest-member-pwa
Batch: 54
Surfaced: 12 Sep 2026, Chief kickoff — a real 5.5-hour timestamp discrepancy Bala observed on a
live JBC slot, traced to guest-member-pwa rendering slot/booking times in the viewer's own browser
timezone instead of the branch's, via unguarded `toLocaleTimeString()`/`toLocaleDateString()`/
`.getHours()` calls with no `timeZone` option anywhere.
Description: `Branch.timezone` confirmed still `'UTC'` for both real JBC branches, so stored
timestamps are correct — this was a display bug, not a storage bug. Any real India-based guest saw
times shifted by their browser's UTC offset on every guest-member-pwa screen except admin-v2's
Guest Management Reservations screen (F-229 Step 5), the one place this was already handled
correctly (`reservationHelpers.ts`'s `safeTimeZone`/`branchHour`/`formatSlotLabel`, reused as the
pattern here rather than reinvented). `CourtBooking.tsx`'s Morning/Afternoon/Evening band filter
used the same viewer-local hour for bucketing, not just display — a real correctness bug, not
merely cosmetic (worked the arithmetic: a slot stored at 07:00Z, 7am branch-local since JBC's
`Branch.timezone` really is 'UTC', buckets as Afternoon under an IST browser instead of Morning).
Confirmed-ID: F-234
Confirmed: 12 Sep 2026
Resolved: 12 Sep 2026 (same session — commit `9f49694f574524b8355bbf9d70502e1eccb16e41` on branch
`f234-branch-local-time-rendering`; not yet merged to `main`, merge timing is a separate decision)

### admin-v2-push-notification-shows-generic-fallback-text
Batch: Production deploy #3 (F-234/F-219/F-197/F-025 push half), 12 Sep 2026
Surfaced: 12 Sep 2026, during production deploy #3's own required live-fire push check —
Bala confirmed two real pushes arrived on-screen, but both showed the generic fallback text
("Slotflow Admin" / "You have a new notification.") instead of the real event title/body
("Low Occupancy Alert" / "Tap to view details.").
Description: real root cause confirmed directly in code by both the implementing thread and
Chief independently, not a guess. `services/notification/src/firebase.ts`'s `sendPush` calls
`admin.messaging(firebaseApp).send({ token, notification: { title, body }, data: {...} })`.
`apps/admin-v2/public/sw.js`'s `push` handler (lines ~150-167, explicitly documented as already
done ahead of any real backend, F-044 Phase B) does
`payload = { title: 'Slotflow Admin', body: 'You have a new notification.', data: {} }; ...
payload = { ...payload, ...event.data.json() }` — a flat-key merge. The raw Web Push payload FCM
delivers over the wire nests the real title/body under a `notification` key, not flat top-level
`title`/`body`, so the spread adds `payload.notification`/`payload.data` as new properties but
never overwrites `payload.title`/`payload.body`, which stay the hardcoded defaults. Delivery,
permission flow, token registration, and dispatch are all genuinely working — this is purely a
display-content bug on the receiving end, confirmed present for every event type (same code path
for all of `CHANNEL_POLICY`'s push-eligible events, not just `low_occupancy_alert`). Not a reason
to roll back F-197/F-025 — the underlying push mechanism working end-to-end is worth more than
withholding it over a fixable content bug, and F-197/F-025 already shipped and is signed off on
its own real merits.
Fix direction (assignment only, no implementation authorized yet): `sw.js`'s `push` handler should
read `event.data.json().notification?.title` / `.notification?.body`, falling back to flat
`title`/`body` for forward-compatibility and to the existing hardcoded defaults if neither is
present — smaller, lower-risk than changing `firebase.ts` to a `data`-only FCM message shape
(the alternative, which would give full control but is a bigger change). Technical Lead to
confirm the approach at plan-mode time, not decided unilaterally here.
Related, deliberately not folded in (rule 9): Bala's separate report that the push "only shows
after opening the app" is not yet independently confirmed as a code defect by anyone — needs a
real reproduction with the app genuinely backgrounded (not just a closed tab) before it becomes
its own finding, or turns out to just be this bug making a real background push easy to miss.
Confirmed-ID: F-236
Confirmed: 12 Sep 2026 (Chief-originated)

### branch-operating-hours-availability-pattern-write-time-guard
Batch: F-211/F-237/F-238 close-out, 13 Sep 2026
Surfaced: 13 Sep 2026, real production incident — an owner tried to book a walk-in guest slot on
"New Japan Badminton Court" for 6 PM and instead saved a 1 PM slot with no error, no warning.
Investigated live against production (real `AvailabilityPattern`/`Branch` reads: the branch's
Branch Settings showed `05:00-23:00, all 7 days`, while its real patterns had a daily `15:00-19:00`
gap and zero Sunday evening inventory), written up and relayed to Bala/Chief for disposition
rather than fixed unilaterally. Chief assigned F-211 and built the fix same session.
Description: `Branch.workingDays`/`workingHoursStart`/`workingHoursEnd` (Branch Settings, purely
descriptive) and `AvailabilityPattern` (the actual source of real bookable inventory) are two
independent data models with nothing cross-checking them at write time — a pattern can silently
drift from what Branch Settings claims, in either direction, with no warning to the owner.
Confirmed-ID: F-211
Confirmed: 13 Sep 2026

### slot-engine-availability-pattern-routes-missing-owner-check
Batch: F-211/F-237/F-238 close-out, 13 Sep 2026
Surfaced: 13 Sep 2026, Chief-assigned same session as [[F-211]]/[[F-238]] — same class of gap as
[[F-223]]/[[F-227]], this route family was missed when `requireOwnerOrInternal` was introduced by
[[F-225]] for the sibling `guest-court-eligibility` route.
Description: `POST`/`PATCH`/`DELETE /resource-pools/:id/availability-patterns[/:patternId]`
(`services/slot-engine/src/index.ts`) composed only `getInternalOrAdminAuth` →
`requireModuleEntitlement` → `requirePoolScope` — no owner check, so a `branch_manager` could
write/delete a branch's guest-scheduling patterns.
Confirmed-ID: F-237
Confirmed: 13 Sep 2026

### admin-v2-dynamic-guest-scheduler-undeferred
Batch: F-211/F-237/F-238 close-out, 13 Sep 2026
Surfaced: 13 Sep 2026, Chief-assigned same session — [[F-220]] §3.4 Dynamic Guest Scheduler,
un-deferred from its 10 Sep 2026 MVP deferral after its absence was confirmed to be the direct
reason [[F-211]]'s drift went unnoticed: this was the only screen ever meant to show
`AvailabilityPattern` rows, and it never actually rendered them.
Description: admin-v2 had a dead `useAvailabilityPatterns` query and zero pattern UI anywhere —
the only way to see or change a pool's real recurring bookable schedule was direct DB access or
the legacy `admin-web` Scheduling screen.
Confirmed-ID: F-238
Confirmed: 13 Sep 2026

### guest-peak-pricing-quote-mismatch
Batch: F-235 production deploy round, 18 Sep 2026
Surfaced: 18 Sep 2026, live during the deploy's own required live-fire verification (Bala's real
booking, real Razorpay charge). Independently verified in code by the Technical Lead thread
before assignment, not taken on the report alone.
Description: `apps/guest-member-pwa/src/components/BranchBooking.tsx`'s `calculatePrice()`
(:328-336) computes the guest-facing quote from `window.price ?? pool.defaultRate` only — zero
awareness of [[F-224]]'s branch-level guest pricing (`Branch.guestStandardRate`/`guestPeakRate`/
`guestPeakWindows`). The server's real charge, `services/slot-engine/src/index.ts`'s
booking-creation `resolvedPrice` (~3156-3163), passes `branchGuestPricing`'s real peak/standard
rates into `resolvePrice` — a completely different pricing input the frontend never sees.
Confirmed live with real money: `BK-243F8F74` (JBC, a 07:00-08:00 AM slot inside the branch's
configured 06:00-09:00 guest-peak window) was quoted ₹400, charged ₹600 — the branch's actual
configured rates, confirmed directly against production `Branch`/`Booking` rows.
Confirmed-ID: F-239
Confirmed: 18 Sep 2026

### booking-receipt-pdf-not-persistently-accessible
Batch: F-235 production deploy round, 18 Sep 2026
Surfaced: 18 Sep 2026, live during the deploy's own live-fire verification. Direct continuation
of [[F-159]] — see that row's 18 Sep 2026 update.
Description: F-235 Slices F/G delivered real PDF receipt generation
(`downloadBookingReceipt`/`downloadCancellationReceipt`, `apps/guest-member-pwa/src/lib/receipt.ts`),
live-fire confirmed working in production — but both are offered only in the moment, on the
Confirmation/Cancel-success screen. Nothing on `BookingHistory.tsx` re-offers either download
later. Deliberately not folded into [[F-159]] nor absorbing it (rule 9): that row is "can a guest
get a receipt at all" (now yes), this one is "can they get it again later" (still no).
Confirmed-ID: F-240
Confirmed: 18 Sep 2026

### cancel-success-zero-refund-copy-misleading
Batch: F-235 production deploy round, 18 Sep 2026
Surfaced: 18 Sep 2026, live during the deploy's own live-fire verification.
Description: `CancelBookingModal.tsx`'s post-cancel success copy reads "Your refund of ₹0 will be
processed under the venue's policy" — technically true (nothing to process) but reads as if an
action is underway on money that was never charged. Confirmed live: a real cancel inside the
no-refund window showed exactly this copy.
Confirmed-ID: F-241
Confirmed: 18 Sep 2026

### dashboard-upcoming-slot-no-pay-now-action
Batch: F-235 production deploy round, 18 Sep 2026
Surfaced: 18 Sep 2026, live during the deploy's own live-fire verification. Independently
verified in code by the Technical Lead thread.
Description: `apps/guest-member-pwa/src/main.tsx`'s upcoming-slots card (:467-498) renders only a
name, a status badge, and a time range — no action buttons of any kind, confirmed by direct read.
A guest who sees a `HELD` (unpaid) booking here has no way to complete payment without navigating
to My Bookings first, unlike `BookingHistory.tsx`'s equivalent card, which has a real Pay Now
link.
Confirmed-ID: F-242
Confirmed: 18 Sep 2026

### cancel-preview-refund-math-shown-for-held-bookings
Batch: F-235 production deploy round, 18 Sep 2026
Surfaced: 18 Sep 2026, live during the deploy's own live-fire verification.
Description: `GET /bookings/:id/cancel-preview` (`services/slot-engine/src/index.ts:4527`)
explicitly allows `HELD` alongside `CONFIRMED` and runs the identical tiered-refund calculation
against `booking.price` regardless of whether any money was ever captured. Confirmed live:
cancelling a real `HELD` booking showed "Original Price: ₹600 / Policy Refund %: 100% /
Calculated Refund: ₹600" for a booking nothing had ever been charged on.
Confirmed-ID: F-243
Confirmed: 18 Sep 2026

### loading-state-loaders-resolve-too-fast
Batch: F-235 production deploy round, 18 Sep 2026
Surfaced: 18 Sep 2026, Bala's own observation of the app's real loading behavior in production.
Description: the shuttlecock-and-racket `LoadingState` component (design brief §0.3) is
request-driven and often resolves in milliseconds on a fast connection/cached session. A
minimum-visible-duration fix was discussed and explicitly not implemented this session: it would
directly reverse §0.3's own stated decision ("request-driven ... never a fixed-duration timer"),
and the loaders most relevant here (tenant-resolve, auth-loading) are driven by
`packages/ui-shared`'s shared `TenantContext.tsx` — a real fix's blast radius includes
`admin-web`, not just `guest-member-pwa`. Needs its own plan-mode pass, not a quick patch.
Confirmed-ID: F-244
Confirmed: 18 Sep 2026

### cancel-no-block-on-past-slot
Batch: F-235 production deploy round, 18 Sep 2026
Surfaced: 18 Sep 2026, live during the deploy's own live-fire verification, Bala's own question
("is there a logic now to disable cancel for past timings"). Independently verified in code by
the Technical Lead thread.
Description: neither `apps/guest-member-pwa/src/components/BookingHistory.tsx:397`'s Cancel Match
button condition (`status === 'CONFIRMED' || status === 'HELD'`, no time check) nor
`POST /bookings/:id/cancel` (`services/slot-engine/src/index.ts:3691` onward) rejects the call
when the slot has already occurred — the server computes `hoursBeforeSlot` purely to select a
refund tier, with no earlier guard for a negative value. A guest (or staff) can "cancel" a
booking whose slot already happened, and it silently succeeds at whatever the lowest refund tier
is, rather than surfacing a distinct "this slot already happened" state.
Confirmed-ID: F-245
Confirmed: 18 Sep 2026

### booking-history-directions-icon-placement-and-visibility
Batch: F-235 production deploy round, 18 Sep 2026
Surfaced: 18 Sep 2026, live during the deploy's own live-fire verification, Bala's own request.
Description: move the Directions icon on `BookingHistory.tsx`'s cards from its current position
(next to the venue-name line) up near the card's main header row, and give it a blink/fade-in-out
animation to draw attention.
Confirmed-ID: F-246
Confirmed: 18 Sep 2026

### dashboard-upcoming-slot-no-directions-link
Batch: F-235 production deploy round, 18 Sep 2026
Surfaced: 18 Sep 2026, live during the deploy's own live-fire verification, Bala's own report.
Description: `apps/guest-member-pwa/src/main.tsx`'s upcoming-slots card has no Directions
link/icon anywhere, unlike `BookingHistory.tsx`'s equivalent card ([[F-190]]).
Confirmed-ID: F-247
Confirmed: 18 Sep 2026

### guest-pwa-header-avatar-no-name-photo-reuse
Batch: F-235 production deploy round, 18 Sep 2026
Surfaced: 18 Sep 2026, live during the deploy's own live-fire verification, Bala's own
observation comparing against admin-v2's real avatar.
Description: `apps/guest-member-pwa/src/components/Shell.tsx:52`'s account trigger always renders
a static generic `<UserIcon>`, never the user's name/initials or photo — unlike `admin-v2`'s
`AppShell.tsx`, which already has real Google name/photo-with-initials-fallback logic ([[F-219]],
already built and proven). Should reuse that existing chain, not reinvent it.
Confirmed-ID: F-248
Confirmed: 18 Sep 2026

### directions-icon-dark-mode-contrast-below-wcag-aa
Batch: F-240-248 batch, 18 Sep 2026
Surfaced: 18 Sep 2026, live during F-246's own dark-mode verification pass, described (not
self-numbered) in the implementation report per rule 9 and this file's own gate.
Description: `BookingHistory.tsx`'s Directions icon (and potentially other non-text UI uses of
`--color-accent-700`) measures ~2.9:1 contrast against the dark-mode background, below WCAG AA's
3:1 minimum for non-text UI. Pre-existing token choice, not a regression introduced by F-246 (which
only repositioned the icon). `--color-accent-700` is a shared token with a wider blast radius than
this one icon.
Confirmed-ID: F-249
Confirmed: 18 Sep 2026

### guest-occupancy-dashboard-inventory-admin-v2
Batch: F-250 (Chief-planned, direct — not implementer-surfaced)
Surfaced: 18 Sep 2026
Description: Two admin-v2 nav destinations were unbuilt: `/dashboard` (LandingPage.tsx, a pure
"you're authenticated" placeholder with its own code comment marking occupancy/KPI data as
out-of-scope for 0.3) and `/inventory` (a generic StubScreen whose own placeholder copy — "Stock
and equipment tracked per branch" — is misleading; confirmed by reading the real reference mockup
that the intended screen is a Court×Hour guest-slot view, not physical stock). Scoped directly with
Bala across three rounds of clarification: (1) Dashboard = Guest Occupancy only (4-metric row,
slot monitor, live court allocation), member occupancy explicitly out of scope; (2) Inventory =
a visual grid that, on tap, drops straight into the already-shipped F-229 walk-in booking flow
(ReservationsPanel.tsx — phone lookup, slot pick, price, cash/Razorpay-link/UPI-QR payment) in one
continuous motion, creating a one-off AvailabilityWindow first only when the tapped cell has no
window yet (existing route, `POST /resource-pools/:id/availability-windows`, no new backend
route needed); (3) explicitly NOT a reuse of F-238's Daily/Weekly recurring-pattern Guest
Scheduler, and explicitly not a standalone "publish without a guest attached" action — confirmed
distinct from F-238 by design, not overlapping (rule 9 disposition recorded in the plan doc). Two
things flagged for the record but deliberately out of scope: whether the standalone Reservations
tab becomes redundant once this ships (Bala's own call, post-delivery) and Inventory's future
role as a cross-module business view once the Member module exists (not designed now). One
adjacent gap surfaced during investigation, kept as its own concern per rule 9, not fixed here:
`POST .../availability-windows` has no owner check (same class as F-223/F-237). Full plan:
`claude/chief-plan-f250-guest-occupancy-dashboard-inventory.md`. Handover:
`claude/claude-code-handover-f250-guest-occupancy-dashboard-inventory.md`.
Confirmed-ID: F-250
Confirmed: 18 Sep 2026

### identity-auth-refresh-cookie-no-domain-crossapp-localhost-collision
Batch: F-251 (surfaced during F-250 manual verification, Bala, not implementer-surfaced)
Surfaced: 19 Sep 2026
Description: identity-auth's refresh-token cookie (`services/identity-auth/src/index.ts:588-593`,
`:791-796`, `:861-866`, `:1290-1295`, all four identical) has no `domain` attribute, making it
host-only for the literal string `localhost`. Since browsers don't scope cookies by port, a
refresh cookie set by guest-member-pwa (`localhost:8080`) is sent along with admin-v2's dev
server (`localhost:5175`) too — admin-v2's silent-refresh-on-boot (`AdminAuthContext.tsx:59-72`)
then silently authenticates as whatever guest identity's cookie happens to be sitting in the
shared browser jar. Real evidence: an admin-v2 session was confirmed live-authenticated as a
zero-role GUEST user (`8702c07a-7689-41fd-917c-ce7b23441831`), created weeks earlier via
dev-mode's fixed-OTP guest self-registration, producing silent 403s on every tenant-scoped call
and the "unexpected error" banner with an empty branch selector on `/dashboard`. **Confirmed
local-dev-only, not a production exposure**: `deploy/gcp-vm/Caddyfile` serves admin-v2 on its own
real hostname (`admin.elitecourts.duckdns.org`, distinct from the guest domain), and a
domain-less cookie is host-only, so this specific collision cannot occur across the deployed
HTTPS domains. Re-verified live against the real deployed hosts (not just the repo file):
`admin.elitecourts.duckdns.org`, `jbc.elitecourts.duckdns.org`, and
`courtowner1.elitecourts.duckdns.org` all resolve as genuinely distinct real hostnames, and
`POST /api/identity/auth/admin/google/verify` on the admin host correctly 403'd (dev-login
disabled in prod, confirming that separate documented fact too). One residual gap: this rests on
live behavioral evidence, not an SSH-confirmed read of the Caddyfile actually running on the VM
(no SSH access in this session) — CLAUDE.md's own standing warning is that VM config can drift
from the repo.
Confirmed-ID: F-251
Confirmed: 19 Sep 2026

### inventory-grid-no-past-time-visual-signal
Batch: F-252 (surfaced during F-250 manual verification, Bala, not implementer-surfaced)
Surfaced: 19 Sep 2026
Description: Guest Slot Inventory's Court×Hour grid renders already-elapsed time slots
identically to genuine future vacant ones — confirmed live at ~15:50 UTC, 6:00 AM–2:00 PM on
today's date all showed green "Open" buttons with no visual distinction. Root cause: neither
`computeBranchGuestDay` nor the `guest-inventory-grid` route (`services/slot-engine/src/index.ts:1032`,
`:1222`) compares a window's time against `now` — only the Dashboard's separate slot-monitor does
that comparison (`now < window.endTime`, confirmed present there, confirmed absent in the grid
route). Not silently broken: tapping a past cell correctly hits `useAvailability`'s existing
exclusion and shows "No open slots" — but the grid gives no warning before the tap, a real
dead-end on the exact fast-decision workflow this screen exists for.
Confirmed-ID: F-252
Confirmed: 19 Sep 2026

### admin-v2-no-calendar-date-picker-component
Batch: F-253 (surfaced during F-250 manual verification, Bala, not implementer-surfaced)
Surfaced: 19 Sep 2026
Description: No calendar-only date picker exists anywhere in admin-v2 — pre-existing gap, not
introduced by F-250. Every date field (`GuestSlotInventory.tsx:179`, `WalkInBookingFlow.tsx:388`,
pre-existing `SpecialHours.tsx:290`) is a bare native `<input type="date">`; `min={todayIsoDate()}`
blocks the picker UI from offering past dates but doesn't reliably block manual typing of one.
Confirmed via a repo-wide search: no calendar-picker component exists anywhere in the codebase —
every "Calendar" hit is the lucide icon only.
Confirmed-ID: F-253
Confirmed: 19 Sep 2026

### guest-occupancy-dashboard-slot-monitor-active-flag-misleading
Batch: F-254 (surfaced during F-250 manual verification, Bala, not implementer-surfaced)
Surfaced: 19 Sep 2026
Description: Guest Occupancy Dashboard's Upcoming Guest Slot Monitor mislabels slot state —
confirmed live at 16:11 UTC: the 4-5 PM window (genuinely in progress) and 5-6 PM window (49
minutes from starting) both showed "Active" identically, because `active: now < window.endTime`
(`services/slot-engine/src/index.ts:1182`) never checks `window.startTime <= now` — only whether
the window has ended, not whether it's started. Same root gap as F-252 (Inventory grid), different
route (`computeBranchGuestDay`'s `slotMonitor` mapping, Dashboard-facing, not the grid), so tracked
separately rather than folded in. Compounding effect: already-closed windows still display their
`bookedCount`/capacity as "X/4 Vacant" (the `slotMonitor` filter excludes only `memberBlocked`
windows, never past ones), presenting dead vacancy as if it were still actionable.
Confirmed-ID: F-254
Confirmed: 19 Sep 2026

### guest-occupancy-dashboard-live-allocation-no-timestamp-and-layout-order
Batch: F-255 (surfaced during F-250 manual verification, Bala, not implementer-surfaced)
Surfaced: 19 Sep 2026
Description: Guest Occupancy Dashboard's Live Guest Allocation card reads as an orphaned
afterthought — two compounding issues, both confirmed. (1) No timestamp anywhere on the card —
confirmed by reading `GuestOccupancyDashboard.tsx`, zero "as of" text, unlike the adjacent Slot
Monitor's explicit per-row time ranges, so a viewer has no way to tell how current the
"Reserved"/"Open"/"Occupied (Member)" per-court status is. (2) Real layout deviation from the
approved reference mockup: the mockup placed Slot Monitor and Live Allocation side-by-side
(2-column/1-column split), but the actual implementation stacks them vertically with Live
Allocation last, confirmed directly in the component — both are separate full-width blocks in
sequence, not a side-by-side pair. This layout deviation is very likely the direct cause of the
"orphan" feeling flagged during manual review.
Confirmed-ID: F-255
Confirmed: 19 Sep 2026

### inventory-mobile-grid-overlap-column-cutoff
Batch: F-256 (surfaced during Chief's screenshot UX review, not implementer-surfaced)
Surfaced: 19 Sep 2026
Description: Guest Slot Inventory's mobile grid is close to unusable, confirmed against a real
390×844 screenshot. The Branch/Date row visibly collides — "Japan Badminton Court, Coimbatore"
runs into the date field, clipping the date value down to a single visible digit. Only ~2.5 of 4
court columns fit in the viewport, with no scroll affordance of any kind (no fade edge, no scroll
indicator, no sticky date/time column) to signal more courts exist off-screen. This is the primary
target device for the screen's actual use case (an admin on the phone with a guest, deciding in
real time), so it's more than cosmetic.
Confirmed-ID: F-256
Confirmed: 19 Sep 2026

### walkinbookingflow-duplicated-modal-header
Batch: F-257 (surfaced during Chief's screenshot UX review, not implementer-surfaced)
Surfaced: 19 Sep 2026
Description: The walk-in booking modal (`WalkInBookingFlow`, opened from the Inventory grid) shows
a duplicated header on both desktop and mobile — confirmed in real screenshots. "New walk-in
booking" appears as the dialog's own title bar (with the close ×), then again immediately below as
a bold heading inside the card content, with an effectively repeated subtitle. Reads as two nested
dialogs stacked on top of each other every time the flow opens. Likely a composition mismatch:
`WalkInBookingFlow` kept its own header when extracted as a standalone component (F-250), and the
generic modal wrapper around it also renders a title bar.
Confirmed-ID: F-257
Confirmed: 19 Sep 2026

### dashboard-this-month-tab-revenue-and-demand
Batch: F-258 (Business Discovery Checklist written first, not implementer-surfaced)
Surfaced: 19 Sep 2026
Description: Dashboard is real-time/today-only by design (F-250 scope); Bala wants a "This Month"
tab showing total fee collection and demand analytics (by hour, by day). New business idea, not
yet built — Business Discovery Checklist completed (`claude/discovery-f258-dashboard-this-month-tab.md`).
Phased: Phase 1 (real monthly totals, needs `guest-ledger` extended with a date-range param —
confirmed today it supports only `status`/`limit`) buildable now; Phase 2 (demand-by-hour/day)
built as an honest empty-state shell ("Not enough bookings yet to show a reliable pattern"), gated
on ≥30 bookings/month to unlock the section and ≥3 bookings/cell to color an individual cell — both
thresholds confirmed by Bala, arbitrary-but-reasoned defaults worth revisiting once real customer
volume exists. Reuses `Tabs` (proven on `LedgerScreen`) for the Today/This Month split inside
`/dashboard` — not a new nav destination.
Confirmed-ID: F-258
Confirmed: 19 Sep 2026

### bookings-manual-no-past-date-check
Batch: F-258 Phase 1 verification (surfaced while seeding live-fire test data, not implementer-surfaced)
Surfaced: 20 Sep 2026
Description: `POST /bookings/manual`/`POST /bookings/negotiated` (`services/slot-engine/src/index.ts`,
~3900-3990) has no check against `window.startTime < now` — capacity, double-booking, and
blocked-window checks all exist, date sanity does not. Confirmed live: a real CONFIRMED booking was
created 3 weeks in the past on scratch tenant `11111111-...`/branch `22222222-...` (synthetic
fixture data, no live-customer impact). Asymmetric with `POST /bookings/:id/cancel`, which correctly
rejects touching an already-elapsed slot (`SLOT_ALREADY_ENDED`). Independently re-verified by Chief
directly against the code (the `/bookings/negotiated` transaction, ~line 3900-3990) before
confirming.
Confirmed-ID: F-259
Confirmed: 20 Sep 2026

### vm-image-retention-policy-f214-supersede
Batch: Post-F-088 disk-pressure pattern, first informally named "F-214" during Batch 60 (production deploy #4), never committed to the register (Chief-caught during PR #53 review)
Surfaced: 13 Sep 2026
Description: `promote.sh` pulls a full new 7-image set on every promotion without pruning old ones —
real, recurring disk pressure, no automated retention policy decided. Confirmed via direct `grep`
of `docs/findings_register.md` that no `F-214` row exists anywhere — every prior "F-214" reference
(4 occurrences, all in `docs/plans/batch-log.md` prose) was informal, never a committed register
row. This entry consolidates those references under `F-260` rather than `F-214`, since `F-214`
would now sit badly out of numeric sequence relative to real committed IDs that landed in between.
Three one-off prunes done to date (F-206's close-out, Batch 61 post-deploy-#4, and the F-088 Batch
64 post-deploy prune) — each real, each reclaiming real disk, but none constitutes an actual
retention policy.
Confirmed-ID: F-260
Confirmed: 20 Sep 2026

### pattern-deletion-no-window-reconciliation
Batch: Post-F-088 functional testing on real production (`claude/functional-testing-post-f088-observations.md`, Observations 1-3 folded, Chief-confirmed via PR #53 review)
Surfaced: 20 Sep 2026
Description: `ensureAvailabilityWindowsForDate` (`services/slot-engine/src/availabilityGeneration.ts`)
is lazy, additive, and never retroactive — it never reconciles or removes windows already
generated when the pattern that produced them is later edited or deleted, since
`AvailabilityWindow.generatedFromPatternId` is a bare `String?` with no relation or cascade
(confirmed directly against the real schema, independently spot-checked by Chief). Reproduced
three times across two real pools during functional testing: a deleted/replaced pattern's
already-generated windows for any previously-queried date kept showing as real bookable slots,
disagreeing with the new/absent pattern, until manually cleared. Zero real bookings were lost or
corrupted across all three reproductions.
Confirmed-ID: F-261
Confirmed: 20 Sep 2026

### live-guest-allocation-open-vs-unconfigured-ambiguity
Batch: Post-F-088 functional testing on real production (Observation 4, Chief-confirmed via PR #53 review)
Surfaced: 20 Sep 2026
Description: The `guest-occupancy-dashboard` route's `liveAllocation` computation
(`services/slot-engine/src/index.ts`) lists every real `Resource` in a pool regardless of whether
any window/pattern exists, and defaults to `'open'` status when no window covers the current
instant — identical to a genuinely vacant scheduled window. Confirmed by code read: an admin
cannot tell "no guest slot configured right now" from "a real vacant slot right now" from this
card alone.
Confirmed-ID: F-262
Confirmed: 20 Sep 2026

### pooled-court-assignment-cosmetic-fallback-mismatch
Batch: Post-F-088 functional testing on real production, confirmed live with a real booking (Observation 5, Chief-confirmed via PR #53 review)
Surfaced: 20 Sep 2026
Description: `assignPooledCourt` (`services/slot-engine/src/index.ts:116-147`, F-205) only performs
real per-court assignment when a pool's registered `Resource` count exactly equals its configured
`capacity`; otherwise it silently falls back to F-186's cosmetic `1..capacity` index with
`resourceId: null`. Confirmed live on "JBC - New Japan Badminton Court"'s real pool (3 real
courts, `capacity: 4`): two real test bookings both recorded `resourceId: null,
courtSlotIndex: 1` — the guest's confirmation showed "Court 1" with no tie to any actual physical
court, and the admin Inventory grid correctly (given the fallback) rendered the booking across all
three real court columns simultaneously. Same class as F-100 — a numeric setting (`capacity`)
silently disagreeing with reality (real court count).
Confirmed-ID: F-263
Confirmed: 20 Sep 2026

### inventory-grid-desktop-header-not-sticky
Batch: Post-F-088 functional testing on real production (Observation 6, Chief-confirmed via PR #53 review)
Surfaced: 20 Sep 2026
Description: On the Guest Slot Inventory screen (desktop), the court column headers scroll away
with the grid once time rows exceed the viewport. Same class as F-256's mobile sticky-time-column
treatment, just not yet applied to the desktop header row.
Confirmed-ID: F-264
Confirmed: 20 Sep 2026

### date-picker-calendar-icon-invisible-light-mode
Batch: Post-F-088 functional testing on real production (Observation 7, Chief-confirmed via PR #53 review)
Surfaced: 20 Sep 2026
Description: The native `<input type="date">` field's browser-drawn calendar icon is visible in
dark mode but disappears against the light-mode background on the Guest Slot Inventory screen.
Same class as F-249's dark-mode contrast issue, inverse theme.
Confirmed-ID: F-265
Confirmed: 20 Sep 2026

### guest-booking-no-peak-standard-rate-differentiator
Batch: Post-F-088 functional testing on real production, confirmed by code read (Observation 9, Chief-confirmed via PR #53 review)
Surfaced: 20 Sep 2026
Description: `apps/guest-member-pwa/src/components/BranchBooking.tsx:700-702` labels the
guest-facing price purely from `pricingMode` (`FLAT` vs `PER_PERSON`) — a different axis from rate
source (Peak/Standard/window-override), which is resolved server-side
(`resolveGuestBlanketRate`/`resolvePrice`) but never returned to the frontend at all. The screen
shows identical "Flat booking rate" copy whether a guest is charged the real peak rate or the real
standard rate. The amount charged is confirmed correct in both cases — a pricing-transparency gap,
not a charging bug — but the same trust-erosion shape as F-239 was, milder.
Confirmed-ID: F-266
Confirmed: 20 Sep 2026

### guest-scheduler-configured-slots-missing-ampm
Batch: Post-F-088 functional testing on real production (Observation 10, Chief-confirmed via PR #53 review)
Surfaced: 20 Sep 2026
Description: The Guest Scheduler's "Configured Slots" list shows pattern times as bare 24-hour
values (e.g. "06:00 - 09:00") with no AM/PM suffix, inconsistent with the rest of admin-v2's
12-hour formatting (`formatHourLabel`/`formatSlotLabel`).
Confirmed-ID: F-267
Confirmed: 20 Sep 2026

### overlapping-availability-patterns-no-validation
Batch: Post-F-088 functional testing on real production, confirmed via code trace and live reproduction (Observation 11, Chief-confirmed via PR #53 review)
Surfaced: 20 Sep 2026
Description: `POST .../availability-patterns` (`services/slot-engine/src/index.ts:2385`) only
validates a new pattern against the branch's own working hours (`validatePatternAgainstBranchHours`,
F-211) — no check against other already-active patterns on the same pool/days exists. Traced the
real consequence through `ensureAvailabilityWindowsForDate`: when two active patterns overlap, the
earlier-created one silently wins the overlapping hours via the window-creation step's exact-match
dedup, with no error and nothing surfaced to the admin indicating which pattern's capacity/pricing
actually applies. Reproduced live on a real pool with two real overlapping patterns
(`06:00-09:00` and `06:00-22:00`).
Confirmed-ID: F-268
Confirmed: 20 Sep 2026

### guest-inventory-grid-pooled-all-columns-booked-structural
Batch: F-263 implementation, surfaced during investigation and independently confirmed by Chief
Surfaced: 20 Sep 2026
Description: The Guest Slot Inventory grid's "booked across all columns" rendering for a POOLED
pool is structural, not caused by F-263's cosmetic-fallback path: `buildCandidatesFromDefinition`
(`services/slot-engine/src/availabilityGeneration.ts:146-148`) generates exactly one shared
`AvailabilityWindow` per time-slot with `resourceId: null` for every POOLED pool, regardless of
allocation mode or whether F-205's real per-court assignment succeeds. `guest-inventory-grid`'s
cell logic (`services/slot-engine/src/index.ts:1381-1445`) matches that one shared window against
every resource column and marks a cell booked purely from `window.guestBookings.length > 0`, never
inspecting the individual booking's own `resourceId`. Confirmed this renders every POOLED booking
across all of a pool's columns, capacity-matched or not — independent of F-263's fix.
Confirmed-ID: F-269
Confirmed: 20 Sep 2026

### admin-v2-resolve-guest-rate-client-side-drift
Batch: F-266 implementation, surfaced during investigation and independently confirmed by Chief
Surfaced: 20 Sep 2026
Description: admin-v2's `resolveGuestRate`
(`apps/admin-v2/src/screens/guestManagement/reservationHelpers.ts`) is a pure client-side
re-derivation of `resolveGuestBlanketRate`'s exact precedence (window override → peak → standard →
default), reading `branch.guestStandardRate/guestPeakRate/guestPeakWindows` and `pool.defaultRate`
independently rather than consuming the server's already-resolved value. F-266 gave the server-side
source of truth a real `rateSource` field on `GET /resource-pools/:id/availability` that admin-v2
could consume instead, but admin-v2 was left untouched (out of scope for that fix) — it still
recomputes the same precedence a second, independently-drifting time.
Confirmed-ID: F-270
Confirmed: 20 Sep 2026

### av2-shell-overflow-x-hidden-breaks-topbar-sticky
Batch: F-264 implementation, surfaced during investigation and independently confirmed by Chief
Surfaced: 20 Sep 2026
Description: `.av2-topbar`'s `position: sticky` doesn't actually work anywhere in admin-v2. Root
cause: `.av2-shell`'s `overflow-x: hidden` (a defensive backstop added for an unrelated earlier
bug — an unguarded grid child taking the page sideways) forces `.av2-shell`'s own `overflow-y` to
compute to `auto` per the CSS Overflow spec, making it the nearest scroll-container ancestor for
`.av2-topbar`'s sticky positioning — but nothing actually scrolls `.av2-shell` internally (it just
grows past `100vh`; the real page scrolls at the document level instead), so the topbar's sticky
position never engages. Confirmed via real DOM inspection: `.av2-topbar`'s bounding rect showed
`top: -370px` after scrolling, proving it doesn't stick.
Confirmed-ID: F-271
Confirmed: 20 Sep 2026

### guest-inventory-empty-cell-eager-window-creation
Batch: F-272/F-273/segments/cell-grouping (Guest Slot Inventory), 20 Sep 2026
Surfaced: 20 Sep 2026, live-reported by Bala; Chief Architect thread handover named F-272/F-273
directly alongside two non-ID UI changes (segmented time picker, cell-state grouping) on the same
screen.
Honest note: F-272 was named directly in the Chief handover itself, before this pending-findings
entry existed — same pattern as F-195/F-203/F-196/F-197/F-204/F-228/F-229 above. This entry and
the accompanying register row are the relay, written at implementation close-out, not a silent
backfill.
Description: `GuestSlotInventory.tsx`'s `handleCellClick` `'empty'` branch eagerly created a real
`AvailabilityWindow` row via `POST /resource-pools/:id/availability-windows` on tap, before any
booking existed. Closing `WalkInBookingFlow` without completing a booking only cleared local React
state, leaving the window orphaned — the slot permanently read `guest-vacant` ("Open") instead of
reverting to `empty` ("+"), with no `DELETE` route to clean it up.
Confirmed-ID: F-272
Confirmed: 20 Sep 2026

### guest-inventory-member-blocked-silent-no-op
Batch: F-272/F-273/segments/cell-grouping (Guest Slot Inventory), 20 Sep 2026
Surfaced: 20 Sep 2026, same Chief Architect handover as F-272.
Honest note: same as F-272 above — named directly in the Chief handover before this entry existed.
Description: tapping a `member-blocked` Inventory cell was a silent no-op with no feedback to the
admin. Copy/toast addition only, not tied to the Member module (F-207+, not yet built).
Confirmed-ID: F-273
Confirmed: 20 Sep 2026

### f207-guest-member-contract-unification
Batch: F-207.1 / F-207.2 / F-207.3, one session, 21 Sep 2026
Surfaced: this session, Chief Architect handover kickoff for F-207.1 ("F-207.1 implementation —
schema date-bounding + renewal"), continued directly into F-207.2 and F-207.3 handovers.
Honest note: named directly in the Chief handover before this pending-findings entry existed, same
pattern as F-195/F-203/F-196/F-197/F-204/F-228/F-229/F-272/F-273 above — this entry and the
register row are the relay, written at close-out, not a silent backfill.
Description: three sub-slices, all merged this session. **7.1** — `AvailabilityPattern`/
`MemberGroupAssignment` gain `startDate`/`endDate` (server-computed, never a direct write target)
and a `/renew` endpoint each, asymmetric auth confirmed correct (pattern renewal owner-only,
assignment renewal not). **7.2** — the highest-risk sub-slice: an active `MemberGroupAssignment`
now excludes its exact resourcePoolId/day/time from guest bookability, in both `windowBookable`
(display) and `POST /bookings` (write, new `409 MEMBER_SLOT_RESERVED`), gated on
`MEMBER_MANAGEMENT` actually being ACTIVE; `ensureTodayMemberBooking` gained a defensive capacity
guard; a one-time relocate/cancel sweep runs synchronously on `POST /member-group-assignments`,
relocating a single-window CONFIRMED booking to a sibling POOLED pool via a row UPDATE (price and
`PaymentIntent` linkage untouched) or cancelling with a forced 100% refund when no target exists.
**7.3** — admin-web's "Assign Member to Recurring Slot" panel (the only real caller of
`POST /member-group-assignments`) gained a cheap pre-hoc collision count and a post-hoc results
display, surfacing `collisionSweep.failed` — previously returned by the API and silently discarded
by every caller — distinctly rather than absorbed into a generic success message.
Confirmed-ID: F-207
Confirmed: 21 Sep 2026

### refunds-override-and-refunds-missing-branch-scope
Batch: F-274, surfaced during F-207.2's design investigation, 21 Sep 2026
Surfaced: this session, Chief Architect handover "F-274 (implement) + F-275 (investigate + plan)".
Honest note: named directly in the Chief handover before this pending-findings entry existed, same
pattern as the entries above.
Description: `POST /refunds/override` and `POST /refunds` (`services/payment/src/index.ts`) both
checked only for any `owner`/`branch_manager:*` role claim, with no comparison against the target
booking's real `branchId` — one root defect in two places, the same IDOR class F-071 fixed for
slot-engine's booking-scoped routes. `/refunds/override`'s only real caller (admin-web's
`RefundsPage`) already goes through the branch-filtered `GET /bookings/admin`, so nothing relied on
the missing check; `/refunds` has no real production caller today, only its own regression test.
Confirmed-ID: F-274
Confirmed: 21 Sep 2026

### system-forced-full-refund-cancel-path
Batch: F-275, same session as F-274, 21 Sep 2026
Surfaced: this session, same Chief Architect handover as F-274.
Honest note: named directly in the Chief handover before this pending-findings entry existed, same
pattern as the entries above.
Description: neither `POST /refunds` (refunds whatever `booking.refundAmount` the cancellation
tiering computed) nor `POST /refunds/override` (human-only: JWT-derived `adminId`, requires a
typed `reason`, discretionary amount) gave F-207.2's relocate/cancel sweep what it needed — an
automated, system-callable cancel-and-refund forcing 100% regardless of the pool's
`cancellationPolicyJson`, with no human in the loop. `POST /bookings/:id/cancel` gained a
`forceFullRefund` flag (internal-key-only, rejected outright for a JWT caller) that skips tiering
and sets `refundAmount` to the full `booking.price` — confirmed via live query that `booking.price`
always equals what the captured `PaymentIntent` actually charged, across every booking-creation
path.
Confirmed-ID: F-275
Confirmed: 21 Sep 2026

### groups-list-owner-cross-tenant-leak
Batch: F-133 Slice E, surfaced during its own dev-stack verification, 22 Sep 2026
Surfaced: this session, in Claude Code's Slice E evidence report to Chief, described (not numbered)
pending confirmation.
Honest note: named directly in the Chief Architect thread's own reply assigning the ID before this
pending-findings entry existed, same pattern as the F-274/F-275 entries above.
Description: `GET /groups` (`services/slot-engine/src/index.ts`, ~line 5489) had no tenant scoping
for an `owner`-role caller — `scopedPoolIds` stayed `undefined` on that path, so the query fell
through to an unfiltered `prisma.group.findMany({})`, returning every tenant's batches to any
tenant's owner. Live on `main` since PR #74 (F-133 Slice C). Confirmed live via a real
JBC-authenticated request returning a courtowner1 batch, found while building the structurally
identical `GET /groups/expiring-renewals`, which had the same gap and was fixed within the same
slice first.
Confirmed-ID: F-277
Confirmed: 22 Sep 2026

### createbatch-select-overflow-minwidth
Batch: F-133 mobile-UX observation round, 22 Sep 2026
Surfaced: this session, Claude Code's real mobile-viewport (375px) verification of admin-v2's
Create Batch form, reported to Chief.
Honest note: named directly in the Chief Architect thread's "Slice 1: Create Batch form fixes"
handover before this pending-findings entry existed, same pattern as the F-274/F-275/F-277
entries above.
Description: `Select.tsx`'s wrapper `<div>` (`display:flex`) and the native `<select>`
(`flex:1`) both lacked `minWidth: 0` -- a grid track's own `minmax(0, 1fr)` only bounds the cell,
not a flex child's intrinsic content width, so a long pool name overflowed off the visible
viewport on mobile instead of truncating. Confirmed live via a real 375px screenshot showing the
Court/Pool field running off-screen.
Confirmed-ID: F-280
Confirmed: 22 Sep 2026

### createbatch-no-rate-visibility-opaque-400
Batch: F-133 mobile-UX observation round, 22 Sep 2026
Surfaced: this session, Claude Code's real mobile-viewport verification of admin-v2's Create
Batch form, reported to Chief.
Honest note: named directly in the Chief Architect thread's "Slice 1: Create Batch form fixes"
handover before this pending-findings entry existed, same pattern as the entries above.
Description: `CreateBatchForm.tsx` had zero visibility into the tenant's actual
`memberPeakDefaultRate`/`memberNonPeakDefaultRate` -- no fetch of them anywhere in the file.
`rateError` only validated the shape of a typed `customRate`, never whether a rate was resolvable
at all. On JBC's real production tenant both defaults are `null` (confirmed live during the
observation round), so toggling Peak/Non-Peak with no Custom Rate silently passed `canSubmit` and
failed only server-side with an opaque 400. The live blocker of the four.
Confirmed-ID: F-281
Confirmed: 22 Sep 2026

### createbatch-pool-label-redundant-branch-name
Batch: F-133 mobile-UX observation round, 22 Sep 2026
Surfaced: this session, Claude Code's real mobile-viewport verification of admin-v2's Create
Batch form, reported to Chief.
Honest note: named directly in the Chief Architect thread's "Slice 1: Create Batch form fixes"
handover before this pending-findings entry existed, same pattern as the entries above.
Description: the Court/Pool `<option>` labels showed the pool's full name, redundantly repeating
its own branch's name (e.g. "Japan Badminton Court, Coimbatore - Main Courts" under branch "Japan
Badminton Court, Coimbatore"). Chief's decision, recorded: a batch is pool-scoped, not
court-scoped (POOLED allocation model) -- shorten the displayed label, don't redesign what a
batch attaches to.
Confirmed-ID: F-282
Confirmed: 22 Sep 2026

### createbatch-days-default-none-selected
Batch: F-133 mobile-UX observation round, 22 Sep 2026
Surfaced: this session, Claude Code's real mobile-viewport verification of admin-v2's Create
Batch form, reported to Chief.
Honest note: named directly in the Chief Architect thread's "Slice 1: Create Batch form fixes"
handover before this pending-findings entry existed, same pattern as the entries above.
Description: `CreateBatchForm.tsx`'s `days` state defaulted to `[]` (nothing selected) rather
than the common Mon-Sat case, requiring the admin to tap all seven days individually for a
typical batch.
Confirmed-ID: F-283
Confirmed: 22 Sep 2026

### accountsheet-type-mislabeled-roles-fallback
Batch: post-deploy observation round following the F-133/F-277 GCP promotion, 22 Sep 2026
Surfaced: this session, Claude Code's real production investigation of a user-reported "Account
type" display, reported to Chief.
Honest note: named directly in the Chief Architect thread's own reply assigning the ID (as
"F-278 — assigned, Open") before this pending-findings entry existed, same pattern as the
F-274/F-275/F-277/F-280-283 entries above.
Description: `apps/guest-member-pwa/src/components/ui/AccountSheet.tsx`'s "Account type" row
rendered `{user?.roles?.[0] || 'member'}` -- `roles` is the admin-role array
(`owner`/`branch_manager:*`), always empty for a consumer-facing guest or member, since that's
not where their real `userType` lives. Every ordinary guest therefore saw the literal fallback
string "member" regardless of their actual type. Confirmed against real production data:
`sviji3584@gmail.com` was genuinely `userType: "GUEST"`, UI showed "member" anyway.
Confirmed-ID: F-278
Confirmed: 22 Sep 2026

### welcome-heading-no-user-personalization
Batch: "Slice 2: guest-member-pwa quick display fixes" handover, 22 Sep 2026
Surfaced: this session, Claude Code's real mobile-UX observation round, reported to Chief.
Honest note: named directly in the Chief Architect thread's "Slice 2" handover before this
pending-findings entry existed, same pattern as the entries above.
Description: `apps/guest-member-pwa/src/main.tsx`'s "Welcome back to {tenant}" heading never read
anything about the signed-in user, despite `user.displayName` already being on the decoded token
(carried through every session-issuing path in `identity-auth`) and `AccountSheet.tsx` already
establishing the real fallback-chain precedent for handling it being unset.
Confirmed-ID: F-285
Confirmed: 22 Sep 2026

### courtbooking-dead-code-superseded-by-branchbooking
Batch: F-133 mobile-UX observation round follow-on, surfaced during Slice 3's F-284 implementation
Surfaced: this session, Claude Code's real evidence-gathering for F-284 (confirmed via a real
import-search that `CourtBooking.tsx` has zero real importers anywhere in the app), reported to
Chief.
Honest note: named directly in the Chief Architect thread's own reply assigning the ID before this
pending-findings entry existed, same pattern as the entries above.
Description: `apps/guest-member-pwa/src/components/CourtBooking.tsx` is dead code --
`BranchBooking.tsx`'s own comments confirm it's "a PORT, not a rewrite" of `CourtBooking.tsx`'s
real booking engine, and no real `import ... from '...CourtBooking'` exists anywhere else in the
app (confirmed via grep, only comment references remain). Not fixed here -- flagged as a real
finding rather than deleted inline, since deleting a file wasn't in scope for F-284's own fix.
Confirmed-ID: F-289
Confirmed: 22 Sep 2026

### refresh-token-rotation-two-tab-race
Batch: Slice 4
Surfaced: this session, real reported symptom relayed by Bala (two tabs, one bounced to
"Authorization token expired" while the other stayed logged in), root-caused by Claude Code
against real current `identity-auth` code before any plan was written.
Honest note: named directly in the Chief Architect thread's own handover message assigning the ID
before this pending-findings entry existed, same pattern as the entries above.
Description: `POST /auth/refresh` rotated the refresh token strictly single-use with no grace
period, while the `refresh_token` cookie is shared live across every tab on the origin and each
tab runs its own independent 14-minute refresh timer -- two tabs' timers landing within
milliseconds of each other raced, one rotating the token out from under the other's already-in-
flight request.
Confirmed-ID: F-287
Confirmed: 23 Sep 2026

### walkin-band-tabs-flash-unavailable-during-load
Batch: post-deploy observation round
Surfaced: this session, real Bala production report (a successful guest booking followed by the
walk-in screen appearing to show no Morning/Afternoon slots for that same pool); a real data gap
was ruled out first via a live, unbooked-window check before Claude Code root-caused it in code.
Honest note: named directly in the Chief Architect thread's own handover message assigning the ID
before this pending-findings entry existed, same pattern as the entries above.
Description: `WalkInBookingFlow.tsx`'s Morning/Afternoon/Evening tab dim/disable state was derived
purely from `bandSet` (real slot data) with zero awareness of `availability.isLoading` --
switching to a not-yet-fetched date/pool briefly returns `data: undefined`, so every band tab
flashed "unavailable" during the real network fetch window, indistinguishable from a genuine
no-slots day.
Confirmed-ID: F-288
Confirmed: 23 Sep 2026

### group-noshow-guest-release
Batch: post-F-133 kickoff
Surfaced: 21 Sep 2026, discovery-grounded (`claude/chief-discovery-f276-group-noshow-guest-
release.md`), blocked on F-133 landing; F-133 confirmed merged and this session re-confirmed the
dependency genuinely clear before kickoff.
Honest note: named directly in the Chief Architect thread's own discovery doc/handover before this
pending-findings entry existed, same pattern as the entries above.
Description: once a member batch's real attendance cutoff passed with zero confirmed members,
nothing let an admin place a guest into the freed court -- `collidesWithMemberAssignment` is
schedule-only and blocks guest booking into a member-slot window regardless of real attendance,
confirmed genuinely unbuilt via a direct exclusion-logic read before this session's plan was
written.
Confirmed-ID: F-276
Confirmed: 23 Sep 2026

### negotiated-booking-no-server-side-member-collision-check
Batch: surfaced during F-276's Section C investigation
Surfaced: 23 Sep 2026, Claude Code's real evidence-gathering while deciding how to reuse
`POST /bookings/negotiated` for F-276's admin release action (confirmed via a full read of its
transaction body -- zero calls to `collidesWithMemberAssignment` anywhere in it), reported to
Chief.
Honest note: named directly in the Chief Architect thread's own reply assigning the ID before this
pending-findings entry existed, same pattern as the entries above.
Description: `POST /bookings/negotiated` (INTERNAL_SERVICE_KEY-only, called by Payment's
`POST /bookings/manual` for every admin-assisted/walk-in booking) never calls
`collidesWithMemberAssignment` at all. Today this is masked entirely by the frontend --
`WalkInBookingFlow`'s slot dropdown sources from `GET /resource-pools/:id/availability`, which
does run `windowBookable` -> `collidesWithMemberAssignment`, so a member-blocked window never
appears as pickable in the UI -- but the write path itself has no server-side reinforcement of
that exclusion, a real defense-in-depth gap on an admin-only route, not a live guest-facing hole.
Confirmed-ID: F-299
Confirmed: 23 Sep 2026

### internal-service-key-exposed-via-scheduler-describe
Batch: F-044 Phase 1 verification
Surfaced: 23 Sep 2026, during F-044 Phase 1's real production verification -- a `gcloud scheduler
jobs describe` call, run to confirm the real Cloud Scheduler job's config, printed the job's
configured `--headers` value (including the real `INTERNAL_SERVICE_KEY`) back out in full,
unexpected and not requested, directly into the agent transcript.
Honest note: named directly in the Chief Architect thread's own decision message ("F-300 --
INTERNAL_SERVICE_KEY rotation, decision") assigning the ID before this pending-findings entry
existed, same pattern as the entries above.
Description: real credential exposure surface on a production secret shared by all 5 backend
services' internal-key auth. Bala confirmed Option A (rotate now, not deferred) the same day.
Confirmed-ID: F-300
Confirmed: 23 Sep 2026

### slot-engine-member-calendar-brand-new-member-fails
Batch: surfaced during PR #90's (F-044 Phase 2 cutover/decommission) CI regression run
Surfaced: 23 Sep 2026, Claude Code's CI investigation of PR #90 -- the regression suite's
`group-roster-calendar.regression.ts` section `GET /member/calendar -- a genuinely brand-new
member gets hasEnoughHistory: false, no seeded data` failed both locally and in CI, on a file
PR #90 never touches. Confirmed pre-existing and unrelated via an isolated `git worktree` against
unmodified `main` at commit `897765cf9ec4f69323ef69d6a40e5b9a92d7560d` (fresh install + prisma
generate + build, run in isolation) -- identical single failure, 110/111 sections, reported to
Chief.
Honest note: named directly in the Chief Architect thread's own reply assigning the ID before this
pending-findings entry existed, same pattern as the entries above.
Description: `services/slot-engine/src/regression/group-roster-calendar.regression.ts`'s
brand-new-member calendar section fails to get `hasEnoughHistory: false` for a member with zero
seeded history. Real regression-suite failure, not yet root-caused -- explicitly not triaged
further per Chief's instruction (log accurately, pick up in its own pass or the upcoming
retrofit-batch work).
Confirmed-ID: F-301
Confirmed: 23 Sep 2026

### admin-web-public-otp-account-takeover
Batch: founder walkthrough, 24 Sep 2026
Surfaced: 24 Sep 2026, Bala's founder walkthrough of the legacy `admin-web` app. Chief-assigned
same session.
Honest note: named directly in the reviewer conversation's own decision before this
pending-findings entry existed, same pattern as the entries above (F-299/F-300/F-301).
Description: `admin-web` has no real users left (admin-v2 replaced it) but remained live and
publicly reachable at `<production-host>/admin`. Its phone+OTP admin login accepts a fixed,
guessable OTP (`123456`, no rate limit) — a real, publicly-reachable account-takeover path.
Bala's explicit instruction: stop all further work on `admin-web` — keep it in the repo as code
reference only, no more investigation or fixes to its UI. Closed by removing its production route
rather than fixing its login, once real investigation confirmed removal was safe (no production
app code links to `/admin`) and identified what actually needed updating alongside it (CI's
deploy-verification checks, 4 Playwright specs, and `promote.sh`'s own endpoint list -- the last
one caught during this session's independent re-verification, not present in the originally
drafted patch) — see the register row for full evidence.
Confirmed-ID: F-302
Confirmed: 24 Sep 2026

### admin-web-dependency-catalogue-for-phase-out
Batch: founder walkthrough, 24 Sep 2026
Surfaced: 24 Sep 2026, alongside F-302, as a proposed follow-on: catalogue `admin-web`'s
dependencies to plan a formal phase-out.
Description: retracted in the same session, before any Confirmed-ID was assigned. Once Bala gave
the explicit instruction to stop all work on `admin-web` and keep it only as code reference, a
dependency-cataloguing project meant real engineering time on a codebase nobody uses and nobody
wants touched further — not justified once F-302's route-removal made a phase-out project
unnecessary (nothing reachable left to phase out). No register row exists for this; logged here
only so the number isn't mistaken for available or re-proposed later without this context.
Confirmed-ID: none — retracted, never implemented
Confirmed: n/a

### shared-internal-key-guard-extraction
Batch: Security retrofit, F-290–F-299 assigned 23 Sep 2026
Surfaced: 23 Sep 2026 (`claude/chief-triage-security-retrofit-audit-f290-f298.md`, independently
re-verified against real `main` before assignment — a second Claude thread's own re-check of a
separate Claude Code audit brief)
Description: `requireInternalKey` was hand-copied identically across `identity-auth:72`,
`tenant-management:32`, `slot-engine:105`, each commented as mirroring the others — genuinely three
copies of one rule, never extracted, the root structural cause underlying F-291/F-292/F-293/F-294's
fix shape.
Confirmed-ID: F-290
Confirmed: 23 Sep 2026

### identity-auth-get-users-id-zero-auth
Batch: Security retrofit, F-290–F-299 assigned 23 Sep 2026
Surfaced: 23 Sep 2026, same audit/triage session as F-290
Description: `identity-auth/src/index.ts:1320` — `GET /users/:id` had zero auth despite its own
comment ("Internal endpoint to retrieve User details"), returning a full real `User` row (phone,
email, name, userType) for any id to any unauthenticated caller.
Confirmed-ID: F-291
Confirmed: 23 Sep 2026

### notification-service-four-unguarded-routes
Batch: Security retrofit, F-290–F-299 assigned 23 Sep 2026
Surfaced: 23 Sep 2026, same audit/triage session as F-290
Description: `notification` service — all 4 routes (`/notifications/send`,
`/notifications/templates`, `/devices/register`, `/notifications/:userId/history`) confirmed
unguarded, zero auth on any of them.
Confirmed-ID: F-292
Confirmed: 23 Sep 2026

### payment-post-subscriptions-zero-auth
Batch: Security retrofit, F-290–F-299 assigned 23 Sep 2026
Surfaced: 23 Sep 2026, same audit/triage session as F-290
Description: `POST /subscriptions` (payment) confirmed to exist with zero auth despite its own
comment describing a real intended client-side Razorpay mandate flow.
Confirmed-ID: F-293
Confirmed: 23 Sep 2026

### simulate-capture-nodeenv-only-gate
Batch: Security retrofit, F-290–F-299 assigned 23 Sep 2026
Surfaced: 23 Sep 2026, same audit/triage session as F-290
Description: `POST /payments/test/simulate-capture`'s only gate was `NODE_ENV === 'production'` —
genuinely reachable on any deployment where that env var isn't literally set, including the real
deployed demo (`NODE_ENV=development`, per root `CLAUDE.md`'s documented environment facts).
Confirmed-ID: F-294
Confirmed: 23 Sep 2026

### payment-links-unvalidated-tenant-user-amount
Batch: Security retrofit, F-290–F-299 assigned 23 Sep 2026
Surfaced: 23 Sep 2026, same audit/triage session as F-290
Description: `POST /payment-links` read `tenantId`/`userId`/`amount` straight from the client body
with no cross-check against the real booking — an authorized admin for one tenant/branch could
submit arbitrary values unrelated to the real booking when creating a payment link.
Confirmed-ID: F-295
Confirmed: 23 Sep 2026

### webhook-capture-confirm-ordering-stuck-held
Batch: Security retrofit, F-290–F-299 assigned 23 Sep 2026
Surfaced: 23 Sep 2026, same audit/triage session as F-290
Description: payment's `POST /webhooks/razorpay` inserts its `WebhookEvent` idempotency-guard row
before updating `PaymentIntent.status` to `'captured'` and calling Slot Engine's confirm endpoint —
if the confirm call fails, the intent is already captured but the booking stays stuck `HELD`, and a
Razorpay retry of the same event hits the idempotency guard and silently no-ops, never retrying the
confirm. Decided shape: two stages (Stage 1, this batch — a compensating-retry reconciliation job;
Stage 2, deferred — reorder the webhook's dedup-write to after confirm succeeds, pending real
production evidence of how often Stage 1's job actually fires).
Confirmed-ID: F-296
Confirmed: 23 Sep 2026

### internal-service-key-fail-open-fallback
Batch: Security retrofit, F-290–F-299 assigned 23 Sep 2026
Surfaced: 23 Sep 2026, same audit/triage session as F-290
Description: the literal `'test-service-key'` fallback, confirmed via grep at 27 real occurrences
across the 5 services' internal-call sites — every service silently fell back to a public,
guessable shared secret if `INTERNAL_SERVICE_KEY` was unset, rather than failing closed at startup.
Confirmed-ID: F-298
Confirmed: 23 Sep 2026

### guest-pwa-slot-card-seats-wording
Batch: Post-deploy observation round, Slice 3 (`claude/chief-slicing-f278-f287-post-deploy-cleanup.md`)
Surfaced: 22 Sep 2026
Description: identical logic in `BranchBooking.tsx:678` and `CourtBooking.tsx:727` showed "X seats"
for a normal-capacity slot — the wrong domain word (a court isn't a seat), ambiguously suggesting
player-count rather than remaining bookable-court capacity.
Confirmed-ID: F-284
Confirmed: 22 Sep 2026

### cancellation-receipt-fabricated-for-held-bookings
Batch: Post-deploy observation round, Slice 3 (`claude/chief-slicing-f278-f287-post-deploy-cleanup.md`)
Surfaced: 22 Sep 2026
Description: `CancelBookingModal.tsx`'s "Download Cancellation Receipt (PDF)" button rendered
unconditionally for both HELD and paid cancellations — `receipt.ts` unconditionally renders Amount
Paid/Original Price/Refund Percent/Refund Amount straight from `preview`, fabricating a
payment/refund cycle for a booking that was never actually paid for.
Confirmed-ID: F-286
Confirmed: 22 Sep 2026
### terms-checkbox-implicit-consent
Batch: guest-member-pwa UI-polish (Home / Slot & Time Selection / Review & Pay), 26 Sep 2026
Surfaced: 26 Sep 2026, folded into the UI-polish handover as Part 3 §5, Bala-approved ("Option B
to reduce UI friction"). Honest note, same pattern as the entries above: the decision doc this
handover originally cited (`claude/chief-decision-f307-terms-checkbox-implicit-consent-26sep.md`)
does not exist anywhere in the repo — confirmed by direct search before implementation began, per
this project's source-of-truth rule against inventing content for a referenced-but-missing ID.
Chief pasted the real decision content directly into the implementing session instead, which is
what this entry and the register row are built from.
Description: `BookingPay.tsx`'s explicit "I agree to the venue's court rules..." checkbox
(`accept-terms-checkbox`, real, server-write-gated since F-235 Slice B) is replaced with a passive
disclaimer sentence above the Pay button — pressing Pay becomes the single action, no separate
affirmative tap. This is a real change to what "accepting the court rules" means procedurally for
a guest (explicit checkbox tap to implicit-in-payment), not a styling change, even though it rode
along in a visual-polish batch — flagged and decided in the open rather than folded in unremarked,
per this project's standing corrections-get-a-dated-note discipline extended to this kind of
implementation-time call. Plan-mode review by Chief caught a second real gap before implementation
started: the first drafted disclaimer wording dropped "or drinks" and the entire liability-waiver
clause relative to the real checkbox label it replaces — narrower consent content than Bala
approved (implicit consent, not narrower consent), corrected to carry the full clause set verbatim
in substance before any code was written.
Confirmed-ID: F-307
Confirmed: 26 Sep 2026

### razorpay-contact-prefill-dead-field
Batch: guest-member-pwa, 27 Sep 2026
Surfaced: Bala reported Razorpay's real checkout still prompting for a phone number despite the
guest's verified number already showing on the same screen; Chief-assigned F-309 in the handover
itself.
Description: `BookingPay.tsx`'s Razorpay `options.prefill.contact` read `booking.phone || ''` --
confirmed dead, since `Booking` has no `phone` column and `GET /bookings/:id` never joins one in,
so it always silently resolved to `''`. Repointed to the real, already-verified `user.phone`
already rendered on this screen as "YOUR NUMBER"; added `prefill.name` reusing the existing
`displayName || name || email` fallback chain (F-285 precedent, `main.tsx`); added
`readonly: { contact: true }` since the number is genuinely pre-verified. Confirmed via grep that
`booking.phone` had no other reference in the file. Confirmed via code read that a session lacking
a verified `user.phone` never reaches this screen (`BranchBooking.tsx`'s `handleReserve` gate), so
there is no fallback case to design for. PR #113 closeout pass (27 Sep 2026): prefill construction
extracted into pure `buildRazorpayPrefill(user)` (`apps/guest-member-pwa/src/lib/bookingPayLogic.ts`)
and covered by a real, executing vitest run (new node-environment config, mirroring admin-v2's
pattern) -- captured real values: contact === '+919812399099' with readonly.contact === true and
name undefined for a phone-only user; name === 'Priya' once displayName is set. Compiled bundle
grepped post-extraction to confirm the nested prefill/readonly shape survived. Still open: real
Razorpay-checkout device/production verification -- this repo's documented sandbox-IP/HTTPS
constraint means that confirmation still needs a real device or production pass.
Confirmed-ID: F-309
Confirmed: 27 Sep 2026

### booking-pay-back-swipe-returns-to-stale-pay-screen
Batch: guest-member-pwa, 27 Sep 2026
Surfaced: Bala reported live that swiping back from the Confirmation screen after a successful
payment lands back on Pay for the same, already-paid booking; Chief-assigned F-308 in the handover
itself.
Description: `BookingPay.tsx`'s two payment-success paths (`handleMockPayment`, the real Razorpay
`handler`) both did a plain history-push `navigate(...)`, confirmed via grep to have no
`{ replace: true }` precedent anywhere in the file or app. Fixed by passing `{ replace: true }` on
both, plus a defense-in-depth mount guard in `loadBooking`'s effect that redirects to Confirmation
immediately when the fetched booking is already `status === 'CONFIRMED'`, covering page-refresh/
bookmarked-URL/multi-tab re-entry that the history fix alone doesn't reach. Deliberately scoped to
`CONFIRMED` only -- `CANCELLED`/`CHECKED_IN`/`RELEASED_NO_SHOW` reaching this screen is a separate,
unaddressed scenario per rule 9. PR #113 closeout pass (27 Sep 2026): the mount-guard's redirect
decision extracted into pure `resolveConfirmedRedirect(bookingId, status)` (same new
`bookingPayLogic.ts`) and covered by a real, executing vitest run -- captured real values:
`resolveConfirmedRedirect('abc123', 'CONFIRMED')` returns
`{ to: '/bookings/abc123/confirmation', options: { replace: true } }`;
`resolveConfirmedRedirect('abc123', 'PENDING')` returns `null`. Still open: a real device
back-swipe-after-payment check and a direct-URL visit to a known-CONFIRMED booking's Pay route;
the two success-path `navigate(..., { replace: true })` calls inside async closures remain
code-read-only, not covered by this pass.
Confirmed-ID: F-308
Confirmed: 27 Sep 2026

### non-contiguous-multi-slot-guest-booking
Batch: slot-engine + guest-member-pwa, 27 Sep 2026
Surfaced: Chief-assigned handover (full discovery record:
`claude/discovery-non-contiguous-multi-slot-booking.md`) -- `POST /bookings` (F-183) requires every
additional window to be contiguous with the base slot and on the same resource pool, so a guest
cannot book two separate time periods (e.g. 9 AM and 6 PM) in one action.
Description: New capability, two phases. Phase 1 (this pass): new `POST /booking-orders` route,
deliberately separate from `/bookings` to keep zero blast radius on F-183's hardened
contiguous-chain behavior -- creates N independent top-level `Booking` rows (no `parentBookingId`)
sharing one new `orderId` scalar, no contiguity/same-pool requirement (cross-pool spanning
technically allowed, flagged as an open product question, not decided silently). New
`BookingRule.dailyBookingCapEnabled` (default true) lets a pool opt out of the F-184 cap. A real
defect was caught in plan review before implementation: the daily-cap check as originally scoped
would have been a no-op for this route's own capability (comparing only the guest's pre-existing
count, never the incoming order's own size) -- fixed to reject the entire order
(`DAILY_CAP_EXCEEDED`) when `dailyBookingCount + newWindowsCount > cap` (net of any window this
exact request already created on a prior attempt, so a legitimate retry isn't double-counted
against its own prior success), not silently trim to whichever windows fit. Three more real defects
independently caught by Codacy's automated PR review on #114 and fixed before merge: the daily-cap
query originally scoped its branch filter by the raw client-supplied `branchId` instead of the
requested windows' real pool's branchId (a genuine limit-bypass); no check confirmed a requested
windowId's pool belonged to the caller's own tenantId (a cross-tenant window is now rejected
`NOT_FOUND`, not silently booked -- a pre-existing gap `POST /bookings` also has, flagged
separately, not fixed there); `orderId` was a fresh random UUID every call rather than derived from
`(tenantId, userId, idempotencyKey)`, so a retry of an already-succeeded request returned a
mismatched orderId. PaymentIntent linking deliberately not built this phase -- a real, wide fork
(16 `referenceId` call sites across 9 files) investigated and reported back rather than decided
unilaterally. Phase 2 (guest-facing UI in `CourtBooking.tsx`/`BookingConfirmation.tsx`/
`BookingHistory.tsx`) not yet started, gated on Phase 1 landing. Real evidence: new regression file
`booking-orders.regression.ts`, 8 sections, 123/123 full suite green.
Confirmed-ID: F-310
Confirmed: 27 Sep 2026

### bookings-route-missing-tenant-isolation-on-window-ids
Batch: slot-engine, 28 Sep 2026
Surfaced: during F-310's Codacy-driven fix pass on `POST /booking-orders`; Chief-assigned same day.
Description: `POST /bookings` (the F-183 route) never validates that a caller-supplied
`resourcePoolId`/`windowId` belongs to the caller's own JWT `tenantId` -- the identical class of gap
Codacy's automated PR review caught and F-310 fixed on the new `POST /booking-orders` route. Pre-
existing, not introduced by F-310. Not yet triaged for real exploitability/severity -- same
discipline as every other tenant-isolation finding in this register (F-277/F-295/F-299 class):
confirm real scope before a severity call, not just "the check is structurally missing."
Confirmed-ID: F-311
Confirmed: 28 Sep 2026

### apirequest-discards-response-body-on-non-2xx-status
Batch: guest-member-pwa (shared client), 28 Sep 2026
Surfaced: while building F-310 Phase 1's evidence for a fully-rejected `POST /booking-orders`
order; Chief-assigned same day.
Description: `@badminton/ui-shared`'s `apiRequest()` discards the response body on ANY non-2xx HTTP
status, even when the body carries real structured data the caller needs -- it only skips this when
the body is shaped `{ error: {...} }`. Surfaced concretely by `POST /booking-orders` originally
replying `409` with a real `{ orderId, held: [], rejected }` body on a fully-rejected order; worked
around locally by always replying `201` instead (a request-shape decision on that one route, not a
client fix), which leaves the generalizable defect in the shared client for the next endpoint that
legitimately wants a structured body alongside a non-2xx status. Pre-existing, not introduced by
F-310. Not yet triaged for severity -- needs real investigation of every current `apiRequest()`
caller across both PWAs before deciding whether to fix now or bundle into later hardening.
Confirmed-ID: F-312
Confirmed: 28 Sep 2026

### missing-dockerignore-and-incomplete-node-service-build-steps
Batch: repo-root / deploy/gcp-vm, 28 Sep 2026
Surfaced: while trying to run the real Caddy-fronted e2e stack for PR #116's own
verification; Chief-assigned same day.
Description: No `.dockerignore` exists anywhere in this repo -- Docker's build context
therefore includes every `node_modules` tree, and a broken symlink under
`apps/admin-v2/node_modules/@radix-ui/react-dropdown-menu` (real, reproduced locally)
crashes the context upload outright. Fixing that surfaced a second, same-shaped gap:
`deploy/gcp-vm/Dockerfile.node-service` builds `shared-types`/`shared-middleware`/`database`
explicitly but had no build step for `@badminton/test-harness` (every service's
`src/regression/*.ts` imports it, compiled as ordinary source) or `@badminton/job-scheduler`
(a real runtime dependency of `slot-engine/src/index.ts`) -- both silently rode along as an
already-built host `dist` inside `COPY packages ./packages`, invisible only because nothing
had ever excluded it. Pre-existing, not introduced by F-310.
Resolution: root `.dockerignore` added; `Dockerfile.node-service` given explicit build steps
for both packages, same pattern as the three already built there. Verified via a genuinely
cleared build cache (`docker builder prune -a -f`, 7.5GB reclaimed) followed by a clean build
of all 7 shipped images via the real `deploy/gcp-vm/docker-compose.yml` +
`docker-compose.gcp-verify.yml` + `deploy/gcp-vm/.env` (from the committed `.env.ci`, matching
CI's own `integration` job) -- all 7 succeeded with zero errors.
Confirmed-ID: F-313
Confirmed: 28 Sep 2026

### multislot-order-separate-checkouts-friction
Batch: guest-member-pwa, 28 Sep 2026
Surfaced: live manual F-310 testing (Bala's 3-slot order, `BK-8275B7BF`/`BK-C157FE00`/`BK-78D24C8B`); Chief-assigned same day.
Description: Booking a non-contiguous multi-slot order (F-310) required N separate Razorpay
checkouts, one per held slot -- the direct, correctly-implemented consequence of F-310 Phase 2's
own deliberate design choice ("pay each slot individually via existing BookingPay.tsx") rather
than a regression. Felt as real friction only once tested live.
Resolution: Superseded by F-317, which eliminates the root cause (F-310's independent-rows
model) by reusing F-183's single-booking chain instead of adding combined-order payment on top
of the existing architecture. No separate fix landed under this ID.
Confirmed-ID: F-316
Confirmed: 29 Sep 2026

### noncontiguous-booking-collapsed-into-f183-chain
Batch: services/slot-engine, apps/guest-member-pwa, 28-29 Sep 2026
Surfaced: Chief decision reversing F-310 Phase 1/2's architecture call in light of F-316's
real-world cost (`claude/chief-decision-f317-single-booking-noncontiguous-supersedes-booking-orders.md`);
Chief-assigned same day.
Description: Non-contiguous multi-slot guest booking used a new, independent mechanism
(`POST /booking-orders`, `orderId`-linked top-level rows, no `parentBookingId` chain) instead of
reusing F-183's existing, already-hardened parent/child chain.
Resolution: Relaxed `NON_CONTIGUOUS_WINDOWS` in `POST /bookings`, kept `MIXED_RESOURCE_POOL`
unchanged -- a non-contiguous, same-pool selection is now a real F-183 chain (one parent, one
price, one PaymentIntent, cascade-cancel/cascade-confirm reused unmodified).
`BranchBooking.tsx`'s multi-select submit now calls `POST /bookings` directly, navigating
identically to the single-slot path. `POST /booking-orders`, its daily-cap logic, `orderId`,
and the old multi-slot submit logic are kept, not deleted -- each carrying a dated F-317
deprecation comment. Real evidence: cascade-cancel/cascade-confirm re-proven live against real
JBC data (DB read-back); adversarial pricing (real peak+standard rate sum across a genuine gap)
proven exactly correct (Rs 1000) both in a rewritten regression test and live; BookingHistory.tsx
renders the resulting chain correctly via existing F-187 code with zero new UI work. Full
regression suite 124/124 sections passed, rebuilt from dist.
Confirmed-ID: F-317
Confirmed: 29 Sep 2026

### duplicate-held-booking-on-back-navigation-resubmit
Batch: services/slot-engine, apps/guest-member-pwa, 29 Sep 2026
Surfaced: PR #118 review, a guest reaching /pay then navigating back and resubmitting the same
selection; Chief-assigned same day.
Description: A guest who reaches /pay after a real hold and navigates back, then resubmits the
same selection, created a second independent HELD booking -- a fresh idempotency key per submit
bypasses the existing idempotency-key replay guard. Reproduced live before any fix: two real
submits, two real HELD rows for the same guest/window, DB read-back.
Resolution: POST /bookings now detects an existing unpaid HELD booking for the same guest + exact
window set (checked after the existing window locks, so a genuine concurrent resubmit is
naturally serialized by those same locks) and returns it (200) instead of creating a duplicate.
Bundled sessionStorage persistence for BranchBooking.tsx's slot selection reduces how often a
guest reaches the resubmit path at all -- two real bugs in that secondary fix (a write-through/
restore race, and clearing the selection on successful submit) were caught and fixed during live
verification against the Pay screen's real back arrow. Real evidence: pre-fix duplicate
reproduced live, post-fix collapse to one chain confirmed live and via two new regression tests;
a pre-existing concurrency test's reuse of one user across two of three concurrent requests was
corrected to a genuinely distinct third guest. Re-verified against the real post-#118-merge main.
126/126 regression sections pass.
Confirmed-ID: F-318
Confirmed: 29 Sep 2026

### almostfull-slot-tile-dark-mode-color-bug
Batch: apps/guest-member-pwa, 29 Sep 2026
Surfaced: Bala asking for F-318's dark-mode screenshots to also be checked in light mode; the
washed-out "1 left" tile color turned out to be a real, separate, pre-existing bug. Chief-assigned
same day.
Description: --slot-almostfull-surface/-border/-text (index.css) had no dark-mode override at
all -- the fourth instance of a bug class this same file has already fixed three times. Confirmed
via git blame to predate every change this session (last touched 19 Aug 2026), not a regression.
Resolution: Mapped the three tokens onto the existing dual-mode --color-accent-2-* gold ramp
(deliberately not tenant-derived, the correct property for a warning color) instead of inventing
new hex values, applied to all three token-definition sites. A second design decision from the
same review pass: BranchBooking.tsx's slot tiles no longer distinguish "almost full" by
background/border color at all -- every non-selected tile shares one background, with the
existing "X left" text as the only signal; the tokens stay defined, unused by this component, kept
rather than deleted. Real evidence: before/after screenshots in both themes on the real PR branch
(fresh off the real post-#118-merge main). Whole-app typecheck and build clean.
Confirmed-ID: F-319
Confirmed: 29 Sep 2026

### receipt-pdf-multislot-time-row-drops-windows
Batch: apps/guest-member-pwa, 30 Sep 2026
Surfaced: Bala reviewing a real downloaded booking receipt PDF, asking whether a multi-slot/
multi-court booking would render correctly. Chief-assigned same day.
Description: buildBookingRows (receipt.ts) built the Time row from booking.window alone, never
reading booking.childBookings -- a multi-window chain booking's PDF receipt silently dropped every
window after the first, while Amount Paid (F-317's resolvedPrice) correctly showed the full chain
total. A related premise from the initial relay -- that court can differ per window within one
chain -- was independently checked and corrected before the fix: slot-engine computes one
assignPooledCourt result per chain and reuses it for every window; the Court row was already
correct and stayed untouched.
Resolution: Time row now uses formatWindowRangesLabel([{window: booking.window}, ...childBookings],
...), the identical helper/call shape BookingConfirmation.tsx/BookingPay.tsx/BookingHistory.tsx
already use -- no backend change. Both downloadBookingReceipt and downloadCancellationReceipt share
this helper and are both fixed. Real evidence: actual downloaded PDF byte content (Tj text-draw
operators extracted directly from the PDF stream) confirmed pre-fix Time: "09:00 AM - 10:00 AM"
only for a real two-window Rs 800 chain booking, post-fix Time: "09:00 AM - 10:00 AM, 10:00 AM -
11:00 AM" for a fresh equivalent chain; single-window receipt confirmed unchanged; cancellation
receipt on a multi-window chain confirmed fixed the same way. Whole-app typecheck and build clean.
Confirmed-ID: F-320
Confirmed: 30 Sep 2026

### booking-confirmed-notification-wired-to-real-payment-confirm
Batch: services/slot-engine, services/notification, 30 Sep 2026
Surfaced: Bala asked directly whether a notification goes out once a guest's booking payment
completes. Chief-assigned alongside F-322 at plan-mode review.
Description: booking_confirmed was dead config -- defined in notification's CHANNEL_POLICY map and
firebase.ts's title map, but grepped slot-engine/payment and confirmed zero real callers anywhere.
A guest completing payment got no notification at all beyond what was on-screen.
Resolution: wired into the one real shared chokepoint for every payment-driven HELD->CONFIRMED
transition, POST /bookings/:id/confirm, reached by the real Razorpay webhook, verifyPaymentHandler,
and F-229's manual cash/upi_qr walk-in paths. Fired non-blocking so a notification-service outage
can never delay or fail a payment confirmation. The one path that bypasses the route
(paymentConfirmReconciliationJob) got the identical call added explicitly. Channel changed from
push_or_sms to push -- SMS deliberately deferred. Real evidence: a real guest booking driven
through the real dev-mock-Razorpay webhook path produced a real NotificationRequest row
(channel: push, status: sent) with no delay to the on-screen confirmation. New regression coverage
in both services' own suites. Full 5-service regression green.
Confirmed-ID: F-321
Confirmed: 30 Sep 2026

### guest-booking-3h-before-slot-reminder
Batch: services/slot-engine, services/notification, 30 Sep 2026
Surfaced: same conversation as F-321 -- Bala asked whether a reminder could fire 3 hours before a
guest's booked slot. Chief-assigned alongside F-321.
Description: no reminder existed for a guest's own upcoming booking anywhere in the system --
every existing event type either fires at the moment of its own trigger or is member-side only.
Not literally F-111 or F-112 (both still Open, both a different shape).
Resolution: new guest_booking_reminder F-044 scheduler job, same claimDispatch/markDispatched/
failDispatch dedup mechanism the existing jobs already use, precedent mirrored from
slot_release_reminder's reminderTime/cutoffTime check. Scoped to guest bookings only
(isMemberBooking: false) per Bala's call. Fires once per booking when now is between
window.startTime - 3h and window.startTime, self-healing a missed tick, never firing after a slot
has started. intervalSeconds: 300. Channel push-only, same SMS-deferred treatment as F-321. Real
evidence: a real dev-stack tick against a real CONFIRMED guest booking produced a real SENT
ScheduledJobDispatch row and a real sent NotificationRequest in one tick; a second consecutive real
tick reprocessed all in-window candidates and dispatched zero (genuine dedup). New regression
coverage proves dedup/self-healing/scope-exclusion deterministically.
Confirmed-ID: F-322
Confirmed: 30 Sep 2026

### guest-pwa-has-no-fcm-push-client
Batch: guest-member-pwa (client), notification (upstream dispatch), 30 Sep 2026
Surfaced: live -- Bala reported a booking_confirmed push landing in admin-v2 instead of
guest-member-pwa, with all reminders stopping once admin-v2 was uninstalled. Investigated
directly rather than assumed; Chief-assigned alongside F-324 (primary half of a two-part split
from one investigation, rule 9).
Description: F-321/F-322's push notifications are real and correctly dispatched server-side, but
guest-member-pwa has no client-side infrastructure to ever receive one. apps/guest-member-pwa has
zero Firebase/FCM integration anywhere -- no firebase.ts (admin-v2 has one, guest-pwa doesn't), no
call to POST /devices/register anywhere in the app, and its own public/sw.js has no push/
notification event listener at all (grepped, zero matches) -- it registers a generic service
worker purely for PWA install/offline caching. There is no client-side path for a real guest to
ever be prompted for push permission or register a device token. Symptom mechanism: Bala is the
tenant's single Owner/Member account, already had admin-v2 installed with a device token
registered under his own User.id; a real guest booking under that same account has
booking.userId identical to that id, so the backend correctly dispatched to admin-v2's token --
which is the only service worker on that device capable of handling a push event at all, and
doesn't know what a booking_confirmed payload is. Real severity: for any guest who isn't also the
tenant owner with admin-v2 installed on the same device, F-321/F-322 dispatch correctly and are
marked sent at the FCM layer, but have no real device to land on at all -- zero actual guests
receive these today. A real gap in F-321/F-322's own delivery, not a deployment/environment
issue: their original live-fire proof registered device tokens by calling /devices/register
directly via API, proving backend dispatch works but masking that no real client path exists for
a guest to ever get a token -- a scope gap in the original investigation.
Confirmed-ID: F-323
Confirmed: 30 Sep 2026

### devicetoken-upsert-by-token-only-no-user-isolation
Batch: notification, packages/database (schema), 30 Sep 2026
Surfaced: same investigation as F-323, surfaced alongside it; Chief-assigned same day. Secondary
half of the two-part split (rule 9) -- separable from F-323's client-build work.
Description: DeviceToken.token is globally @unique (packages/database/prisma/schema.prisma), and
POST /devices/register (services/notification/src/index.ts) does
prisma.deviceToken.upsert({ where: { token }, ... }) -- keyed purely on the raw token string, with
no userId in the uniqueness. Whoever registers a given physical token last silently reassigns
that row's ownership away from whoever had it before, with no isolation between different users
or different apps sharing the same physical device -- confirmed as the mechanism that let
admin-v2's own registration (under Bala's User.id) silently receive a notification addressed to
that same id from a completely different logical context (a guest booking). A second app, or a
second real user on a shared/kiosk device, registering the same token would silently steal it
from whoever had it, with nothing to detect or prevent it.
Confirmed-ID: F-324
Confirmed: 30 Sep 2026

### venue-rename-and-test-booking-wipe
Batch: guest-member-pwa data / scripts, 1 Oct 2026
Surfaced: Bala, 1 Oct 2026, alongside the Current Bookings card redesign; Chief-assigned same day.
Description: Venue rename to "JBC Old Court" / "JBC New Court" (branches and their pools, kept as a matching prefix so `displayPoolNameHome`/`displayPoolName`/`normalizeDashes` keep stripping it) plus a one-time wipe of guest test bookings for the JBC tenant. Source: `claude/claude-code-handover-current-bookings-card-redesign-1oct.md` Part B and the Chief sign-off. Resolved only after a production read-back.
Confirmed-ID: F-328
Confirmed: 1 Oct 2026

### provision-tenant-not-idempotent-for-pools
Batch: scripts, 1 Oct 2026
Surfaced: found during F-328's plan; Chief-assigned same day.
Description: `scripts/provision-tenant.mjs` finds an existing branch by exact `name` but creates pools with a plain `POST /resource-pools`, so re-provisioning an existing tenant duplicates pools, and after F-328's rename a re-run against any stale seed would create a second branch and pool. Pre-existing, found during F-328's plan. Low severity (provisioning is run by hand); not fixed by F-328.
Confirmed-ID: F-329
Confirmed: 1 Oct 2026

### razorpay-key-fallback-hardcoded-test-credentials
Batch: payment, 1 Oct 2026
Surfaced: Claude Code, 1 Oct 2026, during F-328's production payment-mode check; Chief-assigned same day.
Description: `services/payment/src/index.ts` (lines 11, 12 and 347) falls back to a hardcoded Razorpay test key ID and secret when
`RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` are empty. Production does not use the fallback today (env values set and different from the literals;
production runs in test mode), but the fallback fails open: a missing or misspelled variable after a move to live keys would silently use the test account.
Severity Low. Direction (not now): remove the fallbacks and fail at startup when the variables are missing; key rotation depends on which Razorpay account
the test key belongs to. Not part of F-328.
Confirmed-ID: F-330
Confirmed: 1 Oct 2026

### home-card-shows-no-venue-name
Batch: guest-member-pwa, 1 Oct 2026
Surfaced: Bala, 1 Oct 2026, after F-328's production wipe ("the badge still shows main court"); Chief-assigned same day.
Description: the redesigned Home "Current Bookings" card shows only the pool name with the venue prefix stripped ("Main Courts"), so it never says which
venue a booking is at. Design assumption (venue visible elsewhere on Home) disproved by real use. Severity Low-Medium. Implemented as a one-line venue row
(PR #130, merged as `92cfa4c`, live in production); stays Open until Bala's real-device check on a fresh production booking.
Confirmed-ID: F-331
Confirmed: 1 Oct 2026
### check-in-offered-at-wrong-times-no-time-gate
Batch: guest-member-pwa and slot-engine, 30 Sep 2026
Surfaced: Bala's real use, 30 Sep 2026 (10:30 PM, History still offered "I'm Here" for morning slots); logged 2 Oct 2026 on Chief's text.
Description: `isCheckInOpen` (`BookingHistory.tsx`, line 230) is `sameDay && diffHours <= 2` with no lower bound, and `POST /bookings/:id/check-in`
(`services/slot-engine/src/index.ts`, line 5195) has no time comparison, so a check-in can be recorded at any hour. Severity Medium. Direction (not done):
gate both sides on a window around the slot start, reusing `isCancelable`'s shape (F-245); fix UI and backend together.
Confirmed-ID: F-325
Confirmed: assigned by Chief 30 Sep 2026; logged 2 Oct 2026

### push-not-delivered-when-pwa-swiped-away
Batch: notification, 30 Sep 2026
Surfaced: Bala's device, 30 Sep 2026; logged 2 Oct 2026 on Chief's text.
Description: confirmation and reminder pushes arrive while the app is open and not after it is swiped away. Cause unconfirmed. `sendPush`
(`services/notification/src/firebase.ts`, line 47) sends `notification` and `data` with no `webpush`/`android` priority or TTL. Decision (Bala, 30 Sep 2026): set high
priority and a TTL server-side; users cannot be asked to grant unrestricted battery permission; fallback channel deferred (MSG91 SMS waits for a paying client, a free
Telegram bot needs its own discovery pass). Severity Medium. Needs a live-fire test on a swiped-away app after the change.
Confirmed-ID: F-326
Confirmed: assigned by Chief 30 Sep 2026; logged 2 Oct 2026

### tapping-push-does-not-open-the-booking
Batch: notification and shared service worker, 30 Sep 2026
Surfaced: Bala's device, 30 Sep 2026 (app closed, tap opens Home); logged 2 Oct 2026 on Chief's text.
Description: the push payload has no `data.url` and the `notificationclick` handler (`scripts/shared-sw-push-handler.js`, line 57) falls back to `'/'`: it focuses an
already-open window and otherwise opens Home. Severity Low-Medium. Direction (not done): add a booking URL to the payload and navigate to it, reusing the existing route.
Confirmed-ID: F-327
Confirmed: assigned by Chief 30 Sep 2026; logged 2 Oct 2026

### tenant-query-param-honoured-in-all-builds
Batch: ui-shared and guest-member-pwa, 1 Oct 2026
Surfaced: Claude Code, 1 Oct 2026, during F-331's verification; Chief-assigned same day, provisional.
Description: `TenantContext.tsx` (lines 126-131) applies `?tenant=<subdomain>` in all builds. Not a data leak (`/bookings/my` is scoped by the token's `userId`; refresh cookie is
host-only). The override also changes the tenant ID used for the branch list and for OTP/Google login and registration; the booking request body's `tenantId` is ignored server-side.
Severity Low, provisional; Chief to confirm. Not fixed.
Confirmed-ID: F-332
Confirmed: 1 Oct 2026

### home-card-title-shows-pool-name-not-venue
Batch: guest-member-pwa, 5 Oct 2026
Surfaced: Bala's device, 5 Oct 2026, while checking F-331; assigned by Chief.
Description: On the Home Current Bookings card the title is the pool name stripped of its venue prefix ('Main Courts'), which Bala does not want shown; the venue name becomes the title and the pool name is dropped from the card. Found 5 Oct 2026 on Bala's device while checking F-331. F-331 is not reopened (resolved on Bala's device evidence, 5 Oct).
Confirmed-ID: F-333
Confirmed: assigned by Chief 5 Oct 2026, logged 7 Oct 2026

### push-icon-is-platform-logo-not-tenant-logo
Batch: guest-member-pwa and the shared service-worker push handler, 7 Oct 2026
Surfaced: Bala's device, 7 Oct 2026 (screenshot of the notification shade); assigned by Chief.
Description: Push notifications for a tenant guest show the Elite Courts platform logo as the large icon instead of the tenant's logo. `icon` and `badge` are hardcoded to the build-time `/logo.png` in `scripts/shared-sw-push-handler.js:48-49`, shared by every tenant host, and the server sends no icon. The small "JBC Courts" header comes from the manifest and is unaffected. Found 7 Oct 2026 on Bala's device.
Confirmed-ID: F-334
Confirmed: assigned by Chief 7 Oct 2026, logged 7 Oct 2026

### upcoming-booking-bar-on-book-screen-has-no-label
Batch: guest-member-pwa, 7 Oct 2026
Surfaced: Bala's device, 7 Oct 2026 (screenshot of `/book`, Android, JBC); assigned by Chief.
Description: On the guest `/book` screen (`BranchBooking.tsx`) a green bar above the date ribbon shows only a weekday and time ("Thu 6:00 AM") with no label. It is the guest's own soonest upcoming booking in a different pool from the one open (`BranchBooking.tsx:196-205`, rendered at `:657-665`), so it can read as an availability hint for the current venue. Unlabeled since the F-235 `/book` Slice A screen (`832cfc6`); not touched by the 67ddcb8 promote. Found 7 Oct 2026 on Bala's device.
Confirmed-ID: F-335
Confirmed: assigned by Chief 7 Oct 2026, logged 7 Oct 2026

### branch-time-zone-arrives-after-booking-times-render
Batch: guest-member-pwa, 8 Oct 2026
Surfaced: Claude Code, 7 Oct 2026, in the read-only audit of the other `formatBranchTime` call sites during F-335; assigned by Chief.
Description: Booking times in the guest PWA are formatted with a branch time zone that arrives from the branch's `/about` response after the content has rendered. Until it arrives, `formatBranchTime` falls back to UTC, so a JBC booking at 6:00 AM IST reads 12:30 AM - 01:30 AM, and if the lookup fails the wrong time stays. Verified live on 7 Oct 2026 on the History card, the Home card, the booking confirmation and the `/book` period counts; BookingPay and the member-session card were run live on 8 Oct 2026. Medium, provisional. Out of scope: the receipt PDF (F-338) and admin-v2.
Confirmed-ID: F-336
Confirmed: assigned by Chief 8 Oct 2026, logged 8 Oct 2026

### regression-check-fails-late-in-the-utc-day
Batch: ci regression fixtures, 8 Oct 2026
Surfaced: Claude Code, 7-8 Oct 2026, from `regression` failing on PR #138 (run `37693854418`, head `b71be18`) at 22:05-22:15 UTC; assigned by Chief.
Description: The `regression` check fails deterministically between about 21:30 and 24:00 UTC and passes the rest of the day: slot-engine `F-207.2` (5 cases), `F-207.3` and `F-133B §6`, and payment `F-276 /bookings/manual`. Their fixtures build "today" windows from the wall clock (`alignedHourWithinToday`, `withinTodayUtc`, `futureAlignedHour(2)`), so late in the UTC day the window is in the past or on tomorrow's date. Reproduced locally for slot-engine with a shifted clock (129/129 at 09:26 UTC, the same 7 tests failing at 22:10 UTC); payment by code read and the CI log. Low, provisional. Test-fixture code, no path to a real user.
Confirmed-ID: F-337
Confirmed: assigned by Chief 8 Oct 2026, logged 8 Oct 2026

### receipt-pdf-bakes-in-utc-time-and-blank-venue-before-the-zone-loads
Batch: guest-member-pwa, 8 Oct 2026
Surfaced: Claude Code, 8 Oct 2026, in the read-only receipt-PDF check after the F-335/F-336 audit; assigned by Chief.
Description: A receipt PDF downloaded from History or the confirmation screen before the branch's `/about` response returns has the UTC time and `Venue —` baked into the file (`lib/receipt.ts:17,26,29`; `BookingHistory.tsx:129-130`; `BookingConfirmation.tsx:235`; `CancelBookingModal.tsx:152-153`). Verified live on 8 Oct 2026 for History and the confirmation screen (`Time 12:30 AM - 01:30 AM` and `Venue —`, against `Time 06:00 AM - 07:00 AM` and `Venue JBC New Court` after the lookup); the cancellation receipt by code read only. Medium, provisional. A sibling of F-336.
Confirmed-ID: F-338
Confirmed: assigned by Chief 8 Oct 2026, logged 8 Oct 2026

### venue-switch-keeps-the-advanced-date-and-the-no-slots-message
Batch: guest-member-pwa, 8 Oct 2026
Surfaced: Bala's device, 8 Oct 2026 (JBC, New Court then Old Court); assigned by Chief.
Description: On `/book`, after a venue with no slots today auto-advances the date (F-212), switching to the other venue keeps the advanced date and shows "No slots available on this date. Try another date." `bookingDate` is not reset on a venue switch, and `autoAdvancedToRef` and `searchRanForRef` hold only a date (`BranchBooking.tsx:187,201-202,411-413,438-441`), so the second venue's own next-available search is skipped. Code read only, not yet reproduced; F-335's diff does not touch this code. Low, provisional.
Confirmed-ID: F-339
Confirmed: assigned by Chief 8 Oct 2026, logged 8 Oct 2026

### walk-in-route-has-no-mandatory-member-collision-guard
Batch: admin-v2 revamp, plan-mode and Spike, 12 Oct 2026
Surfaced: Claude Code, 12 Oct 2026, plan-mode verification (candidate C-4) and Spike probe P3; assigned by Chief (provisional).
Description: `POST /bookings/manual` (payment) reaches slot-engine `POST /bookings/negotiated`, which checks blocked windows and capacity only. The opt-in `releaseGroupId` branch is the only member check; without it an owner or a scoped manager can place a paid guest booking on a member-reserved window. Probed: a scoped manager's request without it returned `201`. Archive: `docs/plans/chief-archive/admin-v2-spike/`.
Confirmed-ID: F-340
Confirmed: provisional, assigned by Chief 12 Oct 2026 (relayed by Bala), subject to the register check; check done 12 Oct 2026, the highest ID on main is F-339.

### manager-over-privilege-on-batch-member-and-release-routes
Batch: admin-v2 revamp, plan-mode, 12 Oct 2026
Surfaced: Claude Code, 12 Oct 2026, plan-mode verification (candidate C-5); assigned by Chief (provisional).
Description: Batch, member, assignment, release and manual-booking routes admit a scoped branch manager; only availability patterns and court eligibility are owner-only. No capability matrix, and no list or revoke role routes in tenant-management. Described, code-read, not probed.
Confirmed-ID: F-341
Confirmed: provisional, assigned by Chief 12 Oct 2026 (relayed by Bala), subject to the register check; check done 12 Oct 2026, the highest ID on main is F-339.

### collision-preview-and-sweep-blunter-than-the-business-rule
Batch: admin-v2 revamp, plan-mode and Spike, 12 Oct 2026
Surfaced: Claude Code, 12 Oct 2026, plan-mode verification (candidate C-14) and Spike probes P5 and P6; assigned by Chief (provisional).
Description: The preview returns a count only. The sweep displaces every active booking in a colliding window, not only the overflow beyond remaining capacity, and in a single-pool branch it cannot relocate, so every CONFIRMED guest booking is refunded. Probed in P5 and P6. Archive: `docs/plans/chief-archive/admin-v2-spike/`.
Confirmed-ID: F-342
Confirmed: provisional, assigned by Chief 12 Oct 2026 (relayed by Bala), subject to the register check; check done 12 Oct 2026, the highest ID on main is F-339.

### guest-dashboard-dues-collected-is-guest-revenue
Batch: admin-v2 revamp, plan-mode, 12 Oct 2026
Surfaced: Claude Code, 12 Oct 2026, plan-mode verification (candidate C-8); assigned by Chief (provisional).
Description: `duesCollected` in `GET /branches/:id/guest-occupancy-dashboard` is the sum of guest booking prices, not member dues; the name will mislead once member dues exist. Described, code-read, not probed.
Confirmed-ID: F-343
Confirmed: provisional, assigned by Chief 12 Oct 2026 (relayed by Bala), subject to the register check; check done 12 Oct 2026, the highest ID on main is F-339.

### queued-batch-withholds-todays-slot-from-guests
Batch: admin-v2 revamp, Spike, 12 Oct 2026
Surfaced: Claude Code, 12 Oct 2026, Spike probe P7(ii) (candidate C-15); assigned by Chief 12 Oct 2026.
Description: The member exclusion selects ACTIVE assignments by pool, weekday and time and ignores `startDate` and `endDate`, so a batch queued to the 1st of next month already removes today's slot from guest availability. Probed on guest availability only; the grid and a guest booking attempt are not yet checked. Archive: `docs/plans/chief-archive/admin-v2-spike/`.
Confirmed-ID: F-344
Confirmed: assigned by Chief 12 Oct 2026, logged 12 Oct 2026

### displaced-guests-not-notified-and-refund-is-bookkeeping-only
Batch: admin-v2 revamp, Spike, 12 Oct 2026
Surfaced: Claude Code, 12 Oct 2026, Spike probes P5 and P6 (candidate C-17); assigned by Chief 12 Oct 2026.
Description: The collision sweep cancels guest bookings with no notification, and payment `POST /refunds` writes a `processed` Refund row with no gateway call. Probed in P5 and P6 (no notification send logged). Archive: `docs/plans/chief-archive/admin-v2-spike/`.
Confirmed-ID: F-345
Confirmed: assigned by Chief 12 Oct 2026, logged 12 Oct 2026

### scoped-manager-branch-list-returns-403-with-data
Batch: admin-v2 S1, 13 Oct 2026
Surfaced: Claude Code, 13 Oct 2026, building S1 (PR #146); assigned by Chief 18 Oct 2026.
Description: tenant-management `GET /tenants/:id/branches?includeDraft=true` sets 403 in `verifyTenantOwnerOrInternal` before the route swallows the failure, so a scoped manager gets 403 with the branch list in the body and every admin-v2 branch list fails. Reproduced live with curl. PR #146 stops managers sending the flag (mitigation, not a fix).
Confirmed-ID: F-346
Confirmed: assigned by Chief 18 Oct 2026, logged 18 Oct 2026

### admin-v2-pwa-install-prompt-reads-localstorage-unguarded
Batch: admin-v2 S1, 13 Oct 2026
Surfaced: Claude Code, 13 Oct 2026, S1 Playwright run (PR #146); assigned by Chief 18 Oct 2026.
Description: `PwaInstallPrompt.tsx:26` reads `localStorage` without a try/catch (every other use is guarded), so admin-v2 crashes on mount when storage access throws. Observed with a throwing localStorage stand-in.
Confirmed-ID: F-347
Confirmed: assigned by Chief 18 Oct 2026, logged 18 Oct 2026

### admin-v2-e2e-auth-ceremony-asserts-removed-identity-card
Batch: admin-v2 S1, 13 Oct 2026
Surfaced: Claude Code, 13 Oct 2026, running the admin-v2 e2e suite for S1 (PR #146); assigned by Chief 18 Oct 2026.
Description: `auth-ceremony.spec.ts` criteria 3-5 asserts `#admin-identity-email` and `#admin-identity-roles`, which no longer exist in src, so it fails on main; `claims.test.ts` was also stale (fixed in PR #146). Neither suite runs in CI.
Confirmed-ID: F-348
Confirmed: assigned by Chief 18 Oct 2026, logged 18 Oct 2026

### near-midnight-regression-scenarios-throw-in-last-minutes-of-utc-day
Batch: admin demo pivot Day 0, 19 Dec 2026
Surfaced: Chief, 19 Dec 2026 (one-line description); row text drafted by Claude Code from the code.
Description: three regression tests throw in the last minutes of the UTC day, so a run near 23:58 UTC fails with no product defect: F-065 and F-022 (`low-occupancy-release.regression.ts:89-92`, `:250-253`) and F-048 (via `withinTodayUtc`, `_fixtures.ts:87-96`, called at `guest-booking.regression.ts:212`).
Confirmed-ID: F-349
Confirmed: assigned by Chief 19 Dec 2026, logged 19 Dec 2026

### simulate-capture-route-gated-on-node-env-only
Batch: admin demo pivot Day 0, 19 Dec 2026
Surfaced: Claude Code, 19 Dec 2026, Day 0 evidence on a local scratch database.
Description: `POST /payments/test/simulate-capture` returns 404 only when `NODE_ENV=production`; under any other value a guest JWT confirms its own booking with no gateway payment (reproduced: intent `captured`, booking `CONFIRMED`).
Confirmed-ID: F-350
Confirmed: assigned by Chief 19 Dec 2026, logged 19 Dec 2026

### booking-confirm-route-does-not-verify-captured-payment
Batch: admin demo pivot Day 0, 19 Dec 2026
Surfaced: Claude Code, 19 Dec 2026, Day 0 evidence on a local scratch database.
Description: `POST /bookings/:id/confirm` (internal key only) confirms a HELD booking that has no `PaymentIntent` at all (reproduced: `200`, `CONFIRMED`); `BookingRule.prepaymentRequired` is never read at confirm time.
Confirmed-ID: F-351
Confirmed: assigned by Chief 19 Dec 2026, logged 19 Dec 2026

### blocked-window-inclusive-boundary-blocks-adjacent-slot
Batch: admin demo pivot Day 0, 19 Dec 2026
Surfaced: Claude Code, 19 Dec 2026, Day 0 evidence on a local scratch database.
Description: the BlockedWindow overlap check uses `lte`/`gte`, so a block on 13:00-14:00 also refuses 14:00-15:00 (409 SLOT_BLOCKED); a non-adjacent slot booked.
Confirmed-ID: F-352
Confirmed: assigned by Chief 19 Dec 2026, logged 19 Dec 2026

### closed-override-does-not-block-already-generated-windows
Batch: admin demo pivot Day 0, 19 Dec 2026
Surfaced: Claude Code, 19 Dec 2026, Day 0 evidence on a local scratch database.
Description: a CLOSED override only stops generation; windows that already exist stay bookable (guest and admin bookings on the closed day both returned 201).
Confirmed-ID: F-353
Confirmed: assigned by Chief 19 Dec 2026, logged 19 Dec 2026

### member-routes-and-member-attendance-have-no-entitlement-check
Batch: admin demo pivot Day 0, 19 Dec 2026
Surfaced: Claude Code, 19 Dec 2026, Day 0 evidence on a local scratch database.
Description: `/member/today-assignment` (and confirm/decline), `/member/calendar` and `GET /branches/:id/member-attendance` carry no MEMBER_MANAGEMENT check although the group and assignment routes do.
Confirmed-ID: F-354
Confirmed: assigned by Chief 19 Dec 2026, logged 19 Dec 2026

### payment-routes-set-reply-status-then-bare-throw-answer-500
Batch: admin demo pivot Step 1, 19 Dec 2026
Surfaced: Claude Code, 19 Dec 2026, testing the F-350 gate for PR #155.
Description: payment-service routes that call `reply.status(n)` and then throw an `Error` with no `statusCode` answer 500 (observed on the old simulate-capture production gate and on its no-intent branch); the rest of the 77 `reply.status(` sites are not audited.
Confirmed-ID: F-355
Confirmed: assigned by Chief 19 Dec 2026, logged 19 Dec 2026
