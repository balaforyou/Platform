# Step 2 (pay-at-venue) live proof

`proof.mjs` runs against local services on a scratch Postgres plus Vite for admin-v2 and the guest PWA. No server is touched. It seeds a new demo-style tenant (defaults: OFFLINE, 30-minute hold), then drives real Chromium:

1. Guest PWA, pay screen on an OFFLINE tenant: "Pay at the venue" panel with the deadline, no online pay button, no simulate button. "Hold my slot" records the terms only (booking stays HELD, no PaymentIntent). "Cancel this booking" cancels through the existing cancel modal.
2. Admin Ledger: "Awaiting payment" filter lists the held bookings with "Pay by" deadlines. "Record payment" with cash confirms the booking and stores the recorder, time and method on the PaymentIntent. UPI works with a transaction id; reusing that id on another booking is refused (that booking stays HELD, no intent).

Files: `step2-proof-results.json` (DB read-backs), screenshots `1`..`6`. The service-worker is blocked and `/api/*` calls are forwarded to the local services by Playwright routing because the guest PWA has no dev proxy of its own.
