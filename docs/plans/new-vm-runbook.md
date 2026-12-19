# New-VM runbook: standing up a fresh Slotflow demo stack (draft, 19 Dec 2026)

Docs only. Built from `deploy/gcp-vm/` (compose, Caddyfile, `.env.example`, `.env.ci`, `promote.sh`), `docs/deploy_via_dockerhub_reference.md` and `deploy/gcp-vm/CLAUDE.md`. **Nothing here has been run**: every step is read from the repo, and the items under "Open decisions" need Bala before the VM work on 24-25 Dec.

## 0. Open decisions (answer before starting)
1. **Admin hostname is hardcoded.** `deploy/gcp-vm/Caddyfile` matches `host admin.elitecourts.duckdns.org` for admin-v2, and `docker-compose.yml` defaults `WEBAUTHN_RP_ID`/`WEBAUTHN_RP_ORIGIN` to that host. A new domain therefore means either (a) keep `elitecourts.duckdns.org` and point its DuckDNS A record at the new VM (no code change), or (b) change the Caddyfile and the two WebAuthn defaults (a config change in the repo, rebuild of the caddy image). Recommend (a) for the demo.
2. **Google OAuth origins.** The client id `861109681806-...` is baked into the shipped admin-v2 bundle (`.env.ci`). Bala adds the new origin(s) to that client in Google Cloud Console (Authorized JavaScript origins). Admin sign-in needs the admin host; guest sign-in needs every tenant host (for example `https://csc.<domain>`). Google does not accept wildcard origins, so each tenant host is listed by hand.
3. **Seed content.** The `csc` seed (PR C: `scripts/tenants/csc.json`, idempotent `provision-tenant.mjs`, `scripts/seed-demo-bookings.mjs`) is not on `main` yet. Section 6 is written to the plan and must be re-checked against the merged scripts.

## 1. VM and network
- Static external IP (Real Razorpay checkout and Let's Encrypt both need it). Firewall: allow 80 and 443 (`allow-https`). Everything else closed; Postgres is not published.
- Install Docker + the compose plugin. `sudo docker login` once (the images are in a private Docker Hub repo, `balamuralikrishna/badminton-platform`).
- App tree is a plain directory, not a git checkout: `~/badminton-platform/deploy/gcp-vm/` holding `.env`, `docker-compose.yml`, `Caddyfile`, `promote.sh`. `promote.sh` fetches the compose file and Caddyfile for the target SHA from GitHub raw.

## 2. DNS and TLS
- Point the domain's A record at the static IP. DuckDNS resolves any sub-subdomain to the same record, so tenant hosts need no extra DNS.
- `SITE_ADDRESS` must carry hostnames, comma-separated, no scheme, no port, or Caddy silently serves plain HTTP (F-083). Example: `SITE_ADDRESS=elitecourts.duckdns.org, admin.elitecourts.duckdns.org, csc.elitecourts.duckdns.org`. Caddy gets one Let's Encrypt cert per name (watch rate limits).
- Check: `docker compose --env-file .env logs caddy | grep -c "listening only on the HTTP port"` must print `0`.
- Changing `.env` needs `up -d --force-recreate caddy`, then `docker inspect <caddy> --format '{{json .Config.Env}}'` to prove the container got it.

## 3. `.env` on the VM (gitignored; secrets never in the repo or in `sudo` argv)
Start from `deploy/gcp-vm/.env.example`, then:

| Key | Value / rule |
|---|---|
| `SITE_ADDRESS` | as above |
| `POSTGRES_DB` | **`badminton_demo`** (a `_demo` name: the seed script refuses databases not ending `_test` or `_demo`) |
| `POSTGRES_USER`, `POSTGRES_PASSWORD` | fresh random password |
| `DATABASE_URL` | `postgresql://<user>:<pw>@postgres:5432/badminton_demo?schema=public` (scheme is `postgresql://`, not `postgres://`) |
| `JWT_SECRET`, `INTERNAL_SERVICE_KEY` | fresh long random values, not the CI ones |
| `RAZORPAY_KEY_ID` | must equal the key baked into the image build (`rzp_test_TLWpMFXUprxFba` in `.env.ci`), or checkout 401s |
| `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | the real test-mode secrets |
| `GOOGLE_OAUTH_CLIENT_ID` | same as `.env.ci` (public client id) |
| `FIREBASE_*`, `GUEST_FIREBASE_APP_ID` | copy the values from `.env.ci`; add `FIREBASE_SERVICE_ACCOUNT_JSON` only if real push is wanted |
| `GIT_SHA` | written by `promote.sh` |

**Flags that must stay off or unset:**
- `ENABLE_TEST_PAYMENT_ROUTES`: **unset** (off). With it off, `POST /payments/test/simulate-capture` is refused. Never put it in `deploy/gcp-vm/.env.ci` either, because that file is baked into shipped images (F-350).
- `ADMIN_DEV_LOGIN`: **unset**. When set it enables the `dev-admin-token-<email>` bypass on admin sign-in, with no Google check. CI only.
- Do not set `NODE_ENV` by hand; the compose file runs the demo as `development` (guest OTP is always `123456`, any phone self-registers). That is acceptable for a driven demo, not for leaving unattended.

## 4. First deploy
1. Confirm CI is green on the `main` commit to ship and its images exist (`:<svc>-<full-sha>` for all 7).
2. From a laptop: `gcloud compute ssh <vm> --zone=<zone> --tunnel-through-iap --command "curl -fsSL https://raw.githubusercontent.com/balaforyou/Platform/<SHA>/deploy/gcp-vm/promote.sh -o ~/badminton-platform/deploy/gcp-vm/promote.sh && bash ~/badminton-platform/deploy/gcp-vm/promote.sh <SHA>"`. It pulls the 7 images, sets `GIT_SHA`, runs the migrate guard (use `sudo -E`; fails on `FAIL: stale image`), brings up the 6 services, waits for readiness, checks Caddy for HTTP-only, and runs `verify-deployment.mjs`.
3. If `promote.sh` has `https://elitecourts.duckdns.org` hardcoded for its verify step, a new domain needs that checked first (not confirmed here).
4. Keep scripts as files (`scp` then run). Windows `scp` adds CRLF: `sed -i 's/\r$//' <file>`.

## 5. Verify the stack (before seeding)
- `verify-deployment.mjs https://<domain> <SHA>`: all 6 PASS.
- `https://<domain>` loads with a valid certificate; the admin host loads admin-v2.
- `curl -i -X POST https://<domain>/api/payment/payments/test/simulate-capture` is refused (confirms the flag is off).
- `docker inspect` on identity-auth shows no `ADMIN_DEV_LOGIN`.

## 6. Seed the `csc` tenant (depends on PR C; confirm commands against the merged scripts)
Run against the `_demo` database through the internal key, from a container or tunnel that can reach the services:
1. `node scripts/provision-tenant.mjs --config scripts/tenants/csc.json` (tenant, 2 branches, 7 courts, hours, prices, hold policy, GUEST_BOOKING entitlement, OWNER user for the owner email). Run it twice; the second run must change nothing.
2. `node scripts/seed-demo-bookings.mjs` for sample bookings (fictional guests only).
3. Add `csc.<domain>` to `SITE_ADDRESS` first (section 2), then recreate caddy.
4. Read back with SQL through a script file (not a long `ssh --command`): tenant, branches, 7 resources, entitlements = GUEST_BOOKING only, one OWNER role.

## 7. Rehearsal on the VM
Owner sign-in with real Google on the admin host (first time this can be proven, see the plan), dashboard, awaiting payment, record cash and UPI, guest pay-at-venue booking, rename a court, apply pricing to all branches, change the logo, a holiday blocking a booking. Real Razorpay test checkout is the only online payment path (no simulate button on the deployed site).

## 8. Rollback and cautions
- `promote.sh <SHA> --rollback` restores the previous images and config.
- Never run the regression suite against this database; never leave a `docker-compose.override.yml` in `deploy/gcp-vm/`.
- Do not pass secrets as arguments to `sudo` (auth.log keeps the command line). Use stdin or a file.
- The VM's `docker-compose.yml` and `Caddyfile` can drift from the repo: compare them with the SHA's copies before trusting a deploy.
