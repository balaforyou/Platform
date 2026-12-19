# record-payment race check (post-#158, on `main` at 636b7b0)

Scratch Postgres 16 (`badminton_db_test`), `.env.ci`, full payment regression suite built from `main`.

## Code read
- `captureOfflinePaymentAndConfirm` (services/payment/src/index.ts): the "existing intent?" check and the intent create run in one transaction under `pg_advisory_xact_lock(hashtext(bookingId))`. Two simultaneous recordings with different keys serialise.
- slot-engine `POST /bookings/:id/confirm`: the HELD -> CONFIRMED move is `updateMany({ id, status: HELD })`, so the 60-second expiry sweep releasing the booking between the read and the write cannot be overwritten back to CONFIRMED. A lost race returns `BOOKING_NOT_HELD`.
- If confirm reports `BOOKING_NOT_HELD` for an intent this call just created, payment deletes that intent and returns 409 `HOLD_EXPIRED`. A retry's pre-existing intent is left alone.

## Test B: concurrent record-payment, same held booking (8 calls, different keys)
`statuses=[200,400,400,400,400,400,400,400] capturedIntents=1` in all 3 runs: one success, the rest refused, one captured intent.

## Test A: record at the expiry boundary with the sweep ticking
24 bookings, `heldUntil` staggered 12ms apart, sweep ticked in a tight loop while record-payment calls land.
- The original section recorded 30ms *before* every booking's `heldUntil` (all 24 returned 200), so it never crossed the boundary. This PR changes the delay to `114 + i*15`ms, a -36ms..+33ms skew around each booking's own `heldUntil`.
- Result, 3 consecutive runs: 2 bookings confirmed (200), 22 refused (409), `violations=0` each time (no captured intent on a released booking, none CONFIRMED without a 200, none 200 and not CONFIRMED).
- The compensating path (`no longer HELD at confirm; removed intent`) fired 0, 2 and 2 times in runs 1-3, so the in-flight interleave was genuinely hit, not only the pre-check 409.

Verdict: no gap found.
