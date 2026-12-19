# Step 2 plan: pay-at-venue (read-only plan, no code, not committed)

Base: `main` at `1b8b30a` (Step 1 merged). Tenant `paymentMode` is OFFLINE only; `holdPolicy` is MINUTES_30 or UNTIL_SLOT_START; confirm is guarded by a captured `guest_booking` PaymentIntent (409 `PAYMENT_NOT_CAPTURED`).

## 1. Guest flow: hold without online payment

Today the guest PWA goes `CourtBooking.tsx:418` / `BranchBooking.tsx:609` -> `/bookings/:id/pay` (`BookingPay.tsx`: terms -> `/payment/intents` -> simulate or Razorpay). The booking is already created HELD by `POST /bookings` (and `/booking-orders` for multi-slot) with `heldUntil` from `resolveHeldUntil`, so the server side of "hold a slot" already exists. Changes are in the PWA only:
- Read `paymentMode` from the public tenant GET (already returns the full tenant row). If OFFLINE: `BookingPay` skips the gateway and shows a "Slot held, pay at the venue" screen. Terms acceptance (`POST /bookings/:id/terms`) stays.
- Deadline: show `booking.heldUntil` (already on the booking). Wording differs by policy: 30 min => "pay within 30 minutes"; UNTIL_SLOT_START => "hold lasts until the slot starts". Computed from `heldUntil`, so the 5-minute floor shows correctly.
- Cancel: reuse `CancelBookingModal.tsx` (`/cancel-preview`, `/cancel`). A HELD booking has no captured payment, so no refund is involved.
- "Pay Now" at `BookingHistory.tsx:481` and `main.tsx:743` becomes "Pay at venue" / hidden when OFFLINE.
Callers touched: those 4 PWA files plus the `/booking-orders` confirmation page. No API change. Size: S-M (2-3 days incl. tests).

Ambiguity: UNTIL_SLOT_START means the hold never expires before play, so an unpaid slot is blocked until it starts. That is the owner's choice (Step 1 ruling); no extra guard.

## 2. Admin "Record payment" on an existing held booking

Gap: the only offline-capture path is `POST /bookings/manual` (payment `index.ts` ~1158-1380), which always creates a NEW booking. No route records payment on an existing HELD one.

New route: `POST /bookings/:id/record-payment` in the payment service, auth `requirePaymentLinkAdmin` (owner or `branch_manager:<branchId>`, same as manual). Body: `{ method: 'cash'|'upi_qr', amount (paise), reference?, idempotencyKey }`.
Flow (extracted from `/bookings/manual`, shared helper so both call one code path):
1. Load booking via slot-engine; must be HELD, not expired, same tenant/branch; amount must equal the booking total (reject otherwise, no part payments in Step 2).
2. Create PaymentIntent `purpose: 'guest_booking'`, `status: captured`, `gatewayRef` = `cash_<sha256(idempotencyKey)[:16]>` or `upi_<txnId>`.
3. Call the existing slot-engine `POST /bookings/:id/confirm` (guard passes because the intent is captured).
UPI de-dup: reuse the unique `gatewayRef` and the existing P2002 -> 409 `UPI_TRANSACTION_ID_ALREADY_USED` mapping; same-booking retry stays idempotent. UPI reference is required for upi_qr, optional for cash.
If confirm fails after capture (e.g. hold expired in between): same compensation as `/bookings/manual` today (mark intent for refund / report 409), to be confirmed when reading that code again at build time.

Who and when recorded: nothing stores this today (PaymentIntent has `createdAt` only, no recorder). Migration (additive, nullable, no backfill):
- `PaymentIntent.recordedByUserId String?`, `PaymentIntent.recordedAt DateTime?`, `PaymentIntent.method String?` ('cash'|'upi_qr'|'online'; stop relying on the gatewayRef prefix for new rows, keep prefix as is).
Existing manual rows stay null; `/bookings/manual` is updated to fill the same columns. Rollback: columns nullable, code revert is safe, columns can stay.
Callers touched: `/bookings/manual` (refactor to shared helper), regression `manual-booking`. Admin-v2: new "Record payment" dialog (method, reference, amount prefilled, confirm) on the ledger row/booking detail. Size: M (3-4 days incl. regression).

## 3. Admin "Awaiting payment" view

`GET /resource-pools/:id/guest-ledger` (slot-engine ~2626-2665) already accepts `?status=HELD`; admin-v2 `LedgerScreen.tsx` shows HELD as "Pending". Changes: add `heldUntil` to the row mapping (additive field), add an "Awaiting payment" filter chip/tab in `LedgerScreen`, show deadline as time left + clock time (branch time zone) with overdue styling, and a "Record payment" action per row. Sort by `heldUntil` ascending. Callers of guest-ledger: LedgerScreen only (grep at build time to confirm). Size: S (1-2 days).

## 4. Refunds

Today cancel (`cancelBookingCore`, slot-engine ~5353) only sets `Booking.refundAmount`; no Refund row. `POST /refunds` makes a `processed` row with no gateway call; nothing calls it; admin-web uses `/refunds/override`.
Plan: when a CONFIRMED booking with a captured intent is cancelled (guest cancel or admin cancel) and `refundAmount > 0`, create a `Refund` row with status `pending` (reason = cancel policy tier), linked to the captured intent. Owner returns the money by hand, then taps "Mark returned" (`PATCH /refunds/:id` -> `processed`, stamping who/when; Refund already has `updatedAt`; add `processedByUserId String?` in the same migration or reuse `overriddenBy`, decide at build). Admin list: "Refunds due" filter (status pending) next to Awaiting payment.
Cancelling a HELD booking: nothing paid, no row.
Callers of cancel to review: guest `CancelBookingModal`, admin cancel in LedgerScreen, internal sweeps using `forceFullRefund` (these keep working; they would also create pending rows, so the Refund creation must be idempotent per booking: unique on `paymentIntentId` for non-override rows). Size: M (3 days).

## 5. Tests, order, rollback
Regression: record-payment (cash, UPI, duplicate UPI id across bookings 409, same-booking retry, wrong amount 400, expired hold 409, wrong branch 403, confirm guard still 409 without payment), cancel creates one pending Refund, mark returned, guest PWA unit tests, live Chromium proof as in Step 1.
Order: migration -> record-payment route + helper -> ledger list -> refunds -> guest PWA. Each can ship separately behind OFFLINE-only (ONLINE still rejected), so nothing changes for existing tenants except the new screens.
Total: about 2 working weeks single developer; fits only if started right after sign-off (local build/test deadline 23 Dec is tight; I recommend cutting refunds "mark returned" UI first if time runs short).

## 6. Open points for Chief
1. Part payments or deposits: assumed out of scope (exact amount only).
2. Recorder stored on PaymentIntent (recommended) vs a separate audit table.
3. Refund row created at cancel time as `pending` (recommended) vs only on demand.

## 7. Rulings (Bala, 19 Dec 2026)
- Recorder: stored on `PaymentIntent` as three nullable columns (`recordedByUserId`, `recordedAt`, `method`), no backfill, no separate audit table.
- Refund row: created at cancel time, but on the cut line. "Mark returned" is the first thing dropped.
- Part payments: out of scope, exact amounts only.
- Order: migration, record-payment route, guest pay-at-venue screen, `heldUntil` on guest-ledger plus "Awaiting payment" filter; refund row only if the core is done early.
- Cut line if time runs out: refund row and "Mark returned", wording pass beyond the top screens, pool-create form, per-slot price override.
- Checkpoint: if Step 2 core is not merged by the end of 22 Dec, report at once (the demo date moves). Do not cut quality to meet the date.
