# F-353 plan: holidays (CLOSED override) — read-only, no code, not committed

## What happens today
- Window generation is lazy per date (`ensureAvailabilityWindowsForDate`), horizon = `BookingRule.guestOpenWindowDays` (default 7; beyond that `BROWSE_AHEAD_LIMIT_EXCEEDED`).
- `availabilityGeneration.ts:230`: a CLOSED override only stops NEW generation (returns `source: 'CLOSED_OVERRIDE'`, `createdCount: 0`) and returns the EXISTING windows for that date as `windowIds`. Windows generated before the override was saved stay bookable. Day 0 proved a guest booking returns 201 on a closed day.
- Override routes (slot-engine ~3035 POST upsert per pool and date, up to 90 days, PATCH, DELETE) do not touch windows or bookings. Admin Special Hours writes one override row per pool.
- Booking-time guard pattern: `BlockedWindow` check -> 409 `SLOT_BLOCKED` at three sites (`POST /bookings` ~4328, `/booking-orders` ~4779, negotiated ~4982).

## Option A: booking-time check (recommended)
In each of the three booking paths, inside the existing transaction next to the BlockedWindow loop: for each locked window, compute its branch-local date (`getBranchTimeZone` + the branch-clock helpers used by F-066/booking-conflicts), look up `AvailabilityOverride` for `(resourcePoolId, date)`; if type CLOSED -> 409 `DATE_CLOSED` (or reuse `SLOT_BLOCKED` code with a clearer message; I recommend a new code `DATE_CLOSED`, same status 409, so the PWA can show "closed that day"). Share one helper `assertDateNotClosed(tx, pool, windows)` to avoid three copies. Also hide closed-day windows from the guest availability reads (~926/939/1031/1325 list sites) so guests do not see slots they cannot book: filter windows whose date is CLOSED.
- Fixes already-generated windows and future ones, no data change, instantly reversible (delete override reopens the day).
- MODIFIED overrides are out of scope here (separate gap).
- Callers touched: the 3 booking routes, the guest availability list routes, and tests. Member/recurring sweeps (`member-collision-sweep`) should be checked for whether they assign onto closed days (list at build time).
- Size: S-M, about 2 days with regression (closed day 409 on all 3 paths, other day unaffected, override delete reopens, time-zone boundary near midnight, pool-level isolation).

## Option B: change how closing acts on existing windows
When a CLOSED override is created, delete (or mark unavailable) the day's existing windows that have no active bookings, and for days with bookings decide per policy (leave them, cancel + refund, notify). Needs a new "closed" state on AvailabilityWindow or a delete cascade, a policy for existing bookings (this is F-222's unresolved part: cancellation + notification), changes to the POST route, plus a backfill for overrides already saved. Size: L (about 1-2 weeks), touches data and can lose windows if wrong; reopen needs regeneration.

## Recommendation
Option A now. It closes the demo-relevant hole (a closed holiday cannot be booked) with no data mutation. Option B's real value is handling existing bookings, which is F-222 and a product decision, not needed for the demo.

## Can the admin UI warn about existing bookings on a closed day?
Yes, it already does: F-222 added `GET /resource-pools/:id/booking-conflicts?date=` and `SpecialHours.tsx` (~line 372) shows "N existing bookings fall on this date. This won't cancel or notify them". Two gaps: it counts only CONFIRMED and CHECKED_IN (HELD are not counted; with pay-at-venue holds that matters, so add HELD), and the message is a warning only (no cancel/notify). Adding HELD is a one-line change plus a test, folded into Option A.

## Open points
1. Error code: new `DATE_CLOSED` vs reuse `SLOT_BLOCKED` (recommend new).
2. Existing bookings on a newly closed day are left untouched (F-222); the owner handles them by hand.

## Rulings (Bala, 19 Dec 2026)
- Option A approved, with a new `DATE_CLOSED` 409. Hide closed-day windows from guest availability. The admin conflict count includes held bookings.
- Option B rejected: large, and overlaps F-222.
- Sequencing: F-353 starts only after Step 2 core is merged (same booking paths, no parallel work); it gets a plan check and its own PR.
