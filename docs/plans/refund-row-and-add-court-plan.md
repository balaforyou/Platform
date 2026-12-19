# Plan only (no build): refund row with "Mark returned", and an "Add court" screen (19 Dec 2026)

Read-only investigation of `main` at `5fdcb11`. No code, no finding IDs assigned. Both items are post-demo candidates; sizes assume one developer.

## A. Refund row and "Mark returned"

**What exists today (verified in code)**
- `Refund` model (`schema.prisma`): `paymentIntentId`, `amount` (paise), `reason`, `status` (`pending | processed | failed`, free-text string), override audit fields (`isOverride`, `overriddenBy`, `overrideReason`, `overrideAt`), `createdAt`, `updatedAt`. No "returned by" field.
- Cancel (`cancelBookingCore`, slot-engine) sets `Booking.refundAmount` only; it creates no `Refund` row. A CONFIRMED booking gets a policy-tier amount (or full price with `forceFullRefund`); a HELD booking has no captured payment.
- `POST /refunds` (payment, internal-key only) is idempotent per intent and writes a `Refund` row with no gateway call. Its one caller is the F-207.2 member-contract displacement sweep (slot-engine ~6072). `POST /refunds/override` is admin-JWT, used only by the retired admin-web Refunds page.
- admin-v2 shows the refund amount in the cancel confirm (`BookingDetailModal`, via `cancel-preview`) and nothing after cancel. No screen lists refunds.
- Wording rule already ruled (SB-8, F-345): "refund recorded; the venue will return your money", never "refunded".

**Plan**
1. Slot-engine: after a CONFIRMED booking with a captured intent is cancelled and `refundAmount > 0`, call payment `POST /refunds` (extend it to accept `status: pending`, reason = tier). Idempotency stays per intent. Today only the displacement sweep calls it, so guest cancel and admin cancel get the new behaviour.
2. Payment: `PATCH /refunds/:id/mark-returned` (admin JWT, branch-scoped like `/refunds/override`: owner or manager of the booking's branch) sets `processed`, stamps who and when. Migration: add `returnedByUserId String?` and `returnedAt DateTime?` (additive, nullable). The reply is 409 if already processed (safe to retry).
3. admin-v2: a "Refunds due" filter next to "Awaiting payment" in the ledger, a row showing guest, booking, amount, and a "Mark returned" button with a confirm; the booking detail shows the refund state. Copy follows SB-8.
4. Guest PWA: cancel result and booking history say "refund recorded, the venue will return your money" (they currently read `refundAmount`).

**Real callers and consumers (blast radius)**
- Writers of `Refund`: payment `POST /refunds`, `POST /refunds/override`. Callers of `/refunds`: slot-engine displacement sweep only.
- Callers of `cancelBookingCore`: `POST /bookings/:id/cancel` (guest PWA `CancelBookingModal`, admin-v2 cancel in `BookingDetailModal`/ledger, internal key with `forceFullRefund`), the member-collision sweep (~6049, ~6066), and the displacement path.
- Readers of `Booking.refundAmount`: guest PWA (`BookingHistory`, `BookingPay`, `receipt.ts`, `CourtBooking`), notification (`firebase.ts`, `index.ts`), admin-v2 cancel preview.
- Regression suites touching refunds: payment `autopay-and-refund`, `force-full-refund-cancel`, `refund-branch-scoping`, `payment-links-guard`; slot-engine `payment-guard-and-hold-policy`, `member-collision-sweep`, `booking-orders`.
- Open design point: a cancel that now creates a `pending` row makes the member-collision sweep's own `POST /refunds` a second writer; the per-intent idempotency covers it, and a regression must prove one row.

**Size: M, about 3 days** (route + migration 0.5, cancel hook 0.5, ledger filter and button 1, guest copy 0.5, regression and live proof 0.5-1). It touches payment and slot-engine, so it is server work and not for the pre-demo window.

## B. "Add court" screen

**What exists today (verified in code)**
- `POST /resource-pools/:id/resources` takes `{ name }` and creates a `Resource`. It validates nothing (no trim, no length, no duplicate check; `@@unique([resourcePoolId, name])` is the only guard and surfaces as a raw error). New courts default `guestBookable: false`.
- Adding a row is **not enough** to add bookable capacity:
  - `ResourcePool.capacity` must equal the number of resources. `assignPooledCourt` only assigns a real court when `resources.length === pool.capacity`; otherwise it silently falls back to `resourceId: null` and the cosmetic index.
  - Availability windows and patterns carry their own `capacity`. Generation (`availabilityGeneration.ts`) is lazy per date, so windows already generated keep the old capacity and only dates generated afterwards pick up a change. Patterns hold `capacity`.
  - `PATCH /resource-pools/:id` can change `capacity` (validated against `minOccupancy`); there is no DELETE or rename for a resource (rename is in the Step 3 plan).
- admin-v2 has no screen for courts. `AuthorizedCourts` (owner, guest eligibility) and `GuestSlotInventory` only read them.

**Plan**
1. Slot-engine: make `POST /resource-pools/:id/resources` one transaction that (a) validates the name (trimmed, 1-60, unique case-insensitively, 409 `RESOURCE_NAME_TAKEN`), (b) creates the resource, (c) for POOLED pools raises `ResourcePool.capacity` by one and the active patterns' `capacity`, (d) raises the capacity of already-generated future windows that have not started, and (e) returns the new state. FIXED_INSTANCE pools just add a resource. Decide at build whether (c)/(d) are done here or by a separate "sync capacity" call, so the old caller keeps working.
2. Guest-bookable: default off (existing rule). The screen offers a checkbox that reuses `guest-court-eligibility`.
3. admin-v2: "Add court" in Branch Settings beside the Step 3 "Court names" card (owner and in-scope manager): shows current courts, adds one with the name defaulting to `Court N+1`, shows the new capacity, with a warning that existing future slots gain the court.
4. Out of scope: removing a court (booked history, `Resource` references on `Booking`, `BlockedWindow`, windows) needs its own plan.

**Real callers and consumers (blast radius)**
- Callers of the create route: `scripts/provision-tenant.mjs`, the SCREEN-002 onboarding wizard (admin-web), regression fixtures. The route must stay backward compatible for them.
- Readers of `ResourcePool.capacity` and `Resource` lists: `assignPooledCourt`, `describeCourtAssignment` (F-263 label), availability generation, pattern/window writers, guest availability, admin inventory and occupancy dashboard (`GuestOccupancyDashboard`, `GuestSlotInventory`, `LedgerScreen`, `WalkInBookingFlow`, `GuestScheduler`), member batches (`CreateBatchForm`, `RosterPanel`).
- Member batches reserve specific `courtIds`: a new court is not in any existing batch, which is the expected behaviour but needs a test (the F-205 "empty batch" test is the precedent).

**Size: M, about 2-3 days** (route and capacity transaction with regression 1.5, admin-v2 screen 1, live proof 0.5). Server work, post-demo.

## Questions for Bala
1. Should "Add court" raise capacity of already-generated future windows (recommended: yes, only for windows not yet started), or only dates generated after the change?
2. Refund row: create the `pending` row at cancel time (recommended, as in the Step 2 plan) or on demand?
3. Is removing a court wanted at all before the demo, or is it post-demo?
