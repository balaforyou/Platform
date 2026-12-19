# csc demo rehearsal, 19 Dec 2026

Full demo walkthrough on the seeded Coimbatore Sports Club tenant (`csc`), run on `main` at `6dc5055`
(after #162, #164, #166 and #167 merged), in real Chromium against the real services and a real
Postgres. **11 of 11 steps passed** on the final run (`results.json`, screenshots in `screens/`).
Local scratch stack only; no server work. Caddy was not available in the sandbox, so the run used a throwaway routing proxy that copied the Caddyfile's `/api/<service>` rules; it is not committed. The database is named `badminton_db_demo`, which is the
name the seed script's guard requires.

| Step | What it does | Read-back |
|---|---|---|
| 1 | Owner signs in (dev sign-in, `ADMIN_DEV_LOGIN`) | shell shows "CSC Courts" |
| 2 | Dashboard | renders, Dues Collected ₹800 |
| 3 | Awaiting payment, record cash, record UPI with a transaction id | CONFIRMED 17 to 18 to 19 in the database |
| 4 | Guest books Sun 20 Dec 9 PM at RS Puram, first-booking phone and OTP, "Hold my slot · pay ₹400 at the venue" | booking row HELD, appears in Awaiting payment |
| 5 | Rename Court 4 to "Show Court" | resource names read back from the database |
| 6 | Apply RS Puram pricing to all branches | Saravanampatti 350/500 to 400/600 |
| 7 | Change the logo to `logo-2.png` | `tenant.logo` read back; guest header shows `logo-2.png` |
| 8 | Close Thu 24 Dec all day (Pongal, rehearsal) | availability lists 0 windows; a direct `POST /bookings/negotiated` returns 409 `DATE_CLOSED`; the guest app says "No slots on Thu, Dec 24, showing the next available date" |

## Re-running

```bash
export DATABASE_URL='postgresql://<user>@localhost:5432/badminton_db_demo?schema=public'   # name must end _demo
export INTERNAL_SERVICE_KEY=ci-internal-service-key
pnpm install && pnpm -r run build && (cd packages/database && npx prisma migrate deploy)
docs/plans/evidence/csc-rehearsal/start-stack.sh        # services and both Vite apps; :8080 needs Caddy (see the script's note)
node scripts/provision-tenant.mjs --config scripts/tenants/csc.json
node scripts/seed-demo-bookings.mjs
node docs/plans/evidence/csc-rehearsal/walkthrough.mjs  # CHROMIUM_PATH=... if not /opt/pw-browsers/chromium
docs/plans/evidence/csc-rehearsal/reset.sh              # before a second run
```

## Things the rehearsal showed

- **Re-seeding after a holiday fails by design.** With a closure saved on a day the seed books on,
  `seed-demo-bookings.mjs` stops with 409 `DATE_CLOSED` (F-353 working). `reset.sh` removes closures first.
- **`provision-tenant.mjs` sets `tenant.logo` only when it creates the tenant**, unlike `holdPolicy`,
  which is converged on every run. Not a demo blocker (a fresh tenant gets the logo); `reset.sh` puts it back.
- **Dashboard "Vacant" tiles** read `0/4 Vacant` with a Closed or Live now chip on empty slots; that is
  the separate read-only investigation, not covered here.
- **Not proven here:** real Google sign-in (dev sign-in used), real Razorpay, the installed-PWA home-screen icon.
