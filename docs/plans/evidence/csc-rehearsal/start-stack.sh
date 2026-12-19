#!/usr/bin/env bash
# Starts the local stack for the csc rehearsal. Needs a Postgres whose database name ends in _demo
# (seed-demo-bookings.mjs refuses anything else), already migrated. Run from the repo root.
set -euo pipefail
export DATABASE_URL="${DATABASE_URL:?set DATABASE_URL to a *_demo database}"
export INTERNAL_SERVICE_KEY="${INTERNAL_SERVICE_KEY:-ci-internal-service-key}"
export NODE_ENV=development
LOGS="${LOGS:-/tmp/csc-rehearsal}"; mkdir -p "$LOGS"
start() { name=$1; shift; env "$@" node "services/$name/dist/index.js" >"$LOGS/$name.log" 2>&1 & echo $! >>"$LOGS/pids"; }
: >"$LOGS/pids"
start slot-engine PORT=3001
start tenant-management PORT=3003
start identity-auth PORT=3002 TENANT_SERVICE_URL=http://localhost:3003 ADMIN_DEV_LOGIN=true GUEST_DEV_LOGIN=true SLOT_ENGINE_URL=http://localhost:3001
start payment PORT=3004 SLOT_ENGINE_URL=http://localhost:3001 RAZORPAY_KEY_ID=rzp_test_dev RAZORPAY_KEY_SECRET=dev RAZORPAY_WEBHOOK_SECRET=dev
(cd apps/admin-v2 && ADMIN_DEV_LOGIN=true pnpm exec vite --host localhost --port 5175 --strictPort >"$LOGS/admin-v2.log" 2>&1 & echo $! >>"$LOGS/pids")
(cd apps/guest-member-pwa && pnpm exec vite --host 127.0.0.1 --port 5173 --strictPort >"$LOGS/guest.log" 2>&1 & echo $! >>"$LOGS/pids")
# :8080 must route /api/<service>/* to the service ports and everything else to :5173, exactly as the
# repo's Caddyfile does. Use Caddy (`caddy run --config Caddyfile.dev` with the upstreams on 127.0.0.1)
# or the repo's docker-compose.dev.yml; the walkthrough's guest steps talk to http://localhost:8080.
for p in 3001 3002 3003 3004; do for i in $(seq 1 60); do curl -fs "http://localhost:$p/health" >/dev/null && break; sleep 0.5; done; done
echo "stack up; pids in $LOGS/pids (kill them with: xargs kill < $LOGS/pids)"
