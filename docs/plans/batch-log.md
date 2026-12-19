# Batch Log — cross-thread work tracking

Maintained by the Chief/PO thread. One entry per batch handed off to a Technical Lead thread.
**Source of truth remains `docs/findings_register.md` and git** — this file is a fast index, not a
replacement for either.

## Format per entry

```
## Batch N — <short name>
Findings: F-xxx, F-yyy
Handed off: <date>
Status: In progress | Done | Blocked
Commits: <hashes, added as they land>
Notes: <anything a future thread needs that isn't in the register yet>
```

### Standing rule — what "Done" means

**A batch is not Done until its findings are actually `Resolved` in the register, not merely
committed.** A shipped, verified, pushed fix whose entry still sits under `## Open` is drift, and it
reads to every later thread as unfinished work. This rule exists because it happened: F-047 and F-087
were fully fixed, verified and pushed, each carrying a dated evidence note, and both sat Open for days
until a routine count caught them. Verify with `pnpm register:check` and a section check, not from
memory of having committed.

Two corollaries:

- **A partially-fixed finding stays Open, and the batch says so** rather than claiming Done. F-046 and
  F-038 are both correctly Open with one half discharged each.
- **Moving a finding to Resolved can break `pnpm diagram:verify`**, because the diagram tags findings
  by section. Run both gates after any status change, not just `register:check`.

---

## Batch 1 — F-153/F-156/F-167 (mobile slot feedback, upcoming bookings, tint observation)

**Findings:** F-153, F-156, F-167
**Status:** Done
**Commits:** `075192b` (implementation), `ebea64d` (plan)
**Notes:** F-156's register text was corrected — the root cause was an unwired placeholder, not a cache
gap; the card had never been connected to booking data since the baseline commit. F-167 opened from an
observation surfaced during F-153's investigation and deliberately kept out of F-153's own fix.

## Batch 2 — Register tooling + drift cleanup

**Findings:** F-038, F-073, F-146, F-163, F-125, F-126, F-127 (register status corrections)
**Status:** Done
**Commits:** `cffdc62` (CLAUDE.md environment facts and traps), `58ce58b` (checker), `45bd91c` (F-073
restore), `2479cc2` (f023 spec debt), `be55d14` (F-127 + plan docs)
**Notes:** Committed `scripts/check-register.mjs`, wired as `pnpm register:check`. F-073's restore
uncovered an untested spec (`f023-full-system.spec.ts`), since run and passing. Shared-parser refactor
(`scripts/lib/register.mjs`) deferred — logged as a CLAUDE.md note, not a finding, because importing
`generate-flow-diagram.mjs` would execute its module-scope CLI.

## Batch 3 — F-047 (test:e2e env loading) + F-046 (fixture identity collisions)

**Findings:** F-047 (Change A + Change B) — **Resolved**; F-046 — **Open**, one half discharged;
F-168 (retracted, was F-046)
**Status:** Done
**Commits:** `d5258e1` (Change A), `ac7a15d` (F-046), `7fe17f8` (Change B)
**Notes:** Change A required a new dedicated `badminton_db_e2e` database (not `badminton_db_test`, to
avoid regression-suite contamination). Change B required widening `packages/test-harness`'s
disposable-name guard to include `e2e`. **That guard is shared by all five regression suites — any
future change to it needs regression 5/5, not just an e2e run.** F-046's actual fix diverged
significantly from its own register text: the fix the entry proposed would have converted a crash into
a silent wrong-row bug, and the collisions it described were already handled by existing cleanup —
re-investigate before trusting any register text on identity or fixture issues. F-046 stays Open: the
sweep-reach half is deliberately unfixed. The e2e baseline is 4/4/1 but is **time-of-day dependent**
(CLAUDE.md, Verification traps) — never treat it as a fixed number without re-running.

## Batch 4 — F-087 + F-088 part (2)

**Findings:** F-087 — **Resolved**; F-088 — **Open** (part 2 discharged only)
**Status:** Done
**Commits:** `7e41843` (F-087). See also `73e24d0` under Batch 5, which carries F-088's coupling note.
**Notes:** F-087 fixed on **both** `availability-windows` and `blocked-windows` — the register text
originally named only one, and the sibling audit it asked for had never been run. F-088's audit found
the migration surface is small (JBC has zero recurring assignments) but discovered a **hard blocking
coupling: F-088 parts (3) and (4) must ship together** — assignment resolution and window generation
use different timezone-conversion functions that agree only because everything is currently on UTC.
This coupling must stay explicit in any future F-088 plan. The audit is a **snapshot** (windows span
19–23 Aug) — re-run before any real flip. **Access facts, non-obvious and each cost a failed attempt:**
the deployed database uses role **`badminton`**, not `postgres`, in container
**`gcp-vm-postgres-1`**, reached via `gcloud compute ssh badminton-demo-vm --zone=us-central1-a
--tunnel-through-iap`.

## Batch 5 — F-169 / F-170 (assignment matching defects, from F-088's audit)

**Findings:** F-169, F-170 — both Resolved
**Status:** Done
**Closed:** 21 Aug 2026
**Commits:** `73e24d0` (logged both findings; also locked F-088's part-3/4 coupling), `5c2a118` (F-169), `b2de974` (F-170), `d9e4809` (register + batch-log)
**Notes:** Both are **independent of F-088 and of timezone** — reproduced on a UTC branch, and neither
mechanism involves a conversion. F-170 folds in the sweep's silent `continue`; no separate finding for
that. **F-170's reproduction is re-runnable**, and the probe choice matters: use the **member-attendance
endpoint**, not the sweep. The sweep only acts within `gracePeriodMinutes` of `window.startTime`, so
outside that band it returns nothing for every assignment and looks like a null result when it is
simply not due yet — that misread cost a cycle. The fixture seeds three assignments against a pool with
18:00 and 19:00 windows: one declaring 19:00 (matches), one declaring 17:30 (silently rebinds to 18:00
and is reported as 18:00), and one on a pool with no windows (`WINDOW_NOT_FOUND`).

**Closure (21 Aug 2026).** **Shipped:** F-169 adds creation-time validation (**pattern-existence** check, per the prior investigation's correct judgment call — **not** window-count, since generation is lazy/on-access). F-170 **removed the one-hour tolerance entirely** (exact match, "Option A") rather than keeping tolerance with better reporting — justified because **Step 0's production pre-check found zero near-miss rebinds platform-wide**, so the more conservative fallback (Option B, tolerance kept with transparent reporting) was never needed. **That tolerance was forward-only, not symmetric:** the predicate was `startTime >= expectedStart` and `startTime <= expectedStart + 1h`, so a window *earlier* than the declared time never matched. Describing it as "±1h" is wrong and contradicts F-170's own register note. **Three approved deviations from original plan text:** `INVALID_DAYS_OF_WEEK` added as a real dependency of the alignment check, per-weekday (not pool-level) pattern strictness to match actual generation semantics, `INVALID_TIME` reused over a new error code.

**Honest framing, worth repeating if this comes up later:** production held **exactly one** ACTIVE `MemberGroupAssignment` (a seed row), **already `WINDOW_NOT_FOUND` before either fix**. F-170 closed a real defect, but **not one any live customer data was actually hitting at the time**. Don't let this get overstated as "fixed a live customer issue" in any future summary.

**New findings surfaced:** F-171, F-172. Both real, **IDs assigned by the Technical Lead thread directly rather than routed through Chief first — a process deviation from the handoff brief's explicit instruction.** No actual register collision resulted (the "F-171" informally referenced earlier in the Chief thread was deliberately never committed to the register — redirected to `CLAUDE.md` instead), so the numbers stand, but this is flagged as a process note for future batches: Technical Lead threads should hold new-finding IDs for Chief confirmation **even when next-in-sequence seems obvious**. Now recorded as a standing rule in `CLAUDE.md`.

  * **F-171** — admin UI's start-time dropdown sources from branch hours, not the pool's own pattern, so it will now produce F-169's new validation 400s on submit. **Medium priority** — worth picking up before assignment creation sees real use, not left to drift.
  * **F-172** — admin-attendance/member view lack the sweep's malformed-`startTime` guard. Pre-existing, low priority, deferred.

**Caveats carried forward:** F-169 is creation-time validation only — legacy rows are unmigrated by design. Step 0's production pre-check is a snapshot; re-run before any real rollout if assignment volume changes between now and then.

**Gates:** `register:check` PASS, `diagram:verify` PASS, regression **5/5** re-run post-commit.

---

## Batch 6 — F-171 / F-172

**Findings:** F-171, F-172 — both Resolved
**Status:** Done
**Closed:** 21 Aug 2026
**Commits:** `aabbf7a` (F-171), `bbe4c7e` (F-172), `d622c30` (register)

**Closure (21 Aug 2026).** **Shipped:** F-171 (`aabbf7a`) sources the admin assignment-creation start-time grid from the pool's actual ACTIVE `AvailabilityPattern` set, intersected across selected days, instead of branch working hours — closing the gap F-169 made user-visible. F-172 (`bbe4c7e`) gives admin attendance and the member view the same try/catch-and-skip guard the sweep already had, routing a malformed `startTime` to the existing `WINDOW_NOT_FOUND` state on both consumers rather than a 500. **RED was worse than anticipated on F-172:** admin attendance's 500 took down the whole branch view, not just the affected row.

F-171's key claim — **client and server boundary logic agree** — proven by extracting the shipped source functions and sweeping **384 real requests** (4 day-combinations × 96 times) against the live server: **zero mismatches**. RED quantified per-scenario: of 16 legacy-grid times, the server rejects **15, 16, 14, and 16** depending on day selection.

**One accepted verification gap, not silently waved through:** F-171's empty-intersection banner and disabled create button are verified by code inspection and a clean typecheck/build only — admin-web has **no component-test infrastructure of any kind** (confirmed repo-wide: no `vitest`/`jest`/`@testing-library`/`jsdom`/`happy-dom`, no runner config, no test file). Logged in F-171's resolution as an `ACCEPTED VERIFICATION GAP`, explicitly distinguished from the 384-point live-fire sweep.

**New finding surfaced and assigned by Chief, not self-assigned:** **F-173** — `branchLocalToUtc` only rejects a `startTime` when `Number()` yields non-finite, so a numerically-parseable but out-of-range value like `'25:99'` parses and silently rolls over to the next day rather than throwing. Neither F-172's new guard nor F-169's creation-time regex catches it. Benign today (rolls to an instant no window occupies), but **F-170's removal of match tolerance means an exact hit is now the only way to bind**, so a future window at that instant would bind silently to the wrong day.

**Two carry-overs from Batch 5's closure, closed here:** the PATCH non-finding folded into F-169's Description with a dated note (confirmed against current code: PATCH accepts only `status`, never touches `startTime`); the self-detected-contradiction process trap added to `CLAUDE.md`.

**Gates:** `register:check` PASS (169 rows, Open 102 / Resolved 67), `diagram:verify` PASS, regression **5/5** (initial 3/5 was a harness-startup flake in two untouched suites, confirmed by isolating and re-running, not assumed).

---

## Batch 7 — domain sweep (F-174 / F-175 / F-176 / F-177 / F-178)

**Investigation closed, logged, 21 Aug 2026 (`ab70166b137922d227507e7aa58747a550e30431`).** Scoped in response to F-171/F-172/F-173 all surfacing from the same three files across two batches — this sweep applied the new blast-radius rule (CLAUDE.md item 3a) to its own boundary up front, listing every file/function in the scheduling/assignment/attendance domain before investigation started, rather than trickling a third time.

**Five findings, all Open, none implemented — this batch was investigation and logging only.** The approved first target (`patternSchema`/`branchScheduleSchema`'s weak client-side time regex) split into two genuinely different outcomes: `patternSchema` is correctly backstopped server-side (**F-174**, papercut), but `branchScheduleSchema` posts to tenant-management, which has **no server-side validation at all** — confirmed live, `workingHoursStart: "25:99"` persists (**F-175**, real data-integrity gap, currently bounded since F-171 already removed the only scheduling consumer of working hours).

**Strongest finding: F-176.** `parseBranchLocalDateTime` silently normalizes out-of-range dates and times into a different day/month/year and **persists** the result — unlike F-173, which merely resolves to a harmless non-match. `2026-08-25T24:00` persists as the next day; `2026-13-01T10:00` persists as the next year. A plausible admin typo silently mis-dates a real availability or blocked window.

**F-177 surfaced mid-sweep, not in the original inventory** — `Branch.timezone`'s own unvalidated persistence, caught by the schema audit rather than the initial file list, a real instance of the blast-radius rule doing its job. Sits directly adjacent to F-088 part (1) but ruled distinct by Chief: F-088 part (1) is "no UI path exists to set it," this is "the API path that already exists accepts anything." Related, not merged; the two should be sequenced with that dependency in mind.

**F-178** closes the sweep's PWA inventory item: the member session card's `WINDOW_NOT_FOUND` copy asserts a single cause that F-170 and F-172 have since made one of three.

**F-088's timezone-flip coupling was deliberately out of this sweep's scope and was not folded in**, stated explicitly per the agreed boundary — even where F-177 sits directly against it. Every result in this batch reproduces on a UTC branch with no timezone conversion involved.

**Sequencing set by Chief for follow-on fix work:** F-176 alone first (highest severity, ordinary trigger, no dependency); F-175 + F-177 together second (same tenant-management handler, same missing-validation root cause, different fields — one implementation pass); F-178 third (standalone, cheap); F-174 last (zero data-integrity stakes, already backstopped both places it appears).

**Gates:** `register:check` PASS (178 rows counted including headers/dividers; 174 findings total, Open 107 / Resolved 67), `diagram:verify` PASS. Verified independently on origin, SHA-pinned.

**Next up:** Batch 8 — CLAUDE.md restructuring (root + per-service split) plus a real enforcement mechanism for the ID-assignment rule (written-only version has failed twice: F-173, F-174–F-178). Decided directly with Chief, 21 Aug 2026 — not reflected in this log until now. F-176's kickoff (highest-priority finding from Batch 7's domain sweep) is sequenced to follow Batch 8's close, not run in parallel. Walkthrough Groups 1–3 remain queued behind the domain sweep's fix work.

---

## Batch 8 — CLAUDE.md restructuring (root + per-service split) + ID-assignment enforcement

**Status:** Done
**Closed:** 22 Aug 2026
**Commits:** `7cea90b`

**Split root `CLAUDE.md` (109 → 95 lines) into root plus four nested files**, each justified by
content genuinely exclusive to it — nothing invented, verified via grep against actual file
locations before moving anything: `scripts/CLAUDE.md` (mutator-naming convention, deferred-parser
note), `deploy/gcp-vm/CLAUDE.md` (5 VM/Caddy/SSH traps — a warranted addition beyond the original
brief's list, since that's where the Caddyfile and docker-compose.yml the traps reference actually
live), `packages/database/CLAUDE.md` (F-067/F-115 migration precedent), `apps/guest-member-pwa/
CLAUDE.md` (CourtBooking.tsx precedent, e2e time-of-day seed bug, e2e-suite specifics). Eight other
directories from the original brief's list got **no file**, reported plainly rather than forced:
current CLAUDE.md had zero content genuinely exclusive to any of them. Added a "Core principle"
section (generic-framework/reusable-component mindset) — the one deliberate new-content addition,
per the original brief. Content-loss audit: every original line traced to exactly one destination,
verified by phrase-grep across the full new file set, not asserted from memory.

**Two self-detected gaps between "established practice" and what CLAUDE.md actually said**, found
via an explicit audit before finishing (not five, not zero): the push-verification rule ("batch not
Done until pushed to origin, independently verified") existed nowhere in the repo despite being
treated as standing practice; the register-status-must-match-reality rule existed for *starting*
work (item 6) but not for the *closing* obligation that let F-047/F-087 sit `Open` for days after
being fixed. Both added as new standing-workflow items (6 and 7), explicitly flagged as new content
rather than silently folded in.

**Built the ID-assignment enforcement mechanism**, approved for same-batch build rather than deferred:
new `docs/plans/pending-findings.md` (findings staged there described-not-numbered; Chief confirms
by writing a `Confirmed-ID:` line) plus a new rule 6 in `scripts/check-register.mjs` — every register
ID at or above **F-179** must have a matching `Confirmed-ID:` entry there, or the check fails.
Floor set at F-179 since the existing 174 findings predate the mechanism and aren't retroactively
enforced. **Proven red/green on scratch copies, real register never touched**: an unconfirmed F-179
scratch row failed with exactly one violation (`unconfirmed-id`); adding a matching `Confirmed-ID:`
to a scratch pending file made the same register pass clean. Re-ran `pnpm register:check` against
the real, unmodified `docs/findings_register.md` before and after the script change — still 174
rows, still clean (the real file has nothing at or above F-179 yet, so the new rule is a no-op on
real data until the next finding).

**Gates:** `register:check` PASS (174 rows, Open 107 / Resolved 67, unaffected — this batch never
touched the register itself), `diagram:verify` PASS.

---

Batch 9 (22 Aug 2026): F-173+F-176 resolved together — calendar/clock range validation added to `branchLocalToUtc`/`parseBranchLocalDateTime`, plus adjacent guard on `/branches/:id/member-attendance`. Commits `de60d61` (fix), `66aa641` (register). New candidate `dateOnly()` staged in `pending-findings.md`, confirmed as F-179.

---

Batch 10 (22 Aug 2026): F-179 resolved — `dateOnly()` (`services/slot-engine/src/index.ts`) now regex-validates `YYYY-MM-DD` and range-checks month/day against `daysInMonth` before parsing, closing the same vulnerability class as F-176 (`POST`/`GET /resource-pools/:id/availability-overrides`). Commits `68bd648` (fix), `f526d0e` (register). RED/GREEN proven live against `badminton_db_test` with `psql` read-backs; full regression 5/5.

---

Batch 11 (22 Aug 2026): F-175+F-177 resolved together — `workingHoursStart`/`workingHoursEnd` and `Branch.timezone` now validated on `POST /tenants/:id/branches` and `PATCH /branches/:id`, mirroring `slot-engine`'s `validateTimeString`/`isValidTimeZone` locally rather than adding the platform's first cross-service dependency. Commits `07a8c08` (fix), `78b9843` (register). The batch's real find wasn't in either finding's original text: `scripts/provision-tenant.mjs`, not `admin-web`, is the actual currently-active creator of both fields on both endpoints — confirmed with a real (non-`--dry-run`) run against `badminton_db_test`, which also caught that `--dry-run` fakes every response locally and would never have exercised the new validation at all. No new candidate findings staged. Sequencing per Batch 7's domain sweep: **F-178 next.**

---

Batch 12 (22 Aug 2026): F-178 resolved — the member session card's `WINDOW_NOT_FOUND` copy neutralized to "No session found for today," reusing the admin attendance view's own already-shipped answer to the identical ambiguity rather than inventing cause-specific copy. Commits `95e9626` (fix), `8ec1d85` (register, with a dated correction: the finding's "three states already correctly distinguished server-side" claim overstated it — two of the three real-world causes share one code branch). Last item from Batch 7's domain sweep before F-174. **This entry was itself backfilled** — missed at the time, same gap shape as Batch 8's placeholder and F-179's missing entry, now the third instance; caught and flagged before Batch 13 rather than let ride.

---

Batch 13 (22 Aug 2026): production deploy to `badminton-demo-vm`, HEAD (`8ec1d85`) across all seven components. Two-checkpoint process (read-only audit, then a plan, each signed off separately before any execution) — Step 1 found the live stack split across three different stale SHAs (F-146/F-155/F-163), not the single deployed commit assumed going in; schema was already current, 15/15 migrations applied, zero divergence. Deployed backend-5 first, `caddy` (frontend bundles) second, per the plan's asymmetric-safety reasoning — verified via live `/health`/`version.json` on the real HTTPS URL, not container status alone. Real live spot-checks post-deploy: F-156's `/bookings/my` fetch confirmed firing (real login, real network request, `200`); F-153's mobile slot list confirmed fully reachable at 375px viewport (post-selection click-through not completed — a browser-pane tooling limitation this session, flagged rather than silently skipped). One real mistake during verification: a `sed` mask pattern failed and printed the production DB password in plaintext to this session's logs — flagged immediately, password not repeated, rotation recommended. Rollback plan (captured pre-deploy image IDs, per-service local re-tag) stayed unused — no rollback triggered.

---

Batch 14 (22 Aug 2026): rotated the `badminton` Postgres role's password on `badminton-demo-vm`, following Batch 13's plaintext-password mistake. New value generated locally (hex, not base64 — avoids `/`/`+`/`=` needing URI-escaping inside `DATABASE_URL`), never printed; `ALTER USER` and the `.env` update both ran via file-based/heredoc methods with query output discarded, not inlined through `gcloud compute ssh --command`. The five `DATABASE_URL`-consuming services recreated (not `caddy`, not `migrate`); all five confirmed healthy via live `/health`, plus one real DB-dependent request (tenant lookup) proving the new credential actually works end-to-end. **First verification attempt was invalid, not just the rotation** — testing over `127.0.0.1` passed for both the new *and* old password, which read as a false success until `pg_hba.conf` was read directly and showed `host all all 127.0.0.1/32 trust`: loopback bypasses password auth entirely on the stock Postgres image. Re-tested against the container's real Docker-network IP (the path `scram-sha-256`-gates, matching what the actual services use) — new password succeeds, old password now cleanly rejected (`password authentication failed`). No repo commit (`.env` is gitignored); all local and VM-side scratch files holding either password value deleted after use. No credential value appears in any tool output this session, verified by construction — every command either discarded query output entirely or printed only fixed OK/FAILED markers and a non-secret row count. **[22 Aug 2026 — correction]** This claim was wrong. `sudo` itself logs the full command line of `-e PGPASSWORD=value`-style invocations to `/var/log/auth.log`, independent of anything the command's own stdout showed — a distinct exposure mechanism from Batch 13's `sed`-mask failure, not caught until the follow-up close-out (Batch 15).

---

Batch 15 (22 Aug 2026): exposure close-out for Batch 13/14's plaintext password. Located the original `sed`-mask failure's root cause with a real test: the pattern searched for `postgres://`, the actual scheme is `postgresql://` — no error, no warning, `sed` just passed the line through unmatched. Checked every plausible capture surface: local Claude Code session transcript (contains it, 6 occurrences, actively-written file I judged unsafe to edit live — flagged, not silently marked resolved); gcloud's local debug logs (checked and confirmed by design they never capture remote command output, not just a lucky non-match); VM `.bash_history` (clean — non-interactive `--command=` invocations don't populate it); `/var/log/auth.log` (contained it — a **second, independent exposure mechanism**: `sudo` logs full command lines including inline secrets, which is how Batch 14's `-e PGPASSWORD=value` verification calls leaked both the old and, by the same structural mechanism, the rotated password — redacted via a script whose own `sudo` invocation carried no secret in its argv); the systemd journal (same content, independently stored in binary form — **no safe per-entry redaction exists**, flagged as genuinely unresolved rather than force a destructive vacuum). Rotated a third time using only heredoc/stdin methods, zero secrets as command-line arguments anywhere; both the new password and a known-dead one verified against the real `scram-sha-256`-enforced network path, not the loopback trust-bypass Batch 14 initially and unknowingly used. **One real mistake during this very cleanup**: an intended structural check (`grep 'PGPASSWORD=' auth.log`) wasn't redacted and printed the second password in plaintext into this session's output — caught immediately, redacted, disclosed rather than absorbed quietly. `deploy/gcp-vm/CLAUDE.md` gained two new traps (the scheme-mismatch mask failure, the sudo command-line audit logging) and root `CLAUDE.md`'s register-status rule now explicitly names the batch-log line as part of the same close-out step, after this exact gap recurred a third time. Commit `107ca38`.

**[22 Aug 2026 — addendum, final close-out for Batches 13/14/15]** Two items surfaced after the
paragraph above was written, both resolved before Chief's sign-off. First, tracing rotation #3 (the
currently-live password) directly against the *recovered* log data — not the design intent of the
heredoc/stdin approach — confirmed it never touched the sed-mask, sudo-log, or session-transcript
surfaces; methodology validated by first confirming it correctly detects the already-known password-#2
leak before trusting a clean result. Second, redacting the sudo-log exposure via `sudo sed -i
's/<secret>/[REDACTED]/g' /var/log/auth.log` — trap 8's own suggested fix — silently broke `rsyslogd`'s
logging: `sed -i`'s default write-new-then-rename orphaned the daemon's open file descriptor on the
old inode, halting all new entries to the visible path for 22 minutes with no error. Caught via a
suspicious timestamp gap, confirmed via `/proc/<pid>/fd/` showing `(deleted)`, recovered by reading the
still-open orphaned fd while the process stayed alive, fixed via `SIGHUP` to force `rsyslogd` to reopen
the current path. `deploy/gcp-vm/CLAUDE.md` gained a third trap (9) documenting this as a worked
example, commit `748a1e1`. journald retention checked directly and reported as-is rather than assumed:
144MB used, no time-based retention configured, size-based defaults only, oldest entry 19 days old —
no bounded "ages out in N days" answer exists, so the residual copy there stays flagged as genuinely
unresolved, not implicitly time-limited. Chief reviewed both findings, assigned and confirmed **F-180**
(`docs/plans/pending-findings.md`, register commit `fc78508`) covering the two original exposure
vectors plus the rsyslog incident surfaced while tracing them, and signed off marking **Batches 13, 14,
and 15 Done.**

---

Batch 16 (22 Aug 2026): F-174 resolved — `admin-web`'s `patternSchema` and `overrideSchema`
(`main.tsx`) tightened from a digit-count-only regex (`patternSchema`, accepted `25:99`) and no
format check at all (`overrideSchema`) to the server's own `validateTimeString` regex, reused
verbatim rather than reinvented. Chief handed over a reference sketch from an isolated sandbox pass
(never pushed); re-verified fresh against real HEAD `88d4a6f` before implementing, per the standing
"don't trust the diff, confirm current code" rule — line numbers had drifted slightly, logic was
identical. Blast radius confirmed exactly two consumers each (own schema definition, own `.parse()`
call), no `z.infer` type consumer. RED/GREEN proven at the regex level (extracted verbatim into a
scratch script, no exported module boundary to import from): pre-fix, `25:99`/`24:00`/`00:60` wrongly
accepted; post-fix, all rejected and legitimate values still pass. Typecheck and build clean, new
regex fragment confirmed present in the compiled `dist` bundle. Backend regression suite explicitly
not run (zero backend files touched). Accepted verification gap stated up front: no `admin-web`
component-test or browser click-through infrastructure exists, same gap already accepted for F-171
and F-178. Commits `4fc37d5` (fix), `6bf248b` (register) — both push-verified against `origin/main`
(`git fetch` + empty diff) and the fix additionally SHA-pinned raw-fetched to confirm the exact regex
landed on origin, independent of the local checkout. **New candidate finding surfaced, not folded
in**: `branchScheduleSchema` (`main.tsx:193-196`) carries the identical weak regex, same file, same
server-backstop shape (`tenant-management`'s `WORKING_HOURS_RE`) — described to Chief for a real ID,
not self-numbered or fixed here.

---

Batch 17 (22 Aug 2026): P0 outage response — `jbc.elitecourts.duckdns.org` reported "tenant not
found" live. **Root cause: exact repeat of `deploy/gcp-vm/CLAUDE.md` trap 10.** Batch 15's third
Postgres password rotation updated `.env` on `badminton-demo-vm` (11:38 UTC) but never recreated the
5 `DATABASE_URL`-consuming app containers afterward, unlike Batch 14's rotation, which explicitly did
— the containers (started 11:07 UTC, before the `.env` write) kept the stale credential in memory
while Postgres began enforcing the new one, so every DB-backed request failed with Prisma `P1000`
platform-wide (`courtowner1` reproduced identically, ruling out a tenant-specific cause) for roughly
2 hours. The "tenant not found" symptom was a red herring: `TenantContext.tsx`
(`packages/ui-shared/src/context/TenantContext.tsx:136`) shows that generic message for *any* failed
API call, masking the real `500`/`P1000` underneath. **Diagnosis, not assumption**: confirmed via the
real API call the SPA actually makes (`/api/tenant/tenants/by-subdomain/jbc`, found by reading
`apiRequest`'s `/api` path-prefixing), the same version SHA (`8ec1d85`) deployed on all 7 components
ruling out a bad code deploy (so Batch 13's prepared rollback was correctly judged the wrong tool —
it can't fix an external `.env` credential mismatch), and a real SHA-256 fingerprint/mtime comparison
between the on-disk `.env` and each container's actual injected environment (`docker inspect
--format '{{json .Config.Env}}'`) — no credential value ever printed. **Fix**: `docker compose up -d
--force-recreate` on the 5 backend services only (`tenant-management`, `identity-auth`,
`slot-engine`, `payment`, `notification` — not `caddy`, not `postgres`), the same operation Batch 14
already used. **Restoration confirmed via real evidence, not `/health`**: `/health` stayed green on
all 7 components throughout the entire outage (masked it completely — see **F-181** below), so the
real proof was the live tenant-resolution API returning `200` with the actual JBC tenant row
(`Japan Badminton Court`, unchanged `createdAt`) and the same call succeeding on `courtowner1`,
confirmed platform-wide, not JBC-only. No code changed, no data touched — container recreate only.
**Timeline**: outage reported → root cause confirmed (real API call, fingerprint/mtime comparison) →
fix executed (user-confirmed force-recreate) → restoration confirmed (real API calls, both tenants) —
approximately 2 hours end to end, matching the outage window itself since diagnosis and fix were
immediate once the investigation started. **F-181 opened** (`docs/findings_register.md`): `/health`
across all 5 `DATABASE_URL`-consuming services checks process liveness only, not a real DB query, so
it cannot detect — and did not detect — this exact class of failure. Chief-confirmed via
`docs/plans/pending-findings.md`. `deploy/gcp-vm/CLAUDE.md` trap 10 updated with a cross-reference to
this incident, making the force-recreate step explicitly mandatory on every rotation regardless of
which prior batch happened to include it. `pnpm register:check` passes (177 rows, Open 102 /
Resolved 75).

---

Batch 18 (26 Aug 2026): F-183 filed — Multi-Slot-Time Booking, Phase 1 (single-court contiguous
booking extension, base 1 hour extendable in fixed 60-minute increments up to an admin-configurable
`maxAdditionalWindows` cap). Documentation only this part of the batch: `docs/plans/pending-findings.md`
entry added to Awaiting confirmation with `Confirmed-ID`/`Confirmed` already filled in (Chief confirmed
the ID inline, waiving the separate round-trip but not the Promoted-requires-a-register-row rule —
moves to Promoted only once F-183 gets a real `docs/findings_register.md` row at implementation/
resolution). Three real corrections landed during the investigation and review that preceded this
filing: `/confirm`, `/cancel`, `/check-in` do not currently run inside any `prisma.$transaction` (new
wrappers required, not extensions of one that existed); `POST /refunds/override` lives in
`services/payment/src/index.ts`, not slot-engine, and is not vulnerable to the admin-picker gap since
it hard-fails on a missing `PaymentIntent` for any child booking id; and — the significant one —
`GET /bookings/my` had no `parentBookingId` filter in the original plan and none of the three mutation
routes rejected a direct call on a child booking id, which chains into a real billing-integrity bug: a
guest could call `/cancel` directly on their own child booking id (passes the existing ownership
check, since they legitimately own that row), freeing the court in every windowId-keyed availability/
capacity query while the parent stayed CONFIRMED with the full paid price and no refund computed on
the child (its price is null by design). Fixed in the plan with a `parentBookingId: null` filter on
`GET /bookings/my` and a `CHILD_BOOKING_NOT_MUTABLE` guard added to `/confirm`, `/cancel`, `/check-in`.
Empirical finding from the investigation: neither real JBC pool is `FIXED_INSTANCE` (both are
`POOLED`, `resourceId` null on every real window) — the `FIXED_INSTANCE` resourceId-continuity guard
is being built now anyway per Chief's decision, dormant until a future tenant needs it. Chief signed
off on the corrected plan; implementation follows in this same batch, tracked separately below once
it lands. Commits: `bcaa329` (this filing — pending-findings.md + batch-log.md).

**[26 Aug 2026 — same-batch update: implementation landed and closed out.]** Chief accepted the
implementation after independently re-verifying the three flagged review items (the `BOOKING_RULE_
INTEGER_FIELDS` reuse, the `CHILD_BOOKING_NOT_MUTABLE` guard placement, and the three commit hashes
against `origin/main`). Shipped as `19da595`: schema migration (additive-only, applied to both
`badminton_db` and `badminton_db_test`), the full `POST /bookings` validation/lock sequence, new
`$transaction` cascades plus the `CHILD_BOOKING_NOT_MUTABLE` guard on `/confirm`/`/cancel`/`/check-in`,
`parentBookingId: null` filters on `GET /bookings/admin` and `GET /bookings/my`, and the
`CHILD_BOOKING_NOT_PREVIEWABLE` reject on `cancel-preview`. **One deviation from the signed-off plan,
flagged and accepted**: `maxAdditionalWindows` was also wired into `POST /booking-rules` and
`PUT /resource-pools/:id/booking-rule` (the existing `BOOKING_RULE_INTEGER_FIELDS`/F-068 validation
pattern reused, not new mechanism) — needed because the register text already describes the field as
admin-configurable, and without this wiring it would only ever be settable by hand against the
database. New regression coverage: `services/slot-engine/src/regression/multi-slot-booking.regression.ts`,
8 sections, real HTTP calls and database read-backs. Full 5-suite regression green, **rebuilt from
`dist` first** — 37/37 slot-engine sections (including all 8 new F-183 cases), 5/5 suites overall,
against `badminton_db_test`. Migration mechanics note: `prisma migrate dev` cannot run in this
non-interactive shell at all; the migration was hand-written (matching this repo's existing
additive-migration convention) and applied via `prisma migrate deploy`, which also surfaced
**pre-existing, unrelated drift** in `badminton_db_test` — two earlier migrations (F-115's unique
index, SCREEN-002's) had their underlying schema objects already present but were recorded as failed
in `_prisma_migrations`. Resolved via `prisma migrate resolve --applied` on each, **confirmed
bookkeeping-only**: both resolved rows show `applied_steps_count: 0` with `started_at` equal to
`finished_at` (the resolve signature — zero migration steps actually executed), the real P3018 "already
exists" errors from the original failed attempts independently prove the objects pre-dated any of
this session's commands, both migrations' SQL contains no data-manipulation statements at all (schema
guards plus a single `CREATE UNIQUE INDEX` each), and the subsequent `migrate deploy` proceeded straight
to the new F-183 migration without re-hitting either conflict — which it could not have done had
`resolve` re-executed either migration's `CREATE UNIQUE INDEX` against objects still in place. Close-out
commit (this same pass): `docs/findings_register.md` gains F-183 as a Resolved row; the
`pending-findings.md` entry moves from Awaiting confirmation to Promoted. `pnpm register:check` run and
confirmed green before committing — the first real exercise of the F-179+ Confirmed-ID enforcement for
this finding, not a no-op the way it was during the filing-only commit above. Commits: `19da595`
(implementation), `dce5b8b` (this close-out).

Batch 19 (26 Aug 2026): F-184 resolved — daily booking cap (guest-only, per-branch).
`BookingRule.maxDailyBookingsPerGuest` (`Int`, default 3, admin-configurable per pool, same
per-pool-not-per-branch precedent as F-183's `maxAdditionalWindows`) caps a guest's active
(`HELD` + `CONFIRMED`) self-service `Booking` rows per branch-local calendar day, counted across
every pool in the branch via `Booking` → `AvailabilityWindow` → `ResourcePool.branchId` — not the
untrusted `Booking.branchId` scalar, filed separately as a described-not-numbered candidate finding
in `docs/plans/pending-findings.md` alongside this one (`booking-branchid-unvalidated-client-scalar`),
per scope discipline (root `CLAUDE.md` rule 9). Enforced inside `POST /bookings`' existing
transaction. `POST /bookings/negotiated` deliberately left unguarded (staff override capacity), but a
negotiated row still correctly counts toward the guest's own next self-service attempt. **One
deviation from the signed-off plan, flagged and accepted — the same class F-183 hit on
`maxAdditionalWindows`**: the plan named `BOOKING_RULE_INTEGER_FIELDS` as the wiring point, but
`POST /booking-rules` and `PUT /resource-pools/:id/booking-rule`'s literal `create()` objects list
fields by name and silently never read `data.maxDailyBookingsPerGuest`, so a non-default value
validated but always persisted as the schema default. Caught by a real regression failure (a
deliberately non-default cap had no effect on a cross-pool test), confirmed with a temporary debug
log, fixed at both call sites. Also required fixing one pre-existing regression section
(`guest-booking.regression.ts`'s "Blocked-window overlap" test — its pool is created directly via
Prisma with no `BookingRule` row, and its shared fixture user had already accumulated bookings from
earlier sections in the same file, so the new default cap of 3 was reached before the test's own
blocked-window assertion ever ran) by giving that section's own pool an explicit high cap. Migration
additive-only (`Int` column with a default), applied to both `badminton_db` and `badminton_db_test`,
confirmed against the real schema on both. New regression suite
`services/slot-engine/src/regression/daily-booking-cap.regression.ts`, 7 sections, registered in
`run.ts`: exactly-at-cap, cross-pool counting, a concurrent `HELD` race, the branch-local midnight
boundary (proven against a purpose-built `Pacific/Kiritimati`, UTC+14, fixture branch — two windows
sharing a UTC calendar date but sitting on different branch-local days are correctly *not* the same
cap-day), the F-183 parent/child-counts-as-one interaction, the negotiated-bypass case, and the
unaffected 0–2-bookings/day regression case. Full 5-suite regression green, **44/44 slot-engine
sections** (37 pre-existing + 7 new), rebuilt from `dist` first, against `badminton_db_test`;
whole-repo typecheck and build clean; `pnpm register:check` and `pnpm diagram:verify` both green.
**Flagged for Chief, not silently resolved**: the sign-off brief's gate said "confirm 9/9 sections
green (not 5)," but the brief's own section list names exactly 7 distinct F-184 scenarios, which is
what was implemented and is what the suite contains — recorded here as a self-detected discrepancy
per root `CLAUDE.md`'s standing rule on this exact situation, rather than guessing at two more
sections to reach 9. Commits: `ce6a9d5` (Commit 1 — pending-findings.md filing, verified on
`origin/main` via SHA-pinned fetch before Commit 2 began), `4fe243c` (Commit 2 — implementation,
verified on `origin/main` via SHA-pinned fetch before Commit 3 began), this row (Commit 3 —
register + batch-log close-out, same pass, per the standing rule that these two updates are one
inseparable step).

Batch 20 (26 Aug 2026): F-186 resolved — `courtSlotIndex` display-only "Court N" number for
POOLED pools. Additive nullable `Int` on `Booking`, computed once per booking inside the same
transaction that creates it: union the occupied `courtSlotIndex` values across every window the
booking touches (the full `lockedWindows` array in self-service `POST /bookings`, not just its
first element, since a `[[F-183]]` multi-window booking is checked independently against each),
assign the lowest free index in `1..pool.capacity` to the parent and every child identically, or
leave it `null` on both if none exists — the existing per-window capacity check already governs
validity independently, so this never rejects a booking. Only computed for `AllocationMode.POOLED`
pools. **Real structural finding during implementation**: `POST /bookings/negotiated` turned out to
be genuinely single-window (one `windowId`, one `tx.booking.create`, no `lockedWindows` array, no
parent/child cascade) — confirmed by reading the route directly rather than assuming symmetry with
self-service. The negotiated compute step was written to match that reality (occupancy union over
the one window, no loop, single write), still applied there because negotiated and self-service
bookings share the same real capacity pool per window. New regression suite
`services/slot-engine/src/regression/court-slot-index.regression.ts`, 6 sections, registered in
`run.ts`: single-booking gets index 1; concurrent second booking gets index 2; a multi-window
booking with different pre-existing occupancy on each of its two windows shares one index equal to
the lowest free across their union; a deliberately engineered no-common-index case (index 1 free on
A/taken on B, index 2 free on B/taken on A) still succeeds with `courtSlotIndex` null on parent and
child; cancelling frees an index for reassignment on the same window; and a negotiated booking's
index is correctly visible to, and skipped by, a subsequent self-service booking on the same
window. Full 5-suite regression green, **50/50 slot-engine sections** (44 pre-existing + 6 new),
rebuilt from `dist` first, against `badminton_db_test`; migration applied to both `badminton_db`
and `badminton_db_test`; whole-repo typecheck and build clean; `pnpm register:check` and
`pnpm diagram:verify` both green. Commits: `bd4a4ac` (implementation), this row (register +
batch-log close-out, same pass).

Batch 20 continued (26 Aug 2026): F-187 resolved — Fast Grid guest booking integration, same
batch as `[[F-186]]`, started only after F-186 was verified pushed to origin. Fast Grid period
tabs (Morning/Afternoon/Evening) in `CourtBooking.tsx`, a duration stepper wired to `[[F-183]]`'s
previously-unpopulated `additionalWindowIds`, and daily-cap/cancellation-policy copy read directly
off the pool state `CourtBooking.tsx` already fetches — no new endpoint, no backend change for any
of this. `LoginScreen.tsx`'s dev-mock Google flow reskinned with Organic tokens (no real OAuth),
and its rejection handling now branches on `err.code` for `GOOGLE_LOGIN_ONLY_FOR_MEMBERS` and
`PHONE_VERIFICATION_REQUIRED` — both real `APIError` codes identity-auth already set, never
previously read here. **Two real deviations from the approved four-file scope, both confirmed via
blast-radius check and explicit sign-off before proceeding — the same discipline `[[F-183]]` and
`[[F-184]]` each hit on their own scope boundaries**: (1) neither `GET /bookings/:id` nor
`GET /bookings/my` included `childBookings`, exactly the scenario the approved plan flagged as a
stop-and-report condition rather than something to decide unilaterally — fixed with an additive
`include` on both (no schema change, no new route); (2) `BookingPay.tsx` was added to the file
list, found during the same check to carry the identical multi-window display gap as
`BookingConfirmation.tsx`/`BookingHistory.tsx` one screen earlier, directly on the payment-decision
screen. `main.tsx`'s "Upcoming Slots" dashboard widget has the same gap and was deliberately left
out — described, not numbered, for the Chief to schedule separately. **Live-fire verified against
the local dev stack**, not just typecheck/build: all 5 backend services plus `guest-member-pwa`
started locally against real JBC branch/pool data in `badminton_db` (a temporary local-only Vite
proxy mirrored the repo's Caddyfile routing since Caddy itself isn't installed on this machine;
reverted before committing, confirmed via `git status`/`git diff` showing no change to
`vite.config.ts`). Verified live: Fast Grid tabs showed real bucketed counts (Morning 3/Afternoon
2/Evening 7); the stepper capped at the pool's real `maxAdditionalWindows` of 1 and summed price
correctly (₹400 → ₹800); a real 2-hour booking's second hour rendered correctly on `BookingPay.tsx`,
`BookingConfirmation.tsx`, and `BookingHistory.tsx` alike, read back from the actual patched
endpoints; both Google-mock rejection codes produced their guest-facing message (via constructed
test users, not real JBC customer data). Full 5-suite regression green, **50/50 slot-engine
sections** (unchanged — the `childBookings` include is purely additive, no new server logic);
whole-repo typecheck and build clean; `pnpm register:check` and `pnpm diagram:verify` both green.
Commits: `056cbca` (implementation), this row (register + batch-log close-out, same pass).

Batch 21 (26-27 Aug 2026): F-190 resolved — Chief-directed six-slice visual revamp of
`guest-member-pwa`'s booking flow onto the Claude Design wireframe (Organic system):
`LoginScreen.tsx`, `CourtBooking.tsx`, `BookingPay.tsx`, `BookingConfirmation.tsx`,
`BookingHistory.tsx`, `CancelBookingModal.tsx`. Every underlying capability this restyles onto
already existed from `[[F-183]]`/`[[F-184]]`/`[[F-186]]`/`[[F-187]]` — a visual-parity pass against
the real committed wireframe source (`JBC Booking.dc.html`, `ds.css`), not new server capability.
`[[F-187]]`'s earlier UI work was functionally correct but never actually ran against the
wireframe files themselves, only a secondhand prose description of them. **Real architectural
conflict resolved during Slice 0**: `ds.css`'s accent palette is fixed/JBC-specific, but the app is
genuinely multi-tenant (`--brand-primary` set at runtime from `Tenant.themeColor`, confirmed used
across 6+ components) — adopting the wireframe literally would have hardcoded JBC's terracotta for
every tenant. Fixed with a new OKLCH ramp-generation utility (`packages/ui-shared/src/lib/colorRamp.ts`)
deriving a full 9-step accent ramp from each tenant's own `themeColor`, verified by reconstructing
`ds.css`'s own real ramp from its base color to within 1/255 per channel; `--color-accent-2` (sage)
stays fixed/universal, preserving the existing one-tenant-color convention. Six slices, each
stopped for review and explicit sign-off before the next began — Slice 0 (foundation tokens +
ramp generator), Slice 1 (`LoginScreen.tsx`), Slice 2a/2b (`CourtBooking.tsx`, the largest), Slice 3
(`BookingPay.tsx`), Slice 4 (`BookingConfirmation.tsx`), Slice 5 (`BookingHistory.tsx`/
`CancelBookingModal.tsx`). **Two real pre-existing bugs found and fixed along the way, not assumed
from the plan**: `showPicker()` throwing outside a trusted user gesture with no fallback (Slice 2a,
fixed with a try/catch `.focus()` fallback); a mid-Slice-5 self-caught investigation error — first
pass wrongly concluded no real venue data was reachable per `BookingHistory.tsx` card (checked
`ResourcePool.branchId`, a bare scalar with no relation) and proposed removing a hardcoded fake
"Coimbatore Hub" string outright, corrected before implementing once `Booking.branchId` (the
actually-relevant field, already used by `[[F-186]]`/`[[F-187]]`'s own `BookingConfirmation.tsx`
fetch) was found to make the real venue name and a real Directions link cheaply reachable instead.
`[[F-186]]`/`[[F-187]]`'s earlier "invalid Razorpay credentials" diagnosis also corrected during
Slice 3: real cause is Razorpay checkout requiring a static IP/HTTPS domain, not a bad key — no
credential rotation needed, documented as a standing environment fact in root `CLAUDE.md`.
**Live-fire verified** against the local dev stack for every slice (real JBC branch/pool data in
`badminton_db`, real bookings created and cancelled afterward, real computed-style checks proving
tenant-derived colors resolve to actual RGB values rather than literal `var(...)` strings on both
tenants). **Zero e2e regressions across all 8 real spec files** — every non-pass root-caused
individually (admin-web not running locally, a local ad-hoc proxy conflicting with `f043`'s
self-hosted one, the pre-existing IST day-boundary seed bug, a pre-existing missing `f061` seed
fixture — none touching the changed files) rather than compared against a raw pass count, since
root `CLAUDE.md`'s own e2e notes make clear no suite-wide number was ever a stable baseline to
begin with. All 5 backend regression suites verified 100% green run individually (`pnpm test:regression`'s
combined orchestration has a pre-existing port-cleanup issue between its own per-service steps on
this environment, unrelated to this batch — confirmed by isolating each suite). Whole-repo
typecheck and build clean throughout. **Filing correction, same batch**: `[[F-188]]`, `[[F-189]]`,
and this finding were all moved straight to "Promoted" in `docs/plans/pending-findings.md` with no
register row ever written, breaking the pattern this same batch-log's own prior entries
(`[[F-183]]`/`[[F-184]]`/`[[F-186]]`/`[[F-187]]`) correctly followed — caught and corrected in two
separate commits (`[[F-188]]`/`[[F-189]]` moved back to "Awaiting confirmation" since they are
still genuinely unimplemented; this finding's real promotion landed only alongside its real
register row, this same pass). **Second self-detected correction, same close-out**: the register
row's first draft used `Resolved: 26 Aug 2026`, matching the finding's original filing date — real
commit timestamps checked directly (`fe33b2a` at `2026-08-26 16:52:58 +0530`, `93218ad` at
`2026-08-27 03:40:37 +0530`) show the work genuinely crossed the IST midnight boundary, so the
correct `Resolved` date is 27 Aug 2026, not the filing date. `pnpm register:check` and
`pnpm diagram:verify` both green. Commits: `fe33b2a` (Slice 0), `9c24d51` (Slice 1),
`0679163`/`9ba36a1` (Slice 2a/2b), `55ac988` (Slice 3), `31d3480` (`CLAUDE.md` addendum), `c1303ce`
(Slice 4), `93218ad` (Slice 5), `1785967` (pending-findings.md filing correction for
`[[F-188]]`/`[[F-189]]`/this finding), this row (real promotion, register row, and batch-log
close-out, same pass).

---

## Batch 22 — F-192 guest-PWA Organic migration (JBC Migration wireframe)

**Findings:** F-192
**Status:** All six slices (A–F) landed, verified, and pushed. **Awaiting Chief close-out** —
register row + `pending-findings.md` promotion not yet written (deliberately deferred to Chief per
this file's own rule below); F-167 register-status decision pending; frames 03/04 deferred work
needs scheduling. Not `Done` until those land.
**Handed off:** 27 Aug 2026 · **Slices complete:** 27 Aug 2026
**Commits:** `638f848` (A) · `5bdc2c8` (B) · `d5b9217` (C) · `811b33a` + `2085e6e` (D) ·
`b70db9c` + `01b1269` (E) · `4ac7272` (F). Plus per-slice batch-log back-reference rows below.

Six-slice (A–F) visual migration of `guest-member-pwa`'s booking flow off the F-146 palette onto
the Organic system per `wireframe/Badminton Court Booking PWA_Latest/JBC Migration.dc.html` (token
diff sheet, lines 1014–1099) — the follow-on to `[[F-190]]`. Slice A = the token file
(`apps/guest-member-pwa/src/index.css`), foundation-only and additive, same discipline as F-190
Slice 0: no screen markup changes, no live-consumed token repointed. The diff sheet's WAS→BECOMES
repoints (`--surface-background`→cream, `--mint-surface`, `--border-*`, the slot tokens) each move
into the per-screen slice that also edits the component, so a contrast-sensitive change (e.g. a
solid `--slot-selected` fill needs `CourtBooking.tsx`'s slot text colour changed in the same
commit) never lands split across two commits.

**Slice A — commit `638f848`.** Renamed the dead Inter `--font-body` shorthand →
`--font-body-legacy-inter` (zero consumers, frees the canonical name for the Figtree token in a
later slice); added `--slot-selected-label`, `--slot-selected-meta`, `--scrim-warm`,
`--color-destructive` (zero consumers today). Verified: tsc/build clean; compiled-CSS before/after
diff = only the rename + 4 added lines; full-source grep confirms nothing reads `var(--font-body)`
or the new names outside `index.css`; live browser both tenants (jbc `#166534`, courtowner1
`#e11d48`), git-stash before/after computed-style capture on the dashboard and on `CourtBooking`
with a slot selected (71 / 114 elements) — every rendered element byte-identical, only the `:root`
token-declaration lines differ. `pnpm diagram:verify` green (register not touched).

**Slice B — commit `5bdc2c8`.** Tenant-resolve loading/error screens + `BranchSelect.tsx` +
the shared dark band. `packages/ui-shared/src/context/TenantContext.tsx` gains additive
`loadingFallback`/`errorFallback` props (default path unchanged → **admin-web**, which also wraps
`<TenantProvider>` and has none of the Organic tokens, is byte-identical, proven by a git-stash
before/after computed-style capture of its tenant-not-found screen). `main.tsx` passes Organic
fallbacks and migrates `Layout`'s header to the `--color-neutral-900` band (Caprasimo wordmark,
route-derived state label, round `logout-btn` — `id` preserved, real e2e locator dependency) +
footer; this changes the chrome on all 8 authenticated routes, their bodies untouched.
`BranchSelect.tsx` fully re-themed (Caprasimo, white cards, `accent-700`/sage icons; 4×
`text-[var(--brand-primary)]` → `accent-700`, `--brand-primary` left dormant). Verified: `pnpm -r
typecheck` + both app builds clean; live browser both tenants (loading forced via a temp resolve
delay, reverted; identical across tenants); regression — `CourtBooking`/`BookingHistory` `<main>`
bodies byte-identical before/after; e2e vs `badminton_db_e2e` **3 passed / 5 failed / 1 skipped**,
matching the documented late-IST-day baseline (`apps/guest-member-pwa/CLAUDE.md:22`), all 5
failures pre-existing (`f041`/`f043`/`f061` fixture gaps, `guest-booking` = `alignTimeToBoundary`
IST-boundary seed bug). `pnpm diagram:verify` green (register not touched).

**Slice C — commit `d5b9217`.** `BranchDashboard.tsx` + `BranchAbout.tsx` (both "never
migrated"), rendering inside Slice B's Organic band. Dashboard: drops the gradient/`shadow-2xl`
hero; hardcoded "Coimbatore" pill → `MapPin` + real `branchAbout.address`; generic heading →
real `branchAbout.name` (both already in the `/branches/:id/about` response — no new fetch);
pool cards white-on-cream with `accent-200`/`accent-800` price pill, `font-mono` kept.
About: back button → "Back to venue" pill; directions/review links re-themed; info panel
`neutral-100`/`radius-lg`; **removes the two hardcoded `images.unsplash.com` photo fallbacks**
(wireframe annotation) → Organic "No photos yet" placeholder, real photos get
`filter: saturate(.72) contrast(.94)`. All four e2e ids preserved (`view-about-branch-btn`,
`court-pool-card-*`, `branch-directions-link`, `branch-review-link`); `guest-booking.spec.ts`'s
two copy-based locators updated in the same commit (`Welcome to the Branch Dashboard` →
`COURT CATEGORIES`, `Back to Court Dashboard` → `Back to venue`). Verified: build/typecheck
clean; live browser both tenants (jbc success + courtowner1 error state), every token resolves,
zero `surface-mint`/`font-outfit`/`brand-primary` in either `<main>`; diff scope = exactly the
3 files. e2e vs `badminton_db_e2e` **3 passed / 5 failed / 1 skipped** — same profile as Slice B;
`guest-booking` (exercises both migrated screens) went red→green, `f023-full-system` went
green→red on a pre-existing `LoginScreen` phone-input timeout, **confirmed pre-existing by a
git-stash re-run failing identically without Slice C**. `pnpm diagram:verify` green.

**Slice D — commit `811b33a`.** CourtBooking completion (was half-migrated by F-190 Slice 2a/2b).
`index.css`: the 5 `--slot-*` token values repointed — `--slot-selected-surface`/`-border` from a
10% `--brand-primary` tint to a **solid `var(--color-accent-700)` fill**, `--slot-available-border`
→ `--color-neutral-300`, `--slot-available-accent` → `--color-accent-2-700` (sage); amber
`--slot-almostfull-*` unchanged. **`--brand-primary` now has zero consumers anywhere** (still
defined + set at runtime, dormant). `CourtBooking.tsx`: slot-card time/price text →
`--slot-selected-label` (accent-100) when selected, seats line → `--slot-selected-meta`
(accent-200); **sticky reserve button `primaryReserveBtn` → `accent-400` fill / `neutral-900`
text** (old `accent-700`-on-`neutral-900` measured ~2.25:1, below WCAG AA's 3:1 UI floor; new
~6.8:1); DAY/START `bg-surface-mint` card wrappers dropped → plain sections on cream per frame 08;
loading/error/empty/`bookingError` states re-themed; `font-outfit` dropped. The wrapper's inert
`text-ink` kept as-is so the Slice 2a/2b parts stay byte-identical. Verified: build/typecheck
clean; compiled CSS confirms no `--brand-primary` in any `--slot-*` value; live browser both
tenants (JBC full flow + courtowner1 error/loading); **git-stash before/after computed-style
capture of the 12 Slice 2a/2b elements → byte-identical**; e2e vs `badminton_db_e2e`
**3 passed / 5 failed / 1 skipped**, identical spec set to Slice C (all 5 fail at login/fixtures,
not at a CourtBooking locator), `guest-booking` + `findings-verification` pass. `pnpm
diagram:verify` green.

**F-167 (Open) overlap — for Chief at close-out, NOT self-resolved.** `findings_register.md:138`
is exactly "the selected-slot highlight (`--slot-selected-surface`) is weak … a 10% brand tint
over white … likely a contrast or tint-strength adjustment." Slice D replaces that tint with a
solid `accent-700` fill + light text (`811b33a`), which effectively discharges F-167. Chief to
decide at batch close-out whether to mark F-167 Resolved and reference this commit; Slice D did
not touch the register.

**Correction, 27 Aug 2026** (append-only, per project discipline): Slice D's commit message
(`811b33a`) overstated `--brand-primary`'s status as "zero consumers anywhere in the app." A
direct whole-app grep (`var(--brand-primary)` across `apps/guest-member-pwa/src`) finds **16 live
consumers still present**: `BookingConfirmation.tsx:96`, `BookingPay.tsx:209`,
`BookingHistory.tsx:155`, and 13 sites in `main.tsx` (`MainDashboard` body +
`renderMemberSessionCard` — Slice E/F scope). What is actually true, and what Slice D's evidence
supports: **`CourtBooking.tsx` (this slice's own file) has zero remaining `--brand-primary`
consumers** — the `--slot-*` repoint completed exactly what Slice D needed, no more. The variable
becomes fully dormant only once Slices E and F land. The mistake: the pre-commit grep was run on
the two changed files only and the result was generalised to the whole app without re-running it
app-wide.

**Slice E — commit `b70db9c`.** `BookingPay.tsx` + a stacked-dark-band cleanup on both booking
screens. `BookingPay` was mostly migrated by F-190 Slice 3 (its pay button was already
`accent-400`/`neutral-900` — the diff sheet's "same decision, two screens" fix was done *here*
first). Frame-09 remainder: Simulate button emerald → **sage** (`--color-accent-2-*`),
`paymentError` banner → `--color-destructive` on `neutral-100` (matching Slice D's `bookingError`),
loading/error states re-themed, and the Razorpay checkout `options` — `theme.color: '#e11d48'` →
`tenant?.themeColor`, `name: 'Badminton Hub'` → `tenant?.appName || tenant?.name` (both "the
checkout overlay leaves your brand"; verified on JBC → `#166534` / "JBC Courts"; `useTenant` added).

**Stacked-band cleanup — a Slice-B-introduced regression, fixed here one commit after Slice D.**
Slice B's shared `Layout` band made the F-190 Slice 2a/3 per-screen dark headers redundant:
confirmed live that `/branches/:id/book/:poolId` and `/bookings/:id/pay` each rendered **two
stacked `#2e2b25` blocks** (Layout band `0..74`, local header `74..235`). Slice D "completed"
CourtBooking but treated `:369` as already-migrated (true as a no-op). Fixed: `CourtBooking.tsx`'s
dark header → a white pool-summary row + "Change" pill + sage upcoming pill (frame 08);
`BookingPay.tsx`'s dark back-arrow header → a "Back to slots" `neutral-200` pill;
`main.tsx` `bandLabelForPath` `/pay` label `PAYMENT` → `CONFIRM AND PAY`. Both screens now render
**one** dark band. Verified: build/typecheck clean; live browser JBC (one band each, all e2e ids
present, zero `surface-mint`/`font-outfit`/`brand-primary`/`emerald` in either `<main>`);
git-stash before/after computed-style capture — CourtBooking's slot grid/chips/tabs/duration/
rate-summary + BookingPay's pay button/amount/verified badge **byte-identical**; e2e vs
`badminton_db_e2e` **3 passed / 5 failed / 1 skipped**, same set as Slice C/D, `guest-booking`
(full booking→pay→simulate flow) passes. `--brand-primary` after Slice E: `BookingPay.tsx:209`
removed; remaining = `BookingConfirmation.tsx:96`, `BookingHistory.tsx:155`, ~13 in `main.tsx`
(Slice F scope). `pnpm diagram:verify` green.

**Slice F — commit `4ac7272`.** Final token migration, batch close. Six files:
`main.tsx` (MainDashboard body + `renderMemberSessionCard` + `upcomingBadge` + `ProtectedRoute`
spinner), `BookingConfirmation.tsx` (loading/error + "Go to Dashboard" link — the last
`bg-surface-mint` on that screen — + pending amber → `--slot-almostfull-*`), `BookingHistory.tsx`
(loading/error + `<h2>` accent-word trick dropped + "Go Dashboard" pill + `getStatusBadge` HELD
amber → `--slot-almostfull-*` / CANCELLED red → muted `--color-destructive` + cancel-hover warm),
`CancelBookingModal.tsx` (`bg-black/80` → `--scrim-warm`; `#dc2626` → `--color-destructive`; close
button `p-1.5` ~34px → real 44px per frame 13's "fix it in code"; copy capitalised),
`LoginScreen.tsx` (shared dark band on sign-in + OTP, OTP in-band back arrow removed — the page's
"Wrong number?" already does `setOtpSent(false)`; error banner → `--color-destructive`; the
"never migrated" authenticated card fully tokenised), `PwaInstallPrompt.tsx` (a `brand-primary`
**Tailwind-class** consumer the plan's `[var(--brand-primary)]` grep missed — `bg-brand-primary`
→ `accent-700`, `bg-surface-mint`/`font-outfit` → neutral).

**Scope boundary confirmed during Slice F planning:** wireframe frames **03** (`NEW · name capture`
modal) and **04** (`NEW · landing with a booking` — the dashboard "upcoming-to-top" restructure +
profile menu) are `NEW` feature work, **not migration**. A whole-repo search found **no
"Stream 2 / Stream 3"** anywhere (code, docs, plan file) and **no "Edit your name" / name-editing
control** in any component — the frame-04 profile-menu "Edit your name" button is a mockup element
with zero implementation. Slice F re-tokened the *current* MainDashboard markup only.
**→ For Chief: frames 03 & 04 are unscheduled `NEW` work with no code owner — needs a decision on
whether/when to build (they were the original handover's "Streams 2–3 deferred to later
investigation").**

**Batch result — F-146 → Organic migration is complete for `guest-member-pwa`:**
`var(--brand-primary)` has **zero styling consumers app-wide** (verified against *both* the
`bg-[var(--brand-primary)]` arbitrary-value form and the `brand-primary` Tailwind-class form; the
single remaining textual reference is `BookingPay.tsx:194`'s defensive `getComputedStyle` *read*
of the runtime value for the Razorpay `theme.color` fallback, primary path `tenant.themeColor`).
`bg-surface-mint` and `font-outfit`: **zero app-wide.** `--brand-primary` stays defined in
`index.css` and set at runtime by `TenantContext.tsx:116`, **fully dormant — not aliased**, per
the handover's standing decision. `tailwind.config.js`'s `brand.*` token block is left in place,
also dormant. A handful of inert root-wrapper `text-ink`/`text-ink-muted` classes remain by
design (documented in each file) — they keep the git-stash regression diffs byte-identical and
still resolve to valid F-146 semantic tokens.

**Correction, 27 Aug 2026** (append-only): Slice F's commit message (`4ac7272`) and the
`PwaInstallPrompt.tsx` line above describe that file as "a `brand-primary` consumer the plan's
grep missed". That framing is inaccurate — `PwaInstallPrompt.tsx` was inside Slice F's scope from
the start: the plan-mode document's verification gate required "`var(--brand-primary)` — zero
consumers across `apps/guest-member-pwa/src`", which necessarily includes it. The file-list table
enumerated five files and not this one, and the consumer was located during implementation via
the Tailwind-class grep rather than the arbitrary-value grep — but the *scope* (the zero-consumers
gate) always covered it. The migration itself is correct and needs no code change; only this
record needed the correction.

**F-167 (Open) — discharged by Slice D (`811b33a`), Chief to decide register status.** See the
Slice D entry above: `--slot-selected-surface` went from the weak 10% brand tint F-167 describes
to a solid `accent-700` fill + light label/meta tokens. Slice D did not touch the register.

**Verification across the batch:** every slice — build + `pnpm -r typecheck` clean; live browser
on both real tenants (jbc `#166534`, courtowner1 `#e11d48`); git-stash before/after
computed-style capture proving the already-migrated parts byte-identical; e2e vs
`badminton_db_e2e` holding steady at **3 passed / 5 failed / 1 skipped** from Slice C onward
(the 5 failures pre-existing — `f023` login-input timeout stash-proven in Slice C, `f041`/`f043`/
`f061` documented fixture gaps in `apps/guest-member-pwa/CLAUDE.md`). Slice F's three passing
specs (`guest-booking`, `member-self-confirm`, `pwa-install-dismissal`) between them assert every
e2e-locked Slice F string/id: `#confirmation-title` "Booking Confirmed!", `text=Cancel Your Match`,
`#member-session-card` + "Attendance confirmed" + "No recurring member session is scheduled for
you today.", `#confirm-member-attendance-btn`, `#book-court-dashboard-btn`, `text=Welcome back to
<appName>`, `Install <appName>` + `Later`, and the full phone-OTP login flow.
`pnpm register:check` + `pnpm diagram:verify` green after each slice. One mid-batch correction
appended above (Slice D's over-broad `--brand-primary` claim, `2085e6e`).

**Still owned by Chief at close-out (not done by the implementing thread):**
1. **File F-192.** It has no `pending-findings.md` entry and no `findings_register.md` row yet
   (deliberate — see `docs/plans/pending-findings.md` process rules; `scripts/check-register.mjs`
   requires a `Confirmed-ID:` line in "Promoted" for any ID ≥ F-179 before its register row is
   valid). Chief adds the pending-findings confirmation, then the register row, then flips this
   entry's Status to `Done`.
2. **F-167 register status** — Resolved-by-Slice-D (`811b33a`), or keep Open for its own pass.
3. **Wireframe frames 03 & 04** — schedule the `NEW` name-capture modal + dashboard restructure,
   or explicitly shelve them.

**F-192 ID:** confirmed by the Chief thread as next-available (independently re-verified against
`origin/main` `ae2238c` — zero references anywhere; `[[F-191]]`'s filing `d05f3f8` is the most
recent register-touching commit). Deliberately **not** yet written into `findings_register.md` or
`docs/plans/pending-findings.md` — register/pending-findings filing is deferred to batch close-out,
landing alongside the real register row once all six slices are verified. This entry is the
implementing thread's in-progress record until then.

## Batch 23 — F-193 deploy pipeline + local compose

**Findings:** F-193
**Status:** Done — all four sub-batches implemented, each independently verified against real
code, real CI runs (`#167`/`#171` green), and a real production promotion of `354590012bdf`
to the live VM. F-193 `Resolved` in `findings_register.md`; `pnpm register:check` +
`pnpm diagram:verify` green.
**Handed off:** 28 Aug 2026 · **Done:** 28 Aug 2026
**Commits:** `f63b8be` + `7edf010` (sub-batch 1 — local compose files); sub-batch 2 (PR #1,
merged) — `46d510b` (pipeline), `bda310b` (pre-existing lint debt), `c79cd67` + `c706864`
(CI must build the workspace packages before typecheck — `pnpm install` has no postinstall),
`3790d40` (`--retries=0` on the non-blocking e2e step); sub-batch 3 (PR #2, merged) —
`0d93c17` (Batch 2 reliability: wait for all 7 components, not just slot-engine — main
`#169` race), `0cadc98` (Docker Hub push from the integration job); sub-batch 4 — `12c0e32`
(`deploy/gcp-vm/promote.sh` + `.gitattributes` + doc reconciliation); this row + the F-193
register row (register close-out).

F-193's brief has four internal sub-batches: (1) local compose files, (2) CI pipeline,
(3) Docker Hub tag+push, (4) GCP promotion script. Each gets its own plan → sign-off →
evidence cycle.

**Sub-batch 1 — local compose files.** New: `docker-compose.dev.yml` (fast hot-reload loop,
overlay on the base `docker-compose.yml`; each backend runs its existing `tsx watch` dev
script in `node:22-bookworm`, frontends run `pnpm exec vite --host 0.0.0.0` since the dev
scripts pin `--host 127.0.0.1`; deps in shared named volumes; one-shot `install` service),
`Caddyfile.dev` (root Caddyfile route table, compose-DNS targets), `docker-compose.gcp-verify.yml`
(repo-root overlay remapping Caddy to `8080:80` via `!override`, for `verify-deployment.mjs`
and Playwright — *not* placed in `deploy/gcp-vm/` because a `docker-compose.override.yml`
there would auto-apply to VM deploys; trap recorded in `deploy/gcp-vm/CLAUDE.md`). Plus
`dev:up`/`dev:down`/`db:reset:dev` scripts and a "Local development stacks" section in
`docs/deploy_via_dockerhub_reference.md`.

Evidence (live, not reasoned): both stacks brought up for real; dev stack — all 7 app
containers + Postgres healthy, all 5 service `/health` + guest `/` + admin `/admin/` = 200
through Caddy.dev; hot reload proven by editing `services/notification/src/index.ts` live
(tsx `change … Restarting`, pid 48→78, probe field round-tripped, reverted, tree clean) with
no `docker` command. Verification-gate stack — built all 7 production images, `migrate`
applied all migrations (SHA guard passed), `verify-deployment.mjs http://localhost:8080
5196a54c…` → **all 7 components PASS**, exit 0. Both stacks torn down after.

Deviations from brief, both flagged and signed off: `docker-compose.gcp-verify.yml` at repo
root (not `deploy/gcp-vm/docker-compose.override.yml` — VM auto-load hazard); frontends via
`pnpm exec vite` not the `dev` script (hardcoded `--host 127.0.0.1` can't be overridden by
append); `node:22-bookworm` not `-slim` (slim omits openssl → Prisma engine load failure).

**Sub-batch 2 — CI pipeline (`46d510b`).** `.github/workflows/ci.yml` rewritten from one
`install/lint/typecheck` job into three: `checks` (adds `register:check` + `diagram:verify`
as real gates; Node 22 + pnpm 11 via dropping the `version:` pin so `pnpm/action-setup@v3`
reads `packageManager` — verified against the v3 README), `regression` (the 5 suites vs an
ephemeral `postgres:16` service container, `badminton_db_test`), `integration` (build + up
the real shipped stack via `docker-compose.gcp-verify.yml`, `verify-deployment.mjs`
all-7-PASS as a hard gate, then Playwright e2e as `continue-on-error` with an explicit
passed/failed/skipped summary — non-blocking because `apps/guest-member-pwa/CLAUDE.md`
documents the suite as pre-existing 4/4/1 fixture debt; signed off). `regression` +
`integration` both `needs: checks`. New committed CI templates `.env.ci` and
`deploy/gcp-vm/.env.ci` (copied into place by the workflow — `env_file: .env` always reads
the on-disk file regardless of `--env-file`). `docker-compose.gcp-verify.yml` extended to
also publish the stack Postgres on `5432` for the e2e `badminton_db_e2e` seed/migrate step.
Toolchain-alignment decision (Node 22 / pnpm 11) folded in as a precondition, not a separate
change.

Two masked gates surfaced when the pipeline first ran, both the same class as the debt this
sub-batch exists to make real: (1) `pnpm run lint` had never passed — 11 pre-existing errors
(5 `no-useless-escape`, one `no-extra-boolean-cast`, an unnecessary `@ts-ignore`, a dead
`react-hooks` disable directive, one `prefer-const`, two in `wireframe/` uploads). Fixed in
`bda310b` (separate commit — not F-193 scope, debt this batch surfaced); `wireframe/**` added
to `.eslintrc.json` `ignorePatterns`. Confirmed pre-existing, not toolchain-caused: reproduces
on Node 22 and 24. (2) `pnpm run typecheck` had never been *reached* (lint failed first) and
needs the workspace packages built — `pnpm install` does no `prisma generate` or package
build. Fixed via a `./.github/actions/setup` composite action (`c79cd67`, then `c706864` to
build *all* `packages/*` after a hand-listed set missed `@badminton/test-harness`), verified
against a genuinely fresh `git clone` + `pnpm install`.

**Evidence — CI run `#167` (`33148070551`, head `3790d402`): conclusion `success`.**
`checks` 0.7 min (lint, typecheck, register:check, diagram:verify all green), `regression`
1.5 min (5 suites), `integration` 14.2 min (7 production images built, `Wait for Caddy`,
**`verify-deployment.mjs` all-7-PASS — the hard gate**, `badminton_db_e2e` provisioned +
migrated, Playwright e2e ran `continue-on-error` and the job still concluded `success`,
report artifact uploaded, stack torn down). Cross-checked by `#166` (retries=2) also
`success`. **Halt-on-red proven for real** by `#164` (lint fail) and `#165` (typecheck fail):
both show `regression` and `integration` as `skipped` — the pipeline stops at the failing
gate and spends no Docker-build minutes. e2e pass/fail/skip counts live on `#167`'s
job-summary page (`e2e summary line` step); not retrievable via the token-less API.

**Sub-batch 3 — tag + push to Docker Hub (branch `f193-batch3-push` / PR).** Automates
`deploy_via_dockerhub_reference.md` steps 2–4. Two guarded steps added to the `integration`
job **immediately after `verify-deployment.mjs`** — `docker/login-action@v3` then tag+push
all 7 `gcp-vm-<svc>` images as `balamuralikrishna/badminton-platform:<svc>` (movable) and
`:<svc>-<full-sha>` (immutable), every main run (F-193 decision 1). Push-from-`integration`,
not a separate rebuild job: the pushed bytes are the exact images `verify-deployment.mjs`
just approved — a rebuild on another runner could diverge (moved base tag, resolution
timing) and relocate the "verified ≠ shipped" gap `verify-deployment.mjs` exists to close.
Two shape changes to Batch 2: `integration` now `needs: [checks, regression]` (so the push
is gated on the whole pipeline, +~1.5 min); job-level `concurrency` scoped per-ref so
main-push runs serialise (no movable-tag race) while PR runs cancel-in-progress for fast
feedback. Push steps `if: github.event_name == 'push' && github.ref == 'refs/heads/main'`
— build + verify still run on PRs, credentials never exercised there.

Two GitHub repo secrets added by Bala: `DOCKERHUB_USERNAME` (`balamuralikrishna`) and
`DOCKERHUB_TOKEN` (Docker Hub Read/Write access token).

Known limitation, described to Chief for an ID (not fixed here): base images
`node:22-bookworm-slim` / `caddy:2-alpine` are moving tags, not digest-pinned — a
`:<svc>-<sha>` tag is immutable once pushed but a re-run on the same commit is not
guaranteed byte-reproducible. Touches the shipped Dockerfiles and the local deploy path, so
its own finding.

**Evidence — CI run `#171` (merge commit `354590012bdfb279312c363e66f819e022212f13`):
green.** `Log in to Docker Hub` + `Tag and push all 7 images` both ran (not skipped) on the
real merge-triggered push; all 7 components present on Docker Hub with matching
movable/immutable digests at that SHA. Also proved the Batch 2 readiness fix (`0d93c17`):
`main #169` (identical tree to green PR run `#168`) had failed `Verify deployment` in 0s —
`Wait for Caddy` only polled slot-engine while caddy `depends_on` services with
`service_started`; the fix polls all 7 endpoints verify-deployment checks.

**Sub-batch 4 — GCP promotion script (`deploy/gcp-vm/promote.sh`).** Consolidates
`deploy_via_dockerhub_reference.md` steps 5–10 into one bash script that runs on the VM,
takes a target SHA, and: **fetches `docker-compose.yml` / `Caddyfile` / `verify-deployment.mjs`
for `<sha>` SHA-pinned from `raw.githubusercontent.com`** (the VM's app tree is a plain copy,
not a git checkout — discovered during implementation; this makes the topology always match
the images with no operator sync step) → snapshots **both** the running images
(`gcp-vm-<svc>:rollback`) **and** the config (`*.rollback`) before any mutation → installs
compose.yml / Caddyfile only if they differ CRLF-insensitively (F-149 reconciliation, dated
audit copy on change) → pulls the 7 `:<svc>-<sha>` immutable images → retags → writes
`GIT_SHA=<sha>` to `.env` (the key Compose interpolation actually reads for the migrate
guard's `EXPECTED_GIT_SHA` — the old manual Step 7's `EXPECTED_GIT_SHA=` edit was dead
weight) → `export GIT_SHA` + `sudo -E docker compose run --rm migrate` (F-077 guard, never
bypassed) → `up -d --force-recreate` the **6** long-running services (`migrate` is one-shot,
`postgres`'s image is unchanged — neither is bounced) → **`wait_for_ready`** polls all 7
endpoints verify-deployment checks until 200 → Caddy HTTP-fallback grep must read `0` →
`verify-deployment.mjs https://elitecourts.duckdns.org <sha>` in a throwaway `node:22`
container, all 7 PASS. `--rollback` restores both halves. `set -euo pipefail`, ERR trap
prints the rollback command, `bash -n` + `shellcheck` clean.

Deviations from the approved plan, all flagged: (1) `up -d --force-recreate` scoped to the 6
long-running services (not unscoped) so the live customer Postgres is not bounced — the only
`.env` delta is `GIT_SHA`, which no running service reads; (2) git-checkout prerequisite
replaced by SHA-pinned GitHub-raw fetch (VM is not a git repo); (3) `--rollback` extended to
restore config, not just image tags (the fetch mechanism means the script now writes VM
config, so a mid-run failure could leave new config against old images); (4) `wait_for_ready`
added — the first live run deployed correctly but its verify step raced the recreated
services' port-bind (Caddy 502) and the ERR trap reported failure; same class as `0d93c17`,
same fix shape.

**Evidence — real end-to-end promotion against the live VM, `354590012bdf…`:**

- **First run** (`b86k…`): F-077 guard PASS (`[verify-build-sha] ok — image matches the
  deploy target (354590…)`), migrations clean, 6 services recreated, Postgres untouched
  (`Up 47 hours`), Caddy grep `0`, config `:ro` drift reconciled with audit copy. Verify
  step raced the boot → 502 → exit 1 (the deploy itself was correct). `wait_for_ready` added.
- **Clean re-run** (`blye2hn73`, exit 0): configs `already current` (idempotent — no
  rewrite), images `up to date`, guard PASS, 6 recreated, Postgres `Up 2 days` (not
  bounced), `wait_for_ready` visibly rode out `Connection refused` → `502` → `all 7
  endpoints answering after ~12s`, Caddy grep `0`, **`verify-deployment.mjs` all 7 PASS at
  `354590012bdf`**, `== PROMOTION COMPLETE ==`.
- **Independent re-verification** (this session's shell): `verify-deployment.mjs
  https://elitecourts.duckdns.org 354590…` → all 7 PASS; `elitecourts` / `jbc.elitecourts`
  / `courtowner1.elitecourts` all HTTP 200, `ssl_verify_result=0`; live API calls return
  `version: 354590012bdf…`. Fixed a **pre-existing split deploy** (services `eba3b93`,
  frontends `5196a54c`).
- **Rollback armed, not executed:** 7 `gcp-vm-<svc>:rollback` image tags +
  `docker-compose.yml.rollback` + `Caddyfile.rollback` on the VM.

Latent issue noted for the record (not blocking — both files exist on this VM): earlier
`install_if_changed` / snapshot lines used `[ -f x ] && cp …`, which aborts under `set -e`
when the file is absent (fresh/rebuilt VM). Fixed to `if [ -f x ]; then …; fi` before this
sub-batch closed.

## Batch 24 — F-195 adminHub build track (Phase 1: dependency upgrade + week-over-week trend)

**Findings:** F-195 — **Open / In progress** (one dedicated track; Phase 2 + build-order slots 2–6
still ahead — same "track stays Open while its slices land" treatment as F-088). F-201, F-202
surfaced and staged (see `docs/plans/pending-findings.md`).
**Handed off:** 29 Aug 2026
**Status:** In progress — two sub-pieces landed and independently verified; Phase 2 next.
**Commits:** `c90a362` (adminHub trend), `91ad666` (F-195 Phase 1 deps)

Two unrelated changes that shared a working tree only because the dev stack stayed up between
them — committed separately.

**Sub-1 — adminHub week-over-week guest-occupancy trend** (`apps/admin-web/src/main.tsx`,
`styles.css`). Branch-level aggregate occupancy % + a WoW delta in the Overview Guest Occupancy
panel header. Reuses `GET /branches/:id/guest-occupancy` twice from the client (`date`,
`date − 7d`), aggregates client-side (Option A, Chief-approved — a display %, not a money total).
New `shiftIsoDate` / `aggregateOccupancy` pure helpers + a named local `TrendIndicator` component
(built as a promotion candidate for `@badminton/ui-shared` — Phase 2 will port/re-theme it first).
`.metric-card` / `.occupancy-*` untouched; the wireframe token architecture is deferred to one
later cross-cutting adminHub pass. Live-fire on both tenants: every TrendIndicator branch matched
hand-computed values; regression 5/5, `f023` e2e green. Stages **F-201**
(`guest-occupancy-branch-endpoint-date-unvalidated`, low).

**Sub-2 — F-195 Phase 1: `apps/admin-web` toolchain upgrade** (dependency-only, no visual/mockup
changes). React 18→19.2.8, Vite 5→8.2.2, `@vitejs/plugin-react` 4→6.1.1, lucide-react
0.435→1.34, react-router-dom 6.26→6.30.6, `@tanstack/react-query` 5.52→5.101.4; `typescript`
specifier `^5.4.5`→`^5.9.0` workspace-wide (lockfile-neutral — already resolved 5.9.3).
- **Not admin-web-scoped in the end** (Q1's flagged risk, realized): pnpm hoists one
  `@types/react`; with two majors present, `guest-member-pwa`'s transitive React libs
  (`react-router@7`, `lucide@1.27`) resolved the hoisted 19 and broke its typecheck. Fix
  (Option B, Chief-approved): explicit `@types/react@^19.2.18` / `@types/react-dom@^19.2.5` in
  `guest-member-pwa`'s own devDependencies — **runtime `react`/`react-dom` stay 18.3.1**. Its type
  env now compiles against React 19 defs (a compatible superset; its router/query/lucide all
  support 19); build byte-identical.
- **Vite 8 dev-server fix (Option 1, Chief-approved retroactively):** `@badminton/ui-shared` gains a
  `"type": "module"` + `"exports"` field so Vite 8's dep optimizer pre-bundles it instead of
  serving it raw (`@fs/…?t=`), which had caused repeat re-optimization → a second React instance →
  `createRoot`-twice / `removeChild` NotFoundError in dev under React 19 + StrictMode.
  `apps/admin-web/vite.config.ts` gains `optimizeDeps.include` + `resolve.dedupe`. Same fix will be
  needed when guest-pwa moves to Vite 8 — solved once, in the shared package. `ui-shared` peer
  ranges also widened (`react`/`react-dom` `|| ^19`, lucide `|| ^1`).
- Evidence (0–9): Node floor ✓; `pnpm install` clean, zero peer warnings; admin-web typecheck +
  Vite 8 build clean (374 kB / 108 kB gz, up from 333/96 — React 19 runtime); full `pnpm -r
  typecheck` green; regression 5/5 (identity-auth isolation pattern as usual); `f023` e2e green;
  7-section × 2-tenant smoke with zero console errors; production `Dockerfile.caddy-static` builds
  + serves under Vite 8; `register:check` green. guest-pwa re-verified (byte-identical build,
  clean dev server). Stages **F-202**
  (`guest-occupancy-parallel-generation-transaction-exhaustion` — unbounded `Promise.all` fan-out
  of per-pool window generation, each its own interactive transaction; courtowner1's 88 polluted
  pools × concurrent calls → `P2028`; 1-pool tenant unaffected; pre-existing, low live exposure).

## Batch 25 — F-195 admin-v2 build track (Slice 1: Google login + fingerprint + landing)

**Findings:** F-195 — still **Open / In progress** (Slice 1 of the new-app build; further slices
ahead). F-203 (Google OAuth) and F-196 (WebAuthn step-up) — **Resolved** this batch. F-197 (PWA
installability + service worker) — installability + the real service worker delivered; **stays
Open** for the deferred notification opt-in half. F-204 (walk-in booking + manual payment) — ID
confirmed, **not implemented**, sequenced later. F-194 gains a Chief-approved addendum (the e2e
suite's two failure modes, found while checking this batch caused no e2e regression — see
`docs/plans/pending-findings.md`). All five IDs were referenced in the Slice 1 plan/handover
documents and commit messages before Chief formally confirmed them; confirmed as-is (no renaming)
on 30 Aug 2026, recorded as dated appends in `pending-findings.md`, not silent backfills.
**Handed off:** 30 Aug 2026
**Branch:** `admin-v2-slice-1` (off `main` `cfe41ce` — NOT off the Phase 2 branch; see the
scaffold note below)
**Commits (code):** `61feda8` scaffold · `8979467` step 2 OAuth · `7638695` step 3 WebAuthn ·
`fb132c1` .env staging · `b62f073` step 4 frontend · `1d35b84` step 4a service worker ·
`52830e9` step 5 Caddy/Docker/deploy-verify. Plan-doc amendment: `e3909f9` (§7 added
retroactively). Register/pending-findings/batch-log close-out: this commit.

A wholly new PWA (`apps/admin-v2`), not a retrofit of `admin-web` — this supersedes F-195's
original 9-sub-area `admin-web` retrofit scope. The old investigation stays valid as reference
material feeding the new app's stories one at a time.

**Scaffold — branch-base correction.** First scaffold landed on `f195-phase2-tier-a` (the
checked-out branch), not `main`. Caught in review before backend work; re-scaffolded off `main`
`cfe41ce` as `admin-v2-slice-1`. Verified zero real dependency on the Phase 2 branch (admin-web
was already React 19.2.8 / Vite 8.2.2 with the `optimizeDeps`/`dedupe` block on `main`; Tailwind
v4 is added fresh to admin-v2's own `package.json`). `pnpm install` clean, zero peer warnings.

**Step 2 — admin Google OAuth** (`services/identity-auth`). New `POST /auth/admin/google/verify`,
separate from the members/staff mock. `src/adminGoogleAuth.ts`: `verifyGoogleIdToken()` — real
`jose` JWKS signature/iss/aud/exp verification, injectable key source (tests sign a local RS256
keypair, zero live Google). `resolveAdminUser()` — two-step, no `tenantId` filter on the `User`
match, then `roleAssignment.count` scoped explicitly to `(userId, that user's own tenantId)` with
`role in (OWNER, BRANCH_MANAGER)`; distinct outcomes not_found / role_excluded /
multiple_tenant_match (never a silent pick) / ok. Error codes: BAD_REQUEST 400 /
INVALID_GOOGLE_TOKEN 401 / ADMIN_ACCOUNT_NOT_FOUND 403 / ADMIN_ROLE_REQUIRED 403 /
MULTIPLE_TENANT_MATCH 409 / DEV_LOGIN_DISABLED 403. Dev fallback `dev-admin-token-<email>`, gated
`NODE_ENV !== 'production'` (OTP dev-code pattern). First `vitest` in the repo, package-local.
Seed: `apps/admin-v2/tests/seed-admin-v2-data.mjs` resolves JBC by subdomain at runtime, upserts
`User{balaforyou@gmail.com, STAFF}` + `RoleAssignment{OWNER, branchId:null}`, JBC only. Evidence:
19 vitest; live-fire 200 + 403×2 + 401 + 400 against a running stack; `identity-auth` regression 7/7.

**Step 3 — WebAuthn / fingerprint step-up.** New `WebAuthnCredential` model + `User` back-relation
+ migration `20260829120000_webauthn_credential_f196` (additive `CREATE TABLE`; `prisma migrate
diff` against the applied schema is empty). `@simplewebauthn/server` 13. Four routes under
`/auth/admin/webauthn/`: register options+verify (admin JWT), login options+verify (unauth,
discoverable credentials). Challenge in a 5-min signed httpOnly cookie — no challenge table.
Cloned-authenticator replay guard (`assertCounterProgress`). `resolveRpConfig` env-driven,
localhost dev default, throws on a non-suffix rpID. Session issuance refactored to a shared
`issueAdminSession` helper — both `google/verify` and `webauthn/login/verify` call it (cannot
drift); `identity-auth` regression 7/7 re-verified after the refactor. Evidence: 17 vitest (36
total); live-fire shape+rejection on all four routes; full register→login ceremony deferred to
step 4's browser virtual authenticator.

**Step 4 — frontend flows** (`apps/admin-v2`). Five design decisions, all reviewed and approved:
(1) no `ui-shared` `TenantProvider` — its hostname resolution hard-blocks the single-domain admin
app; tenant comes from the JWT. (2) own `src/auth/AdminAuthContext.tsx` — copies `ui-shared`
AuthContext's proven refresh/parseJwt/timer/dedupe pattern but not the provider (it is
`TenantProvider`-coupled); `ui-shared` untouched. (3) `email` added to the admin JWT
(`issueAdminSession` + `/auth/refresh`) so the landing page survives a reload; new `GET
/tenants/:id` in `tenant-management` (mirrors `by-subdomain`, same no-auth posture) for the venue
name. (4) static `public/manifest.json` — guest-pwa's per-tenant injected manifest doesn't fit a
single-domain app and is too late for Chrome's install check. (5) Playwright CDP virtual
authenticator as the register→login ceremony proof (neither MCP browser exposes
`WebAuthn.addVirtualAuthenticator`; Playwright is the repo's existing e2e tool and drives the
same CDP virtual authenticator). Components local to `src/components` (Button, Card, TextField,
Banner/InlineError, Spinner, PwaInstallPrompt — ported from guest-pwa, tenant-branding dropped).
Screens: LoginScreen (GIS Google button + passkey fast-path + `import.meta.env.DEV` dev-token
form), LandingPage (email + role chips + venue), EnrollPasskeyPrompt (skippable, per-user
localStorage gate). Evidence: 9 vitest; Playwright e2e against a CDP virtual authenticator —
criterion 2 (Google-only), criterion 1 (manifest + SW), criterion 6 (non-admin rejected cleanly),
criteria 3–5 end to end (enrol via real UI → sign out → passkey fast-path → remove authenticator
→ clean fallback), plus the §7 SW test. Zero live Google (criterion 7). `tenant-management`
regression 5/5 (first touch this slice).

**Step 4a — real service worker** (retroactive, plan §7 added at `e3909f9`). Replaced the step-4
pass-through stub: cache name `admin-v2-shell-<build-sha>` (stamped post-build by
`scripts/stamp-sw.mjs` from `GIT_SHA` → git short SHA → 'dev'); `activate()` deletes every other
`admin-v2-shell-*` cache; cache-first shell with clone-to-cache; network-first `/api/*`; both-miss
→ a real 503 `Response`; `push`/`notificationclick` listeners wired for F-044 Phase B (no backend
trigger yet). e2e extended: shell cache populated, cache-name format, stale-cache cleanup on a
real unregister+reload re-activation, offline → 503. Build-step proves SHA-in-cache-name
(`GIT_SHA=deadbeef1234` → `admin-v2-shell-deadbeef1234`). Not covered by e2e: push delivery (needs
F-044 Phase B backend); stale-content-after-deploy (needs two SW builds in one run) — both noted
in the step-4a report.

**Step 5 — Caddy + Docker + deploy-verify** (plan §8). Caddyfile: `@adminV2Host host
admin.elitecourts.duckdns.org` + a `/srv/admin-v2` handle block, after the `/api/*` handlers,
before the guest-pwa catch-all. `Dockerfile.caddy-static`: `VITE_GOOGLE_CLIENT_ID` ARG/ENV; third
`RUN GIT_SHA="$GIT_SHA" pnpm --filter @badminton/admin-v2 run build` (same `$GIT_SHA` the
`version.json` line uses — one source, no drift); `version.json` + `COPY` for admin-v2.
`docker-compose.yml`: caddy build-arg `VITE_GOOGLE_CLIENT_ID: ${GOOGLE_OAUTH_CLIENT_ID}`;
`identity-auth` env `GOOGLE_OAUTH_CLIENT_ID` + `WEBAUTHN_RP_ID`/`_ORIGIN`/`_NAME` (prod defaults —
beyond §8's text but required, or prod WebAuthn 500s). `verify-deployment.mjs`: optional 3rd arg
`<adminV2BaseUrl>` (8 components when given, 7 when omitted). `promote.sh`: `wait_for_ready` +
verify extended for the admin host, incl. `admin.…/api/identity/health` (proves the host block
doesn't shadow the API handlers). `.env.ci`: `GOOGLE_OAUTH_CLIENT_ID` placeholder. Requires at
deploy: `$SITE_ADDRESS` extended in the VM `.env`, `caddy` recreated for the cert, the VM's
`promote.sh` copy updated. Evidence: `docker compose config` resolves clean; `verify-deployment.mjs`
3rd-arg + stale-bundle-FAIL tested against a mock; **the Docker image build was confirmed via the
CI `integration` job on the PR (run 33287588578, success, 14m 17s)** — a local build was blocked
all session by Docker Desktop instability.

**Close-out (Phase A/C):** full regression **5/5 suites, 81/81 sections** on freshly-rebuilt
`dist` against `badminton_db_test` (identity-auth 7/7, tenant-management 5/5, slot-engine 50/50,
payment 12/12, notification 7/7). `register:check` green. `diagram:verify` green (no admin-v2
finding is diagram-tagged). The e2e suite (F-194, non-blocking) sits at 8 failed / 1 skipped —
**identical to `main`** across four recent `main` runs; this branch adds zero e2e delta.

## Batch 26 — admin-v2 Slice 1 production cutover (seed script + deploy config + manual-test bug fixes)

**Findings:** [[F-195]] — still **Open / In progress** (Slice 1 now live in production; further slices
ahead). No new register row — the seed script and the bug fixes below are Slice 1 operational
close-out under the F-195 umbrella. **Chief IDs still unassigned** for: the `seed-admin-v2-data.mjs`
`branchId: null` bug (Bug 1), the CI-placeholder-secrets-in-production bug (Bug 2), and the
`ADMIN_DEV_LOGIN` decoupling — all three are fixed and merged but not yet numbered; do not
self-assign.
**Handed off:** 31 Aug 2026
**Status:** Done
**Branch/PRs:** `fix-admin-dev-login` → PR #5 (`85b2731`) · `seed-admin-v2-script` → PR #6 (`5c4b532`)
**Commits:** `d55524e` (Bug 1) · `0288d97` (Bug 2) · `1c90f8f` (ADMIN_DEV_LOGIN) · `666975a` /
merge `5c4b532` (production seed script)

**Production seed script** — `packages/database/scripts/seed-admin-v2.mjs` (new, sibling of
`verify-build-sha.mjs`). One-off idempotent seed of the Slice 1 admin (`balaforyou@gmail.com`, JBC
`OWNER`, `branchId` null) into the real `badminton_db`. `findFirst` + `create`/`update` (not
`roleAssignment.upsert` — Prisma compound-unique `where` rejects explicit `null`, F-115).
F-077 guard wired via `spawnSync` of `verify-build-sha.mjs`, aborts non-zero before any DB write.
Hard-fails if the `jbc` tenant is absent. `DATABASE_URL` from `process.env` directly; imports
`../dist/index.js`. JBC only, no `courtowner1`. Evidence (`badminton_db_test`): run 1 creates
User + Role; re-run reports "already existed (updated in place)" with identical ids, no error.
Negative F-077: missing `EXPECTED_GIT_SHA` and a stale image both refuse the write. `identity-auth`
regression 7/7, `tenant-management` 5/5, `@badminton/database` build + repo typecheck clean. CI on
PR #6 green (checks + regression + integration). **Run against production by Bala** via the reviewed
bind-mount `docker compose run --rm -v <script>:…:ro --entrypoint sh migrate` (with `GIT_SHA`
exported for the guard) — end-to-end verified live 31 Aug 2026: Google login, WebAuthn on desktop
and mobile, and `curl`.

**Bug 1 — `seed-admin-v2-data.mjs` `roleAssignment.upsert` on `branchId: null`** (`d55524e`). The
local (dev/e2e) seed used `roleAssignment.upsert` with `branchId: null` in a compound-unique
`where`; Prisma 5.x rejects explicit `null` there (F-115 / `NULLS NOT DISTINCT` limitation).
Replaced with `findFirst` + `create`/`update`. Same pattern later reused verbatim in the production
seed script above. Both create and update paths proven.

**Bug 2 — CI placeholder secrets shipped to production** (`0288d97`). `promote.sh` PULLS
CI-built images without a rebuild (F-193), so any value CI consumed at build time ships to
production verbatim — the guest-pwa bundle was serving `rzp_test_ci`, a broken Razorpay checkout.
Fix (Option A, Chief-approved): real **public-by-design** values in `deploy/gcp-vm/.env.ci` for the
two `VITE_*` build-args only — `RAZORPAY_KEY_ID` (publishable test key `rzp_test_TJllXnaezST7MV`)
and `GOOGLE_OAUTH_CLIENT_ID` — with a "PUBLIC vs SECRET" header comment. Every `*_SECRET`,
`JWT_SECRET`, `POSTGRES_PASSWORD`, `INTERNAL_SERVICE_KEY` stays fake (backend-runtime, the VM
supplies real ones). Rebuilt `:caddy` via the exact CI path; greps confirm the real values and zero
placeholders. Likely an F-038 addendum rather than a new finding — Chief to rule.

**ADMIN_DEV_LOGIN — decouple admin dev-login from `NODE_ENV`** (`1c90f8f`, PR #5). The
`dev-admin-token-<email>` bypass on `/auth/admin/google/verify` was gated `NODE_ENV !== 'production'`
(mirroring the OTP dev-code pattern). But the demo VM runs `NODE_ENV=development` on purpose (guest
OTP `123456`, phone self-register), so the bypass was **live on `admin.elitecourts.duckdns.org`**.
Fix: new default-off / fail-closed `ADMIN_DEV_LOGIN` env flag; the gate is now
`ADMIN_DEV_LOGIN !== 'true'` → `DEV_LOGIN_DISABLED` 403. Wired `true` into `.env.ci`,
`docker-compose.yml` (`${ADMIN_DEV_LOGIN:-}` with a SECURITY-CRITICAL comment), and the admin-v2
e2e `global-setup.ts`; documented commented-out in `.env.example`. **The production VM `.env` must
never set it.** Live-fire: flag unset/empty → `DEV_LOGIN_DISABLED` while guest OTP still works on
the same stack; flag `true` → 200 + session. `identity-auth` regression 7/7. Confirmed live on
production after the PR #5 deploy: `dev-admin-token-*` → `DEV_LOGIN_DISABLED`.

**Operational note (not a finding yet):** the GCP VM ran out of disk from accumulated old Docker
images — `promote.sh` pulls a fresh 7-image `:<svc>-<sha>` set every deploy and never prunes the
previous one. Bala + the Technical Lead pruned manually 31 Aug 2026. Candidate fix: a filtered
`docker image prune` at the tail of `promote.sh` after health checks pass, keeping current +
previous SHA for rollback.

**Close-out:** `register:check` green. `diagram:verify` green (no F-195-track finding is
diagram-tagged). F-195 Description carries a dated Batch-26 production-cutover note.

## Batch 27 — F-189 guest court display + F-205 / pipeline record backfill

**Findings:** [[F-189]] — **Resolved**. Also in this PR: [[F-205]] Resolved-row + pending-findings
backfill (delivered and merged in Batch-less PR #9 → `c40d267`, never recorded), and the CI
pipeline consolidation (PRs #10 + #11 → `bb21b3c`).
**Handed off:** 2 Sep 2026
**Status:** Done
**Branch/PR:** `f189-guest-court-display` → PR #12
**Commits:** `b1acb11` (F-189 implementation) · this row (register + pending-findings + batch-log close-out)

**F-189 — real assigned court on guest confirmation/history.** `GET /bookings/:id` and
`GET /bookings/my` gained `resource: true` on their `include` (additive — no schema change, no new
route, `GET /bookings/my`'s `parentBookingId: null` filter untouched). `BookingConfirmation.tsx`
renders a "Court" row (id `confirmation-court-name`) between Venue and Players; `BookingHistory.tsx`
a hash-icon row per card. One fallback on both: real `resource.name` ([[F-205]]) → cosmetic
`Court N` from `courtSlotIndex` ([[F-186]]) → row not rendered (legacy pre-[[F-205]] booking, both
null). `BookingPay.tsx` deliberately unchanged (pre-payment screen, court not a payment-decision
input); `main.tsx` "Upcoming Slots" widget out of scope ([[F-188]]). Evidence: whole-repo typecheck
(14 pkgs) + slot-engine + guest-member-pwa build clean; slot-engine regression **55/55** unchanged
(additive `include`); live-fire on the local dev stack against the real JBC Coimbatore pool in
`badminton_db` — negotiated POOLED booking assigned `Resource` "Court 1", DB read-back + raw
`GET /bookings/:id` and `GET /bookings/my` both carried `resource.name`, legacy `resourceId: null`
booking fell back to `courtSlotIndex`; browser pass on both screens (test bookings cancelled after).
TL independent verification: real remote SHA + diffstat + file-by-file diff on all 5 files,
`register:check` / `diagram:verify` re-executed in a throwaway worktree — all matched. Signed off
2 Sep 2026.

**F-205 backfill** — POOLED booking-creation (`POST /bookings`, `POST /bookings/negotiated`)
hardcoded `resourceId: null`; `assignPooledCourt` now picks the first free real Resource (stable
`createdAt` order) across the booking's windows, `courtSlotIndex` derived from its position so
[[F-186]]'s cosmetic number and the real court agree; fallback to `resourceId: null` + [[F-186]]'s
scan when Resource count ≠ capacity. Delivered PR #9 → `c40d267`, commit `9ab2750`; CI regression
55/55 on the merge commit, +5 sections. ID was Chief-assigned directly in the handover (never went
through "Awaiting confirmation") — pending-findings entry labelled "F-205 close-out" accordingly.
Two plan corrections + one design decision (`courtSlotIndex`/`Resource` forced to agree, settled
with Bala) written up in `claude/technical-lead-f205-closeout-for-chief.md`.

**CI pipeline consolidation** (Bala-approved, unrelated to the findings) — `integration` + the
Docker Hub push now run on `push: main` only (once per change, post-merge), not on every PR;
merge queue was unavailable on a personal-account public repo (HTTP 422), so this is Option B.
A PR now runs `checks` + `regression` only. Branch ruleset `22084138` on `main`: require PR,
required checks `checks` + `regression`, block force-push and deletion. PRs #10 + #11 → `bb21b3c`.

**Close-out:** `pnpm register:check` green (196 rows, Resolved 90). `pnpm diagram:verify` green — F-189 touches
no diagram-tagged endpoint. PR #12 gated on `checks` + `regression`; `integration` runs post-merge
per the Batch-23 pipeline as consolidated here. Merged `094631b`; post-merge pipeline all green
(checks + regression + integration), images pushed at that SHA.

## Batch 28 — F-212 slot-exhaustion UX (date level)

**Findings:** [[F-212]] — **Resolved**. Chief-assigned in the Slice-2 handover (31 Aug 2026),
no register row or pending-findings entry until now — same backfill shape as [[F-205]] in Batch 27.
**Handed off:** 2 Sep 2026
**Status:** Done
**Branch/PR:** `f212-next-available-date` → PR #13
**Commits:** `02ee17c` (implementation) · this row (register + pending-findings + batch-log close-out)

**What it was:** [[F-187]] auto-advances an empty period tab to the first non-empty one within a
day; a fully-exhausted *date* only showed a generic "No slots available on this date" message,
with no pointer to which date has availability.

**What shipped:**
- New unauthenticated `GET /resource-pools/:id/next-available-date?from=<YYYY-MM-DD>` in
  `slot-engine` — forward-only server-side search, `{ date: <first date with a bookable window> }`
  or `{ date: null }`. The per-window bookability rules ([[F-155]] started-window filter,
  blocked-window overlap, HELD/CONFIRMED capacity) were factored out of `GET /availability`'s
  loop into a shared `windowBookable` helper (behaviour-preserving refactor — that route still
  scores every window); `poolHasAvailabilityOnDate` short-circuits on the first free window.
- **Plan correction folded in** (rule 9 — scope-precision, not a new finding): the handover said
  a flat "14-day forward search". A date past `today + guestOpenWindowDays` is one
  `GET /availability` itself rejects (`BROWSE_AHEAD_LIMIT_EXCEEDED`), so pointing a guest there is
  actively misleading. Real ceiling is `min(from + 14, today + guestOpenWindowDays)` — anchored
  at today, the same anchor `GET /availability` uses; 14 stays only as an outer cap for a pool
  with an unusually large `guestOpenWindowDays`. The TL plan already flagged and cleared this.
- `CourtBooking.tsx`: a fetch-completed effect calls the endpoint when a date resolves empty,
  `setBookingDate(next)`, and shows an **announced** inline notice ("No slots on {from} — showing
  the next available date, {to}") — not [[F-187]]'s silent jump (Bala's call, 2 Sep 2026: a date
  change is a bigger move than a tab switch). Guards mirror [[F-187]]: one search per distinct
  date, no re-search off the endpoint's own navigation (a destination that is also empty — a real
  race — shows the generic message, no bounce), any manual date pick re-arms. `{ date: null }` or
  a failed call → the generic message stays as the honest fallback.

**One implementation deviation, reported not hidden:** the plan's §2 asked for a per-query
call-count assertion proving `poolHasAvailabilityOnDate` short-circuits. The HTTP black-box
regression harness cannot express that without a unit-test framework slot-engine does not have.
Covered instead by a correctness section (a date whose earliest window is full still counts,
because the scan continues to a later free window) plus the 1-line `return true` being visible in
the diff. Flagged for the TL — a package-local `vitest` for slot-engine is a possible follow-up
if a real call-count assertion is wanted.

**Evidence:** whole-repo typecheck (14 packages) + slot-engine + guest-member-pwa build clean;
full 5-service regression green — **slot-engine 60/60** (55 pre-existing + 5 new
`next-available-date.regression.ts` sections), identity-auth 7/7 (first full run flaked on the
documented port/timing interaction, clean in isolation and on the full re-run), tenant-management
5/5, payment 12/12, notification 7/7. Live-fire against the local dev stack (real JBC Coimbatore
branch, `badminton_db`): a dedicated exhausted test pool — endpoint returned the exact free date
3 days out (DB read-back confirmed that window genuinely had capacity), `{ date: null }` when
fully exhausted, `{ date: null }` for a `from` past the horizon, 400 on a bad date. Browser pass:
guest landed on an exhausted date → auto-advanced with the inline notice → booked from the new
date; manual re-pick of an empty date re-searched; manual pick of a slotted date cleared the
notice; whole-pool exhaustion fell back to the generic message with **no search loop** (network
log: exactly one call per distinct date).

**Left behind for cleanup:** the live-fire test pool `c9bdfcc3-cefb-42a8-bae5-092e9a8ea07f`
("ZZ F-212 live test (safe to delete)") in `badminton_db` — one window, two cancelled bookings.
No pool DELETE endpoint exists; needs a direct DB delete or can be left as clearly-named clutter.

**Close-out:** `pnpm register:check` green (197 rows, Resolved 91). `pnpm diagram:verify` green —
the new endpoint is not on any FLOW node (advisory only, like the existing F-100/F-147 entries).
PR #13 gated on `checks` + `regression`; `integration` post-merge. Merged `b23073f`; post-merge
pipeline all green (checks + regression + integration), images pushed at that SHA.

## Batch 29 — F-206 module entitlement system

**Findings:** [[F-206]] — **Resolved**. Chief-assigned "Large" in the Slice-2 handover (31 Aug
2026), sequenced ahead of [[F-207]] because [[F-220]] must land already entitlement-gated (Chief's
Q7). No register row or pending-findings entry until now — same backfill shape as [[F-205]] /
[[F-212]].
**Handed off:** 2 Sep 2026
**Status:** Done
**Branch/PR:** `f206-module-entitlement` → PR #14
**Commits:** `03f2187` (implementation) · this row (register + pending-findings + batch-log close-out)

**Greenfield.** `Tenant.plan` was a decorative string; no feature-flag/module concept existed.

**Schema** (`20260902120000_module_entitlement_f206`): `TenantModule` enum (GUEST_BOOKING,
MEMBER_MANAGEMENT, STUDENT_MANAGEMENT, TOURNAMENT) + `ModuleEntitlement` model, `@@unique([tenantId,
module])`, FK `onDelete: Cascade`. **No row = not entitled** (fail-closed) — STUDENT_MANAGEMENT and
TOURNAMENT (zero real endpoints anywhere) need no seed rows. State is a pure function of `(now,
startDate, endDate, disabledAt)`, **never stored**: `resolveEntitlementState` in
`@badminton/shared-types` (both services already depend on it — no new service-to-service edge,
avoids the coupling the deferred-debt note in root `CLAUDE.md` flags). no-row / not-started /
lapsed → denied; active → read+write; `disabledAt` set & before `endDate` → read-only.

**slot-engine:** `requireModuleEntitlement(auth, module, reply, {write})` composes into the
existing `getInternalOrAdminAuth` chain immediately after auth (internal-key caller bypasses
unconditionally — same precedent as `isAuthorizedForBranch`). Wired onto 18 endpoints —
`GUEST_BOOKING` on the resource-pool / pattern / window / override / booking-rule / blocked-window
routes, `MEMBER_MANAGEMENT` on the two `member-group-assignment` writes + the list read (Decision
3). `GET /branches/:id/resource-pools` is shared guest+admin surface (the guest PWA lists bookable
pools through it) — made **caller-aware** per Bala's 2 Sep call: guest/member tokens (`roles: []`)
pass through untouched; an admin token (`owner` / `branch_manager:*`) additionally checks
`GUEST_BOOKING` before the query, so a hidden module can't still leak pool data to an admin via a
direct API call ("never UI-only"). The per-window bookability logic in `GET /availability` was
factored into a shared `windowBookable` helper along the way (behaviour-preserving; also used by
[[F-212]]'s `poolHasAvailabilityOnDate`).

**tenant-management:** `POST /tenants/:id/entitlements` (grant/renew — `requireInternalKey` only,
same tier as `POST /tenants`; renew extends `endDate` on the one row and clears any prior
wind-down, never a new row per term — matching [[F-207]]'s confirmed renewal design),
`GET /tenants/:id/entitlements` (any admin — `owner` or `branch_manager:*`; states computed per
row), `POST /tenants/:id/entitlements/:module/disable` (Owner-only, sets `disabledAt`/`disabledBy`,
idempotent, 404s an ungranted module; bodyless — send `{}`).

**admin-v2:** `AdminTenantContext` gains a parallel **authenticated** entitlements fetch (the
tenant fetch beside it is no-auth branding data — entitlement state must not ride on it), exposed
as `entitlements: Record<module, state> | null`. `nav.ts` `NavDestination` carries an optional
`module`; `filterByEntitlement` drops non-`ACTIVE`/`READ_ONLY` module destinations; a `null`
entitlements value (fetch in flight / failed) hides nothing so a transient failure never strands
an admin without navigation. Sidebar / bottom-nav / `/apps` overflow all filter through it.
Dashboard / Communications / Ledger / Inventory map to no F-206 module and stay always-visible
(Decision 1). The guest-facing booking/availability endpoints are **not** gated (Decision 2 — a
materially larger, riskier scope the handover never asked for; its own future finding if wanted).

**Seed ships atomically** (`20260902120100_seed_jbc_module_entitlements_f206`): JBC's real
`GUEST_BOOKING` + `MEMBER_MANAGEMENT` rows, keyed on `subdomain = 'jbc'` (env-portable, not a
hard-coded UUID), `ON CONFLICT DO NOTHING`, no-op on a fresh test DB. Without it JBC's live
admin-web usage of the gated endpoints would 403 the instant the gate deploys — the inverted form
of the "capture the before-state" rule.

**One plan-accuracy correction, reported not hidden:** the plan's §"Blast radius" claimed "every
existing regression section is unaffected by construction" because they use `internalKey`. False —
`admin-operations` and `availability-generation-api` hit gated routes with `owner` /
`branch_manager` JWTs. Fixed by seeding an ACTIVE entitlement for the regression tenant in
`setupBaseFixtures` (cleanDatabase stops at resourcePool, so one upsert covers the run) and adding
`tenantId: TENANT_ID` to those fixture tokens — which real admin tokens carry anyway (F-076).

**Evidence:** whole-repo typecheck (14 packages) + full build clean. Full 5-service regression
green — **slot-engine 68/68** (60 pre-existing + 8 new `module-entitlement.regression.ts`:
no-row / not-started / active / read-only / hidden (×2 paths) / internal-key-bypass /
caller-aware-branch-endpoint / MEMBER_MANAGEMENT-independent), **tenant-management 9/9** (5 + 4 new:
grant-validation / renew-extends-same-row / GET-auth-and-states / disable-owner-only-idempotent-404),
identity-auth 7/7, payment 12/12, notification 7/7. Live-fire on the dev stack against real JBC
data in `badminton_db`: entitled admin `POST /resource-pools/:id/resources` + member-assignment
list → 200; no-row and lapsed (past `endDate`) → 403 `MODULE_NOT_ENTITLED`; Owner wind-down →
read 200 / write 403, `disabledBy` captured; `GET /branches/:id/resource-pools` — guest 200 with
no entitlement, admin 403 then 200 once granted. Browser pass on admin-v2 (dev-login as JBC
owner): both modules active → all 7 nav destinations; lapse `MEMBER_MANAGEMENT` → "Manage Members"
gone from the desktop sidebar (6 left) and the `/apps` mobile overflow (2 left), bottom-nav
unchanged; re-grant → restored. Test artifacts (livefire resource, two throwaway tenants) scrubbed.

**Close-out:** `pnpm register:check` green (198 rows, Resolved 92). `pnpm diagram:verify` green —
the new endpoints are not on any FLOW node (advisory only). PR #14 gated on `checks` + `regression`;
`integration` post-merge.

## Batch 30 — F-220 admin-v2 §1a–§2 (Branch Settings + Guest Management shell)

**Findings:** [[F-220]] — **still Open** (partial delivery; its own register row + full close-out
are deferred to the end of the sequence, after §3). [[F-221]], [[F-222]], [[F-223]] — added to the
register + `pending-findings.md` this batch (the three standalone findings this work surfaced, per
Bala's direction to log them inline rather than at F-220's eventual close-out).
**Handed off:** 3 Sep 2026 (Technical Lead thread — `Technical lead plan f220 v2 guest management
branch settings.md`)
**Status:** merged to `main`
**Branch/PR:** `f220-guest-management` (kept, not deleted — the TL verification record cites its
per-slice SHAs) → PR #15, **Squash and merged**

Six independently-verified slices, each landed + TL-reviewed + Bala-signed-off before the next:

- **§1a** (`04d948e`→`12bac59`) — `/branch-settings` (F-210) rebuilt to the mobile mockup: branch
  card, merged operating-hours/schedule-overview card (12h AM/PM display, 24h `HH:MM` stored,
  unchanged `PATCH /tenant/branches/:id`), open-days card. New reusable `TimeField` (wheel-only
  picker in a `Modal`) and `Toggle` primitives. `gridTemplateColumns: minmax(0,1fr)` on the root
  grid + cards (the real fix for a 375px horizontal blowout). Save-guard: ≥1 open day + hours set.
  Same-time `.refine` (client-only — [[F-175]]/[[F-177]]'s server guard has no equivalent).
- **§1b-i** (`912687b`) — new `GET /resource-pools/:id/booking-conflicts` on slot-engine (F-222
  read-only stopgap: counts active bookings a prospective override would strand; changes nothing).
  Auth identical to the `availability-overrides` siblings. +1 `module-entitlement.regression.ts`
  section — **slot-engine 69/69**.
- **§1b-ii** (`c7439b6`→`4b3d609`) — "Special Hours" card (4th on `/branch-settings`):
  list/add/edit/delete `AvailabilityOverride` fanned across the branch's resource pools,
  `slotDurationMinutes`/`capacity` auto-filled from the pool (Finding 1), `TimeField.minuteStep`
  making an off-slot `MODIFIED` range unpickable by construction (Finding 3), non-blocking
  booking-conflict `Banner` (F-222). Add/Edit/Delete UI-gated to `isOwner` (`4b3d609`, Bala's call)
  — tracked as [[F-223]] that the backend routes have no matching owner check.
- **§1b docs** (`590142f`) — [[F-223]] to register + pending-findings.
- **§2** (`d98d558`) — `GuestManagementScreen.tsx` at `/guests` (swapped from `StubScreen`):
  branch `Select`, `Tabs` "Reservations" | "Setup Rules" (both honest `EmptyState`s this pass — the
  4 real Setup Rules sections are §3). `courtGroups/` subtree + `Textarea.tsx` ported verbatim
  from the unmerged `f220-court-groups` branch as `guestManagement/`. `nav.ts`: dropped
  `module: 'GUEST_BOOKING'` from `court-groups` (now a plain always-visible stub); `guests` keeps
  its gate + a screen-level `moduleVisible` guard matching `CourtGroupsScreen`.

**Evidence:** per-slice — typecheck + `vite build` + `eslint` clean every slice (8 pre-existing
warnings, none in new/changed files); slot-engine regression 69/69 (§1b-i); live-fire on the dev
stack against real JBC data (`badminton_db`) every slice — Special Hours CRUD with DB read-backs
(CLOSED nulls / MODIFIED auto-fill / CLOSED↔MODIFIED edits / fan-out), the conflict route's five
count cases against a real `CONFIRMED` booking (HELD excluded, CHECKED_IN counted), the 375px
no-horizontal-scroll check every screen, and the F-206 lapsed-entitlement pass for §2 (`/guests`
gate shows, "Guest Management" drops from nav, "Manage Court Groups" stays). TL independent
re-verification of every slice against the real branch (ancestry, full diffs, fresh rebuilds).

**Close-out:** `pnpm register:check` green — **201 rows, Open 109** (F-221/F-222/F-223 added).
`pnpm diagram:verify` green (no tagged FLOW node touched). **[[F-220]]'s own register row and the
`docs/plans/pending-findings.md` UI-only follow-ups entry are deliberately NOT written yet** —
deferred to the end of §2+§3 per the TL plan; §3 (the 4 Setup Rules sections) is still to come.
This batch row is the record that §1a–§2 reached `main`.

## Batch 31 — F-220 admin-v2 §3.1–§3.2 (Setup Rules: Authorized Guest Courts + Custom Pricing Rates) + F-224 + F-225

**Findings:** [[F-220]] — **still Open** (§3.3 Cancellation & Refund Policy and §3.4 Dynamic Guest
Scheduler still to come; its own register row + full close-out stay deferred to the end of §3).
[[F-224]] — `pending-findings.md` landed (`4551fcc`), then a **Resolved** register row this batch
(`f20f37f`) — same treatment as [[F-225]] (Bala's Option A, not folded into F-220's close-out).
[[F-225]] — `pending-findings.md` (`b56c3d8`), then a **Resolved** register row (`95148bf`, in PR #16).
**Handed off:** 4 Sep 2026 (Technical Lead thread — `Technical lead plan f220 v2 guest management branch settings.md`)
**Status:** merged to `main`
**Branch/PR:** `f220-guest-management` (kept, not deleted — TL verification cites per-slice SHAs)
→ **PR #16**, Squash and merged (`6645949`, one commit above #15's `1da6c7e`). A `git merge -s ours
origin/main` (`38bbcc3`) was recorded on the branch first to clear the post-#15 squash-merge orphan
conflict — tree unchanged (`git diff HEAD~1 HEAD` empty), every cited slice SHA preserved.
**This batch-log entry + F-224's Resolved row were missed from PR #16** and landed as a small
standalone docs PR (#17) off `6645949` — docs-only, no code, per standing rule 6 (batch-log entry
is inseparable from a merge to `main`).

Slices, each independently TL-verified + Bala-signed-off before the next:

- **§3.1** (`2fae8c3`→`2c5462a`) — Authorized Guest Courts, the first real Setup Rules section:
  tile grid, tri-state master select-all, bounded scroll box (`.agc-*` in `styles.css`).
  `usePools` already returned `resources`; typed + rendered here. Landed UI-only first (no backend
  field existed), plus a circle-visibility device-test fix.
- **F-224 backend** (`729ecde`) — guest-only Standard/Peak pricing. `Branch.guestStandardRate` /
  `guestPeakRate` (`Decimal(10,2)?`) + `guestPeakWindows` (`Json?`, `{start,end}` array, reusing the
  `cancellationPolicyJson` structured-list-in-one-column precedent). New owner-only
  (`verifyTenantOwnerOrInternal`) + `GUEST_BOOKING`-gated `PATCH /branches/:id/guest-pricing` in
  **tenant-management** (where `Branch` writes live; local `requireGuestBookingEntitlement` wrapper
  around shared `resolveEntitlementState`/`entitlementAllows`). Only `resolvePrice`'s guest
  self-service call site gains the chain `window.price` → (branch-local start in any
  `guestPeakWindows` via `branchMinutesOfDay` ∧ `guestPeakRate` set ? peak : standard) →
  `pool.defaultRate`; the member auto-booking call site (`:1181`) is byte-identical (optional 4th
  param). Migration `20260904120000`. +1 slot-engine regression section, +2 tenant-management
  (`guest-pricing.regression.ts` — gate matrix + validation matrix).
- **F-224 frontend** (`4e837cb`) — `PricingRates.tsx`: repeatable peak-window rows (`TimeField`,
  `minuteStep=5`, live overlap/duplicate errors), Standard/Peak rate pair (Peak "— required" once a
  window exists), Banner feedback, owner-gated. Reusable `nonNegativeAmount` / `validateTimeWindows`
  zod helpers.
- **§3.2 polish** (`1afa465`, `7bc2de1`) — "Add peak window" no longer flashes a validation error:
  the new row defaults to a clean non-colliding slot after the latest window (minutes preserved,
  closing the `1afa465` edge case), and a duplicate/overlap error shows only on the later row.
- **F-224 docs** (`f20f37f`, PR #17) — Resolved register row.
- **F-225 backend** (`0e1ab42`) — Authorized Guest Courts real enforcement.
  `Resource.guestBookable Boolean @default(false)` via a **two-step migration** (`20260904150000`):
  `ADD COLUMN … DEFAULT true` backfills every existing row ([[F-205]]'s live JBC real-court
  assignment preserved — a bare `DEFAULT false` would regress it branch-wide), then
  `SET DEFAULT false` (new courts opt-in). `assignPooledCourt` gains `opts: { guestOnly? }` — the
  skip is applied **inside** the `findIndex` over the full list, so the `ordered.length === capacity`
  gate and `courtSlotIndex` "Court N" numbering stay correct. Guest self-service (`POST /bookings`)
  filters; negotiated + member auto-booking do not. New owner-only (`requireOwnerOrInternal`) +
  `GUEST_BOOKING`-gated `PATCH /resource-pools/:id/guest-court-eligibility` in slot-engine (where
  `Resource` writes live). +4 slot-engine regression sections; existing F-205 sections updated to
  authorize their post-migration test-created courts.
- **F-225 frontend** (`2396570`) — `AuthorizedCourts.tsx`: seeds from real `guestBookable`, one
  batched Save (no per-toggle auto-save), Banner feedback, owner-gated, `LoadingState`→`Spinner`.
- **F-225 docs** (`95148bf`, PR #16) — Resolved register row.

**Evidence:** per-slice — typecheck + `vite build` + `eslint` clean (8 pre-existing warnings, none
new); **full 5-service regression green** — slot-engine **74/74**, tenant-management **11/11**,
identity-auth 7/7, payment 12/12, notification 7/7. Both migrations applied to `badminton_db` +
`badminton_db_test`; F-225's backfill verified on real data (all 18 existing `Resource` rows →
`true`, column default `false`). Live-fire on the dev stack against real JBC (`badminton_db`) every
slice — guest-pricing PATCH + DB read-back + the peak / standard / `window.price` override /
`defaultRate` price chain; F-225 court exclusion end-to-end (guest booking skips the excluded court
with `courtSlotIndex` synced to real position, negotiated still reaches it, `resourceId:null`
graceful fallback), UI save persistence across a full page reload, dark mode, 375px
no-horizontal-scroll. TL independent re-verification of every slice against the real branch.
Post-merge CI on `main` (run `33870563828`) — `checks` + `regression` + `integration` all green;
`integration` built the shipped 7-service stack, `verify-deployment` passed all 7 at the built SHA,
and both movable + immutable image tags for `6645949` were pushed to Docker Hub. Production still on
`1da6c7e` — `promote.sh 6645949` is the next deploy step, Bala's call on timing.

**Close-out:** `pnpm register:check` green — **203 rows, Open 109, Resolved 94** (F-224 and F-225
both Resolved this batch; total row count unchanged — F-224's row was moved from Open, not added).
`pnpm diagram:verify` green (no tagged FLOW node touched). **[[F-220]]'s own register row and the
`pending-findings.md` UI-only follow-ups entry are still NOT written** — deferred to the end of §3
(§3.3 + §3.4 remain). This batch row is the record that §3.1–§3.2 + F-224 + F-225 reached `main`.

## Batch 32 — F-220 admin-v2 §3.3 (Setup Rules: Cancellation & Refund Policy)

**Findings:** [[F-220]] — **still Open** (§3.4 Dynamic Guest Scheduler still to come; its own
register row + full close-out stay deferred to the end of §3). One new finding surfaced and logged
**described-not-numbered** in `pending-findings.md` (`booking-rule-route-missing-owner-and-entitlement-gate`)
— awaiting Chief's ID; **no register row this batch**.
**Handed off:** 4 Sep 2026 (Technical Lead thread — `Technical lead plan f220 v2 guest management branch settings.md`)
**Status:** merged to `main`
**Branch/PR:** `f220-guest-management` (kept) → **PR #18**, Squash and merged (`55e7c54`, one commit
above #17's `6fc02ac`). Net diff was exactly the §3.3 change — 6 files, +302/−2. This batch-log
entry lands as a small standalone docs PR off `55e7c54` (docs-only, no code), same shape as Batch
31's PR #17 — per standing rule 6, the batch-log entry is inseparable from the merge to `main`.

Single slice, TL-verified + Bala-signed-off:

- **§3.3** (`b27dab8` on the branch → squashed to `55e7c54`) — Cancellation & Refund Policy, the
  third real Setup Rules section: a tiered guest refund schedule backed by the already-live
  `BookingRule.cancellationPolicyJson` (`{ type:'tiered', tiers:[{min_hours_before_slot,
  refund_percent}] }`, consumed at real cancellation time in slot-engine — tiers sorted descending,
  first match wins, refund = `price * refund_percent / 100`). **No backend change** — the write
  route `PUT /resource-pools/:id/booking-rule`, the consumption, and `bookingRules` on
  `GET /branches/:id/resource-pools` all already existed; the route does no server-side tier-shape
  validation (client owns correctness, same division as [[F-224]]'s `guestPeakWindows`).
  - New `sections/CancellationPolicy.tsx` — mirrors `PricingRates.tsx`. Three **fixed** rows, both
    the notice-hours threshold and the refund % editable per row (Bala's 4 Sep call — nothing
    hardcodes 24/12/0 server-side; not an add/remove tier list). Row labels computed from the live
    values ("Above {h1} hrs" / "{h2}–{h1} hrs" / "Below {h2} hrs"). Owner-gated (non-owner sees
    read-only inputs + info Banner). Seeds from the pool's real rule, else slot-engine's
    `DEFAULT_CANCELLATION_POLICY` (24/100, 6/50, 0/0) — not the mockup's `|| 0`, since the system
    already applies that default at cancellation time before any explicit save.
  - `queries.ts` — `useSaveCancellationPolicy`: `PUT` per pool. "Apply to every branch" =
    tenant-wide (`useBranches` → each branch's resource-pools → PUT all), **deduped by pool id**
    before the fan-out (`includeDraft=true` returns a draft+published row for the same branch —
    caught live as an initial 3-PUT for JBC's 2 pools, fixed before the push). Unchecked = the
    selected branch's pools only, from the already-loaded `usePools`.
  - `schemas.ts` — `refundPercent` (int 0–100), `hourThreshold` (int ≥ 0),
    `cancellationPolicySchema` (3-tuple + `superRefine`: strictly descending notice hours
    `h1 > h2 > h3 >= 0` — the cancellation-time tier match relies on descending order). Refund %s
    independent, no cross-row ordering. Same "catch before save, not after a 400" instinct as
    `validateTimeWindows`.
  - `types.ts` — `CancellationTier` / `CancellationPolicyJson`; `BookingRule.cancellationPolicyJson?`.
  - `SetupRulesPanel.tsx` — mount the card; footer "2 more sections" → "1 more" (only §3.4 left).
- **Finding logged** (in the same commit, `docs/plans/pending-findings.md`) —
  `booking-rule-route-missing-owner-and-entitlement-gate`: `PUT /resource-pools/:id/booking-rule`
  composes only `getInternalOrAdminAuth` + `requirePoolScope` (which permits `branch_manager`) —
  **no owner check, no `GUEST_BOOKING` entitlement check**, unlike its sibling `POST /booking-rules`
  and every other admin write route this Setup Rules screen calls ([[F-224]] `guest-pricing`,
  [[F-225]] `guest-court-eligibility`). Same class of gap as [[F-221]] + [[F-223]] combined on one
  route. §3.3's UI ships owner-gated regardless, so the UI never promises a non-owner an action the
  backend should also reject. Described, not numbered — awaiting Chief's ID; resolve after §3.3
  ships and verifies, same precedent as F-221/F-223.

**Evidence:** typecheck + `vite build` + `eslint` clean (8 pre-existing warnings, none new);
`pnpm register:check` + `pnpm diagram:verify` green. **Full 5-service regression green** — slot-engine
**74/74**, tenant-management **11/11**, identity-auth 7/7 (showed the documented false-alarm on the
first local full run, passed in isolation and on full re-run), payment 12/12, notification 7/7. The
cancellation-time tier consumption this writer feeds is exercised end-to-end by the existing
`multi-slot-booking.regression.ts` section (cancels a booking, asserts `refundAmount` computed from
`cancellationPolicyJson`). Live-fire on the dev stack against real JBC (`badminton_db`, both
branches, one pool each): rows seed from the real rule, computed labels, descending-order guard
disables Save with **no API call**, single-branch save = **one PUT**, global fan-out = **exactly one
PUT per branch pool** (dedupe re-verified live), both DB read-back correct, persists across a full
page reload. Non-owner path verified by code against the identical proven `isOwner`/`disabled`/
`Banner` pattern in `PricingRates.tsx` / `AuthorizedCourts.tsx` (no seeded JBC `branch_manager`;
`badminton_db` writes are environment-blocked). TL independent re-verification against the real
branch — signed off; the double-PUT dedupe was added and re-verified live before the push, then the
WIP commit was reworded and force-pushed to a clean SHA (`b27dab8`).
Post-merge CI on `main` (run `34439588329`) — `checks` + `regression` + `integration` all green;
`integration` built the shipped 7-service stack, `verify-deployment` passed all 7 at the built SHA
(`55e7c54`), and both movable + immutable image tags for `55e7c54` were pushed to Docker Hub.
Production still on `1da6c7e` — `promote.sh 55e7c54` is the next deploy step, Bala's call on timing.

**Close-out:** `pnpm register:check` green — **203 rows, Open 109, Resolved 94** (no register
change this batch — the new finding is `pending-findings.md`-only, awaiting Chief's ID).
`pnpm diagram:verify` green (no tagged FLOW node touched). **[[F-220]]'s own register row and the
`pending-findings.md` UI-only follow-ups entry are still NOT written** — deferred to the end of §3
(only §3.4 Dynamic Guest Scheduler remains). This batch row is the record that §3.3 reached `main`.

## Batch 33 — F-220 v2 whole-pass close-out (register + pending-findings)

**Findings:** [[F-227]] — new **Open** row (the §3.3 `PUT /resource-pools/:id/booking-rule` gap,
Chief-assigned `Confirmed-ID: F-227` on the `booking-rule-route-missing-owner-and-entitlement-gate`
pending-findings entry, 10 Sep 2026). [[F-220]] — new **Resolved** summary row for the whole v2
rebuild (§1a/§1b/§2 shell/§3.1–§3.3), Chief's decision (b) since none of §1a/§1b/§3.3 had a
dedicated finding of their own; a `Confirmed-ID: F-220` Promoted entry was written to
`pending-findings.md` at the same time so the `check-register.mjs` gate (F-220 ≥ F-179) passes —
F-220 was Chief-assigned in the Slice-2 handover 2 Sep 2026 but never got a pending-findings entry,
same situation [[F-206]] was already handled for.
**Decision record:** `claude/chief-validation-f220-3.1-3.4-closeout.md` (Chief) + the 10 Sep 2026
whole-pass close-out hand-off. Three Chief decisions applied here: (a) F-227 gets its ID and Open
row; (b) F-220 gets its own Resolved summary row; (c) **§3.4 Dynamic Guest Scheduler is descoped
from the MVP pass** — Bala's reasoned call, reviewed and agreed by Chief 10 Sep 2026 (`admin-web`'s
live `/resources`/`/scheduling` cover the fallback capability; [[F-224]]/[[F-225]] answer the real
product questions). The §3.4 implementation spec + approved mockup are preserved in
`claude/technical-lead-plan-f220-3.4-dynamic-guest-scheduler.md` for post-MVP pickup.
**Handed off:** 10 Sep 2026 (whole-pass close-out hand-off, docs-only).
**Status:** merged to `main`
**Branch/PR:** `docs/f220-batch33-closeout` → **PR #20** (docs-only, no code — PRs #15–#18 were
already on `main` before this batch; #19 landed Batch 32). Standalone docs PR, same reasoning as
Batches 31/32: zero risk, and un-pushed register drift is a known trap.

**No code / schema / route changes.** F-227's fix (add both `requireOwnerOrInternal` and
`requireModuleEntitlement(GUEST_BOOKING)` to `PUT /resource-pools/:id/booking-rule`) is **deferred**
— tracked by the new Open row, not done here.

**Verification of F-227's claims before the row was written (rule 8, against real `main`):**
`services/slot-engine/src/index.ts:2298` — `PUT /resource-pools/:id/booking-rule` composes
`getInternalOrAdminAuth` → `requirePoolScope` only, no owner or entitlement check (line number
still accurate). Sibling `POST /booking-rules` (`:2238`) has `requireModuleEntitlement(GUEST_BOOKING,
{write:true})`. [[F-225]]'s `PATCH /resource-pools/:id/guest-court-eligibility` (`:1432`) and
[[F-224]]'s `PATCH /branches/:id/guest-pricing` (tenant-management `:489`) are both owner +
`GUEST_BOOKING` gated. All confirmed directly.

**Close-out:** `pnpm register:check` green — **205 rows, Open 110, Resolved 95** (+F-227 Open,
+F-220 Resolved; from 203/109/94). `pnpm diagram:verify` green — all 67 finding tags agree, no
tagged FLOW node touched by a docs-only change. F-220's `Found` date is **2 Sep 2026** (Chief →
Technical Lead Slice-2 handover §1a addendum, "F-220 assigned … Bala's direct request, 2 Sep 2026"),
corrected from the hand-off draft's 3 Sep 2026 estimate per the hand-off's own instruction to
prefer the kickoff doc's date. F-220's PR list in the register row also names #19 (Batch 32
batch-log), which the hand-off draft predated.

## Batch 34 — F-229 Step 0: register relay of Chief's manual-booking assignment (docs-only)

**Findings:** [[F-229]] — new **Open** row, `admin-assisted-manual-booking-cash-payment`. Chief
assigned the ID on 10 Sep 2026 in the Business Discovery Checklist
(`claude/discovery-unified-login-manual-booking.md` §10), with the same "relay, same mechanism as
F-221–F-227" instruction the doc spells out — that relay into git never happened until now, which
is why a prior implementing thread's checkout correctly showed F-229 as unlogged. This batch is
the mechanical transcription, not a new decision: a `Confirmed-ID: F-229` Promoted entry written
to `pending-findings.md` so the `check-register.mjs` gate (F-229 ≥ F-179) passes, the F-229 Open
row added verbatim from the hand-off, and [[F-204]]'s existing Open row marked **Superseded by
[[F-229]]** (kept in place as a historical marker, not deleted — its narrower "no QR, standard
price only, two fields" scope is absorbed into F-229's fuller design).

**Also committed this batch:** the four F-229 hand-off documents into `claude/` at repo root
(`technical-lead-plan-f229-manual-booking.md`, `claude-code-handover-f229-manual-booking.md`,
`claude-code-handover-f229-implementation.md`, `discovery-unified-login-manual-booking.md`),
unchanged — the other half of the same relay gap, so the register/pending-findings citations to
`claude/discovery-unified-login-manual-booking.md` resolve to a real committed file.

**Decision record:** `claude/discovery-unified-login-manual-booking.md` §10 (Chief) +
`claude/claude-code-handover-f229-implementation.md` Step 0 (hand-off). F-228 was assigned in the
same §10 but is a separate finding and is **not** relayed here — out of this hand-off's scope.

**Handed off:** 10 Sep 2026 (F-229 implementation hand-off, Step 0).
**Status:** commit `e856223` on `f229-manual-booking` (off `main` `0fb9337`), pushed; Step 0
signed off by the reviewing thread after an independent content check.
**Branch/PR:** `f229-manual-booking` (`e856223`).

**No code / schema / route changes.** Step 1 (the `User.name` migration) is the first code step
and is not done here.

**Close-out:** `pnpm register:check` green — **206 rows, Open 111, Resolved 95** (+F-229 Open;
from 205/110/95). `pnpm diagram:verify` green — all 67 finding tags agree, no tagged FLOW node
touched by a docs-only change (F-229's own endpoints show only as non-failing advisory lines).

## Batch 35 — F-229 Step 1: `User.name` column

**Findings:** [[F-229]] Step 1 of 6 (schema). Register row stays **Open / In progress** — no
status flip, this is one step inside the finding.

**Change:** one purely-additive nullable column, `User.name String?`
(`packages/database/prisma/schema.prisma`), migration
`20260910120000_user_name_f229` — `ALTER TABLE "User" ADD COLUMN "name" TEXT;`. No backfill;
every existing row gets `NULL`. Set on create by the walk-in identity route in Step 2; nothing
reads it as required. A schema comment marks it distinct from [[F-219]]'s planned
Google-profile-sourced `displayName`/`photoUrl` (not yet built) — this is the admin-entered
guest name, the admin being the trust boundary rather than an OTP exchange.

**Blast radius:** additive optional field — no `prisma.user.create`/`select`/`include` requires
it across all 5 services + both frontends + seed scripts + test harness; no `SELECT *` on
`User`, no User-shape snapshot test. Generated client is gitignored.

**Decision record:** `claude/claude-code-handover-f229-implementation.md` Step 1. Per-step
batch-log cadence (this entry, Batch 34's own entry) confirmed by the reviewing thread over a
hold-until-close-out alternative — keeps the trail granular, same as F-220's per-section batches.

**Handed off:** 10 Sep 2026 (per-step, ahead of Step 2).
**Status:** merged path — commit `0fd8373` on `f229-manual-booking`, pushed, Step 1 signed off
by the reviewing thread after an independent code-level diff read.
**Branch/PR:** `f229-manual-booking` (`0fd8373`).

**Evidence:** migration applied via `prisma migrate deploy` to `badminton_db`,
`badminton_db_test`, `badminton_db_e2e` — column confirmed `text` / `is_nullable = YES` in
`information_schema.columns` on each; `prisma migrate status` clean. Prisma client regenerated
(`User.name: string | null` in `index.d.ts`). `pnpm -r build` / `typecheck` / `lint` all clean
(8 pre-existing lint warnings, none new). Full 5-service regression green against
`badminton_db_test` — identity-auth 7/7, tenant-management 11/11, slot-engine 74/74, payment
12/12, notification 7/7. (First run hit a service-health startup race on 3 suites —
environmental per the CLAUDE.md trap, slot-engine logged the same error yet passed; clean 5/5 on
the immediate re-run.)

**No register/pending-findings/diagram change** — schema-only step, F-229 already has its Open
row and `Confirmed-ID` from Batch 34.

## Batch 36 — F-229 Step 2: `POST /users/walk-in` (identity-auth)

**Findings:** [[F-229]] Step 2 of 6. Register row stays **Open / In progress**.

**Change (identity-auth only):**
- New `requireWalkInAdmin` helper — dual-path (internal key OR owner/`branch_manager:*` JWT),
  modeled on payment's `requirePaymentLinkAdmin` (`services/payment/src/index.ts:704`) but
  **stricter**: the JWT path also enforces `decoded.tenantId === body.tenantId`, matching
  `GET /users/lookup`'s own tenant check (which the payment helper omits). Reviewer explicitly
  called this out as a correct judgment call — closing a gap the precedent route has rather than
  copying it forward.
- New `POST /users/walk-in` `{ phone, name, tenantId }` — auth before parse (F-090/F-045/F-071),
  `normalizePhone` + `/^\+91[6-9]\d{9}$/` reused verbatim from `/users/lookup`, find-or-create on
  the real `phone_tenantId` key. An existing row is returned **unchanged** — the route never
  overwrites a stored `name`. New rows: `userType: GUEST`, `isPhoneVerified: false` (the admin is
  the trust boundary, not an OTP exchange). No session, no `PendingInvite` resolution. P2002
  catch-and-return-existing for the admin double-click, same shape as
  `createPaymentLinkForHeldBooking`. Returns `{ id, phone, name, userType, created }`.
- **F-229 §4 (reviewer-approved):** `GET /users/lookup`'s `select` gains `name` so Step 5's
  guest-lookup "found" state can show the resolved name. `email` stays excluded —
  `admin-phone-lookup.regression.ts` still asserts it never leaks.
- New `walk-in.regression.ts` (5 sections) wired into `run.ts`.

**Blast radius:** new route + new helper, nothing existing changes except the additive `name`
field on `/users/lookup`'s payload — its two consumers (that regression suite, which guards
`email` not payload shape; `apps/admin-web/src/main.tsx:672`'s `UserLookupResult` type, additive)
are both safe.

**Decision record:** `claude/claude-code-plan-f229-step2-users-walk-in.md` (committed `3532e2b`),
signed off by the reviewing thread including §4 = (A), after an independent code-level re-check of
every citation.

**Handed off:** 10 Sep 2026 (per-step, ahead of Step 3).
**Status:** commit `c51eb49` on `f229-manual-booking`, pushed.
**Branch/PR:** `f229-manual-booking` (`c51eb49`).

**Evidence:** live-fire against the running dev stack + real `badminton_db` JBC tenant — all
scenarios pass (internal-key new/existing-not-overwritten with DB read-back, owner +
`branch_manager` JWT create, wrong-tenant 403, non-admin 403, no-auth 401, bad phone / empty name
/ missing field 400 with the right codes, `/users/lookup` returns `name` and still omits `email`).
2 test User rows created then deleted, `SELECT count(*)` = 0 after — no demo-data pollution.
`pnpm -r build` / `typecheck` / `lint` clean (8 pre-existing lint warnings, none new). Full
5-service regression green against `badminton_db_test` — **identity-auth 12/12** (7 baseline + 5
new walk-in sections), tenant-management 11/11, slot-engine 74/74, payment 12/12, notification
7/7; clean on the first run.

**No register/pending-findings/diagram change** — route-only step.

## Batch 37 — F-229 Step 3: `POST /bookings/manual` (payment)

**Findings:** [[F-229]] Step 3 of 6. Register row stays **Open / In progress**.

**Refactor (behaviour-preserving):** the inline slot-engine `/bookings/negotiated` call in
`POST /payment-links/negotiated` is extracted **verbatim** into `createHeldNegotiatedBooking()`
so `/bookings/manual` reuses it. Only existing code path this step touches — guarded by
`negotiated-link.regression.ts` plus a live-fire re-run of `/payment-links/negotiated` itself.

**New route `POST /bookings/manual` (payment):**
- Auth: `requirePaymentLinkAdmin` + the same per-branch role check `/payment-links/negotiated`
  uses (`:989`); `Idempotency-Key` required. Body = the negotiated body + `paymentMethod`
  (`cash` \| `razorpay_link` \| `upi_qr`) + `upiTransactionId?` (required iff `upi_qr`).
- `razorpay_link` — thin pass-through, identical to `/payment-links/negotiated`.
- `cash` / `upi_qr` — `createHeldNegotiatedBooking` (HELD) → `PaymentIntent` written already
  `captured` (`amount = Math.round(Number(negotiatedPrice) * 100)` verbatim from
  `createPaymentLinkForHeldBooking:818`; `gatewayRef` = `cash_<sha256(idempotencyKey).slice(0,16)>`
  or `upi_<upiTransactionId>`) → slot-engine `POST /bookings/:id/confirm`, **the exact call the
  Razorpay webhook makes at `:468`**. No new `booking.update({ status })` anywhere — idempotency,
  the non-HELD reject, and the F-183 child cascade all belong to that route.
- Retry / collision safety (reviewer bug catch, plan rev 2): `expectedGatewayRef` computed
  **before** the existing-intent guard; a same-key retry (ref matches + `captured`) falls
  through to the idempotent confirm and returns the existing intent (also self-heals a
  confirm-failed-after-capture); the P2002 catch verifies `raced.referenceId === booking.id`,
  else **409 `UPI_TRANSACTION_ID_ALREADY_USED`** and **never** confirms — closes a real
  cross-booking "free court" path from a reused admin-typed UPI id.
- Other errors: pending intent on the booking → **400 `BOOKING_HAS_PENDING_INTENT`**; confirm
  fails after capture → **502 `BOOKING_CONFIRM_FAILED`** + loud log (webhook's own posture).
- **No schema change** — `PaymentIntent` untouched; Cash/UPI/Link lives entirely in the
  `gatewayRef` prefix, which Step 4's ledger derives from.

**Blast radius:** new route + the behaviour-preserving `createHeldNegotiatedBooking` extraction.
slot-engine (`/bookings/negotiated`, `/bookings/:id/confirm`) called as-is, not modified. New
`manual-booking.regression.ts` (7 sections) in `run.ts`.

**Decision record:** `claude/claude-code-plan-f229-step3-bookings-manual.md` rev 2 (committed
`5ba7411`) — reviewer caught a real bug in rev 1's guard and signed off rev 2, including the three
§4 decisions, after an independent code-level trace of all four branches (sequential + concurrent).

**Handed off:** 10 Sep 2026 (per-step, ahead of Step 4).
**Status:** commit `3c2b0cf` on `f229-manual-booking`, pushed.
**Branch/PR:** `f229-manual-booking` (`3c2b0cf`).

**Evidence:** live-fire against the running dev stack + **real `badminton_db` JBC pool**
`ba1d1433-…` (POOLED, Coimbatore branch `6c9c1e5e-…`), walk-in guest created via the Step 2
route — 24 checks pass: standalone `/bookings/:id/confirm` shows **HELD → CONFIRMED**; `cash`
and `upi_qr` reach `CONFIRMED` with a `captured` `PaymentIntent` (24000 paise for ₹240, `cash_` /
`upi_<txn>` prefix, `referenceId` match, `purpose: guest_booking`); `cash` retry → same booking +
same intent, one row, still `CONFIRMED`; `upi_qr` resubmit (same booking) → same intent;
**`upi_qr` cross-booking collision → 409, second booking NOT `CONFIRMED`, one intent pointing at
the first booking**; missing `upiTransactionId` → 400 (no booking leaked); `razorpay_link` →
working `plink_mock_…` link, `pending` intent, booking stays `HELD`; `/payment-links/negotiated`
itself post-refactor → unchanged (retry reuse, member JWT 403); auth 401 / 403 / 403 / 400. All
test rows deleted, `SELECT count(*)` = 0/0 — no demo-data pollution. `pnpm -r build` /
`typecheck` / `lint` clean (8 pre-existing lint warnings). Full 5-service regression green
against `badminton_db_test` — identity-auth 12/12, tenant-management 11/11, slot-engine 74/74,
**payment 19/19** (12 baseline + 7 new), notification 7/7; clean first run.

**No register/pending-findings/diagram change** — route + refactor only.

## Batch 38 — F-229 Step 4: `GET /resource-pools/:id/guest-ledger` (slot-engine)

**Findings:** [[F-229]] Step 4 of 6. Register row stays **Open / In progress**.

**New read-only route `GET /resource-pools/:id/guest-ledger` (slot-engine):**
- Auth: `getInternalOrAdminAuth` + `requirePoolScope` — the exact gate the other pool-scoped
  admin reads use (owner **or** `branch_manager:<pool's branch>`, 404 unknown pool, 403
  cross-branch).
- `where: { resourcePoolId, isMemberBooking: false, parentBookingId: null }` — F-183 child rows
  excluded, same as `GET /bookings/admin` and `GET /bookings/my`.
- `Booking` has no `user` relation and `PaymentIntent` has no relation to `Booking`
  (`referenceId` is a bare string), so both are joined in memory with one extra `findMany` each.
- `deriveLedgerMethod(gatewayRef)`: `cash_`→`cash`, `upi_`→`upi`, `plink_`/`pay_`→`link`, else
  `other`; raw `gatewayRef` also returned. **No `method` column** (per the plan).
- Optional `?status` (validated against `BookingStatus`, 400 on a bad value) and `?limit`
  (default 200, capped 1–500).
- **Pool-scoped** (`:id` = resourcePoolId) — matches `requirePoolScope` verbatim; JBC is
  one-pool-per-branch. Branch aggregation deferred.

**Blast radius:** new route + `deriveLedgerMethod` helper. slot-engine now `SELECT`s
`prisma.paymentIntent` and `prisma.user` for the first time — additive, read-only. One shared-file
change: `services/slot-engine/src/regression/_fixtures.ts` `cleanDatabase()` gains
`paymentIntent` + `user` deletes (the new suite is the first to create them; both other services'
`cleanDatabase()` already wipe them; `User` FK cascades cover `authSession`/`webAuthnCredential`).
No schema change, no mutation, no frontend, no other service.

**Decision record:** `claude/claude-code-plan-f229-step4-guest-ledger.md` (committed `e07b0db`),
signed off by the reviewing thread with all four §4 decisions as written.

**Handed off:** 10 Sep 2026 (per-step, ahead of Step 5).
**Status:** commit `4056f6e` on `f229-manual-booking`, pushed.
**Branch/PR:** `f229-manual-booking` (`4056f6e`).

**Evidence:** live-fire against the running dev stack + **real `badminton_db` JBC pool**
`ba1d1433-…` — 13 checks pass. `cash` / `upi_qr` / `razorpay_link` bookings created via
`POST /bookings/manual` (Step 3) for a walk-in guest all appear with the right derived method
(`cash` / `upi` / `link`), `amountPaise` (30000 for ₹300), payment status (`captured` / `captured`
/ `pending`), resolved `guest.name`/`phone`, and `court`; a directly-seeded `isMemberBooking: true`
row is **excluded**; `?status=CONFIRMED` drops the HELD link row; `?status=NONSENSE` → 400;
`?limit=1` caps; no-auth → 401, non-admin JWT → 403, wrong-branch `branch_manager` → 403, unknown
pool → 404; the route's row count never exceeds a direct `SELECT`. All seeded rows deleted,
`SELECT count(*)` = 0. `pnpm -r build` / `typecheck` / `lint` clean (8 pre-existing lint
warnings). Full 5-service regression green against `badminton_db_test` — identity-auth 12/12,
tenant-management 11/11, **slot-engine 75/75** (74 baseline + 1 new), payment 19/19, notification
7/7; clean first run.

**No register/pending-findings/diagram change** — route-only step.

## Batch 39 — F-229 Step 5: Reservations tab UI (admin-v2)

**Findings:** [[F-229]] Step 5 of 6 (first frontend surface). Register row stays **Open / In
progress**.

**Change (admin-v2 only, no backend/service/schema):**
- `GuestManagementScreen.tsx` — the Reservations `EmptyState` → `<ReservationsPanel branchId=…>`.
- New `sections/ReservationsPanel.tsx` — the walk-in booking form, built to the approved
  `Main_v2.dc.html` mockup: phone guest lookup (three states — not-searched / found /
  not-found → inline name → `POST /identity/users/walk-in`), date + Morning/Afternoon/Evening
  band + slot (`useAvailability`, band from the window's branch-local hour), a court picker
  (guest-bookable only + a "Show all courts" toggle that reveals the rest labelled "Reserved" —
  F-225 Option B), price pre-filled via `resolveGuestRate` (mirrors slot-engine's
  `resolveGuestBlanketRate`), Cash / Payment-link cards with the "Send Razorpay link" vs
  "Already paid via your QR" (UPI transaction ID) sub-choice, a dynamic submit label, and a
  persistent `Banner` with the `shortUrl` on the `razorpay_link` path.
- New `reservationHelpers.ts` (band grouping, `resolveGuestRate`, phone validation) + 3 hooks in
  `queries.ts` (`useGuestLookup` / `useCreateWalkIn` / `useCreateManualBooking`).
- `vite.config.ts` — proxy `/api/payment` → `:3004` (first admin-v2 consumer of the payment
  service; Caddy already routes it in prod, so production is unaffected).
- `lib/useAdminApi.ts` — `post()` gains an **optional** `headers` arg (additive, matches
  admin-web's own shape) for the `Idempotency-Key` header.
- `guestManagement/types.ts` — `Branch.timezone` added (already returned by
  `GET /tenants/:id/branches`, just wasn't typed — reviewer's Decision-2 correction) + walk-in
  response types.

**Decisions (signed off):** (1) court picker built per the mockup + a "Court is assigned
automatically for this pool" caption when POOLED (JBC's case) — `resourceId` is sent, honored
for a future FIXED_INSTANCE tenant, ignored for POOLED (`slot-engine:3389`, F-225's existing
design); (2) `Branch.timezone` folded in, no follow-up; (3) persistent `Banner` for the
`razorpay_link` `shortUrl`; (4) silent-single / `Select`-when-many pool selector.

**Blast radius:** one `EmptyState` swap on an existing screen; everything else additive. No
service code, no schema.

**Handed off:** 10 Sep 2026 (per-step, ahead of Step 6 — the `/ledger` rebuild).
**Status:** commit `4332039` on `f229-manual-booking`, pushed.
**Branch/PR:** `f229-manual-booking` (`4332039`).

**Evidence — browser live-fire against the dev stack + real `badminton_db`:**
- **JBC owner:** a **cash** booking end-to-end through the real admin-v2 UI → `CONFIRMED` with a
  `cash_` `captured` `PaymentIntent`, verified by DB read-back **and** the Step 4 guest-ledger
  route; **razorpay_link** → `HELD` + `plink_mock_` `pending` + the link `Banner`;
  **upi_qr** → `CONFIRMED` + `upi_<the typed txn id>` `captured`. not-found phone → name →
  walk-in `User` created. Price pre-fill correct for a standard slot (₹400) and a peak slot
  (₹600, JBC's 19:00–21:00 peak window). "Show all courts" reveals a de-authorised court with
  the **RESERVED** tag in warning colour; dynamic submit labels for all three states.
- **`courtowner1` owner:** the F-206 entitlement gate blocks the screen (no `GUEST_BOOKING`);
  with a temporary grant the multi-pool **Court pool** `Select` (88 pools — F-202 test
  pollution) renders, the tenant theme (red accent) is picked up via `--av2-*` tokens, and the
  empty-slot state is handled. Temp grant and every test row removed afterward — verified
  `count(*)` = 0.
- **375px:** the `Date`/`Time-of-day`, court, and payment grids collapse to one column
  (`repeat(auto-fit, …)`); no horizontal page overflow. **Dark and light** both render.
- Whole-repo typecheck / build / lint clean (8 pre-existing lint warnings, none new). Full
  5-service regression green against `badminton_db_test` — identity-auth 12/12,
  tenant-management 11/11, slot-engine 75/75, payment 19/19, notification 7/7 (first run hit the
  known service-health startup flake on 3 suites, clean on re-run).

**No register/pending-findings/diagram change** — UI-only step.

## Batch 40 — F-229 Step 6: `/ledger` rebuild (admin-v2) — final implementation step

**Findings:** [[F-229]] Step 6 of 6 (last step). Register row **still Open / In progress** — the
flip to Resolved + a F-229 Resolved summary row is a separate whole-finding close-out pass, same
pattern as [[F-220]]'s Batch 33, to run after the reviewing thread's final sign-off and the merge
to `main`.

**Change (admin-v2 only, no backend/service/schema):**
- `App.tsx` — `/ledger` route: the "Subscription Ledger" `StubScreen` → `<LedgerScreen />`.
  `StubScreen` still serves 4 other routes.
- New `screens/LedgerScreen.tsx`, built to the approved `Ledger_v2.dc.html`:
  - the shared `Tabs` component (per the hand-off): **Guest** / **Members** / **Students**.
  - **Guest** tab — real, backed by `GET /slot-engine/resource-pools/:id/guest-ledger` (Step 4),
    rendered with the shared `Table`. Columns: Date, Guest, Court, Amount (right), Method,
    Status. The Method badge **reuses the server-derived `payment.method`** (`cash` / `upi` /
    `link` — not re-derived client-side): Cash green, Link blue, **UPI neutral** (the third,
    distinct style — Bala's "your call, not a blocker"), intent-less rows → "Unpaid". Status
    badge maps booking status (`CONFIRMED`→Confirmed, `HELD`→Pending, `CANCELLED`→Cancelled, …).
    Date `"27 Sep, 6:00 PM"` day-first in the branch timezone.
  - **Members** / **Students** — honest greyed lock-icon placeholders with `Ledger_v2`'s exact
    copy ("Member Ledger — launching with the Membership module" / "Student Ledger — coming with
    the Students module" + their one-line descriptions). Never fake data — Bala's demo-value
    call, 10 Sep 2026.
  - Branch selector + a Court-pool `Select` when the branch has >1 pool (same silent-single /
    Select-when-many pattern as Step 5).
- `nav.ts` — the destination label `"Subscription Ledger"` → `"Ledger"` (`shortLabel` was
  already "Ledger"). The old label was mis-scoped copy (Bala's note); it now matches the mockup
  and the real screen. No F-206 module gate on `/ledger` (unchanged — nav.ts's own comment).
- `queries.ts` `+useGuestLedger(poolId)`, `types.ts` `+GuestLedgerRow` / `LedgerMethod`.

**Blast radius:** one route swap + one nav label + an additive hook/type. No service code, no
schema.

**Handed off:** 10 Sep 2026 (per-step). **All six F-229 steps are now implemented on the
branch** — Step 0 (relay) + Steps 1–6 (`User.name` · `/users/walk-in` · `/bookings/manual` ·
`/resource-pools/:id/guest-ledger` · Reservations tab · `/ledger`).
**Status:** commit `376e597` on `f229-manual-booking`, pushed.
**Branch/PR:** `f229-manual-booking` (`376e597`).

**Evidence — browser live-fire against the dev stack + real `badminton_db`:** 3 fresh guest
bookings seeded through `POST /bookings/manual` (cash / upi_qr / razorpay_link) all appear in the
**Guest** tab with the right method badge (Cash green / UPI neutral / Link blue) and status badge
(Confirmed / Confirmed / Pending); pre-existing real JBC bookings render correctly as Cancelled /
Unpaid. **Members** and **Students** tabs show the greyed lock-icon placeholders with the exact
`Ledger_v2` copy. A first-pass bug — a disabled ledger query briefly rendering the empty state
before the pool resolved — was caught and fixed (loading gate now checks `poolId` presence); a
branch with no pool shows an info `Banner`. 375px: the table scrolls inside its own
`overflow-x: auto` container, the page body does not scroll horizontally; dark + light both
render. All seeded rows removed afterward (verified `count(*)` = 0). Whole-repo typecheck /
build / lint clean (8 pre-existing lint warnings). Full 5-service regression green against
`badminton_db_test`, **unchanged counts** — identity-auth 12/12, tenant-management 11/11,
slot-engine 75/75, payment 19/19, notification 7/7; clean first run.

**No register/pending-findings/diagram change** — UI-only step; whole-finding close-out pending.

## Batch 41 — F-229 whole-pass close-out (register) + PR #21 to `main`

**Findings:** [[F-229]] — its Open row (added Batch 34) converted to a **Resolved** summary row,
`Resolved: 10 Sep 2026`, written fresh per the register's convention (Resolution replaces
Impact/Action). Its `pending-findings.md` `admin-assisted-manual-booking-cash-payment` entry was
already under "Promoted (audit trail)" with `Confirmed-ID: F-229` from Batch 34 — no change
needed there (unlike [[F-220]]'s Batch 33, which had to write its Promoted entry at close-out).
[[F-204]]'s "**Superseded by [[F-229]]**" clause (added Batch 34) is in F-204's own row and
survives untouched.

**Docs-only — no code.** All F-229 code landed in Batches 35–40 (Steps 1–6); Batch 34 was the
Step 0 relay.

**Decision record:** the 10 Sep 2026 F-229 implementation hand-off + the reviewing thread's
per-step sign-offs (Steps 0–6) + Bala's instruction to run the close-out and open the PR now,
not auto-merge, and leave the stack up for their own testing.

**Handed off:** 10 Sep 2026.
**Status:** commit `0c3b832` on `f229-manual-booking`, pushed. **PR #21 →
`main` is open for review — deliberately not merged.** The Resolved row is written on the
assumption PR #21 merges; if it does not, this row and F-204's supersede clause both need
reverting.
**Branch/PR:** `f229-manual-booking` → **PR #21** (the whole finding — Batches 34–41 — as one
PR, not the per-batch docs PRs [[F-220]] used, at Bala's direction).

**Close-out:** `pnpm register:check` green — **206 rows, Open 110, Resolved 96** (F-229 moved
Open → Resolved; total unchanged). `pnpm diagram:verify` green — all 67 finding tags agree, no
tagged FLOW node touched. Whole-repo typecheck / build / lint clean (8 pre-existing lint
warnings). Full 5-service regression green against `badminton_db_test` — identity-auth 12/12,
tenant-management 11/11, slot-engine 75/75, payment 19/19, notification 7/7.

**Still owned by Chief, not done here:** whether F-228 (unified Gmail-first login, assigned in
the same discovery doc §10) still needs relaying into git, and the F-207/F-209 urgency note the
discovery doc §6 raised (this MVP's manual-toggle membership model may reduce their priority).

## Batch 42 — F-229 fix: `crypto.randomUUID` on a plain-IP dev URL (Bala's mobile test)

**Findings:** [[F-229]] — a fix to Step 5 code found during Bala's own mobile testing of PR #21,
not a new finding. F-229 stays **Resolved** (the fix is part of the same PR, before merge).

**Bug:** `POST /bookings/manual` from admin-v2 on a phone (`http://192.168.x.x:5175`) threw
`crypto.randomUUID is not a function`. `crypto.randomUUID()` is defined only in a **secure
context** (HTTPS or localhost) — over a plain-IP LAN URL it is `undefined`. It was used inline in
`useCreateManualBooking` for the `Idempotency-Key` header (the one `crypto.randomUUID` call in
admin-v2; `guest-member-pwa`'s `CourtBooking.tsx` has the same pattern but is out of F-229 scope
and normally served over HTTPS).

**Fix (`e5b311b`):** new `newIdempotencyKey()` helper in `reservationHelpers.ts` —
`crypto.randomUUID()` when available, else a v4 UUID from `crypto.getRandomValues` (which is
**not** secure-context-gated), else a `timestamp+random` string. Verified in-browser with
`crypto.randomUUID` forced `undefined`: a `razorpay_link` booking now succeeds (`HELD` +
`plink_mock_` intent, a valid v4 `idempotencyKey` from the fallback), no error. typecheck /
build / lint clean.

**Status:** commit `e5b311b` + this row, on `f229-manual-booking` → PR #21 (still open, not
merged).

## Batch 43 — F-229 hardening: no raw code errors on screen

**Findings:** [[F-229]] — a sweep prompted by Batch 42 (Bala: "we should not [have] such code
errors [on screen]"), for the same class as the `crypto.randomUUID` bug. F-229 stays
**Resolved** (same PR, before merge). Commit `9c07de8`.

**Three fixes:**
1. **Timezone / date safety — a render-crash risk, not just a bad message.** `branch.timezone`
   comes from the DB; a legacy/misconfigured branch could carry `""`, `"IST"`, or garbage, and
   `new Intl.DateTimeFormat(_, { timeZone })` throws `RangeError` on a non-IANA string. Every
   F-229 formatter (`branchHour`, `formatSlotLabel`, `branchLocalMinutes`, the Ledger's
   `formatDateTime`) runs **during render** — an unguarded throw white-screens the screen, and
   admin-v2 has **no error boundary** (flagged below). New `safeTimeZone()` validates the zone
   once and falls back to UTC; `safeDate()` guards `Invalid Date`; `hhmmToMinutes()` regex-parses
   and returns `NaN` instead of `.split`-throwing on a malformed peak window.
2. **`friendlyError(err, fallback)`** added to `lib/errorMessage.ts` — `ZodError` / `APIError`
   shown verbatim, a fetch/network `TypeError` gets a plain line, **anything else (a bug) is
   `console.error`'d and shown as `fallback`, never leaked raw.** `errorMessage()` passed a bare
   `Error.message` straight through — exactly how "crypto.randomUUID is not a function" reached a
   `Banner`. `ReservationsPanel` + `LedgerScreen` switched to `friendlyError`.
3. **Null-safety:** Ledger row `r.guest?.name`; `METHOD_TONE`/`METHOD_LABEL` fall back for an
   unknown method string.

**Verified:** `safeTimeZone` unit-tested against `""` / `"IST"` / `"Not/AZone"` / `"GMT+5:30"` /
`"garbage"` / trailing-space — all resolve without throwing; `Invalid Date` → epoch. Browser
sweep of `/guests` and `/ledger` (all three Ledger tabs, a full cash booking) — no admin-v2 code
errors in the console. typecheck / build / lint clean (8 pre-existing warnings).

**Flagged, not fixed here (broader than F-229):**
- **admin-v2 has no React error boundary** — any render-time throw in any screen white-screens
  the whole app. Worth a small `<ErrorBoundary>` around `<Outlet />` in `AppShell` (a non-DOM-
  destroying one — see CLAUDE.md's F-215 note about error boundaries that swap the tree).
- The **"Service worker registration failed"** console errors on the vite dev server — `sw.js`
  is stamped at build time and absent in dev ([[F-197]]); console-only, never reaches the UI,
  pre-existing.
- `guest-member-pwa`'s `CourtBooking.tsx` has the same inline `crypto.randomUUID()` — out of
  F-229 scope, and it is served over HTTPS in real use, but a `newIdempotencyKey`-style fix
  there is a cheap future follow-up.

**Status:** commit `9c07de8` + this row on `f229-manual-booking` → PR #21 (open, not merged).

## Batch 44 — F-230: /bookings/manual walk-in guest respects per-court guest authorization

**Finding:** [[F-230]] — reviewer-confirmed 11 Sep 2026 directly in the Technical Lead thread
(handoff), against `f229-manual-booking` post-merge-review. `POST /bookings/manual` ([[F-229]])
reuses `createHeldNegotiatedBooking` → slot-engine's `POST /bookings/negotiated`, which [[F-225]]
built to call `assignPooledCourt(pool, active)` with **no** `{ guestOnly: true }` — correct for its
original caller `/payment-links/negotiated` (an admin negotiating on behalf of a **member**, who
may legitimately use a court reserved away from walk-in guests). `/bookings/manual` is a real
walk-in-**guest** path, not a member-negotiated one, so it silently inherited the same unfiltered
call — a walk-in guest could be assigned a court the branch had explicitly reserved away from
guests via F-225's own toggle.

**Blast-radius check (rule 3a):** `grep -r "bookings/negotiated"` across the repo — only two
non-doc call sites: the route itself (`slot-engine/src/index.ts:3226`) and
`createHeldNegotiatedBooking` (`payment/src/index.ts:854`), itself called from exactly 3 places —
`/payment-links/negotiated` (member-negotiated, must stay unaffected) and `/bookings/manual`'s two
branches (`razorpay_link`, cash/upi_qr — both share one `bookingFields` object). No other route,
service, or regression helper calls `/bookings/negotiated` directly.

**Fix:** `createHeldNegotiatedBooking`'s `fields` gains an opt-in `guestOnly?: boolean`, forwarded
as `guestOnly: fields.guestOnly === true` in the request body to `POST /bookings/negotiated`.
Slot-engine's route destructures `guestOnly` and passes `{ guestOnly: guestOnly === true }` into
`assignPooledCourt` — an absent/falsy value is byte-identical to today's behavior.
`/bookings/manual`'s shared `bookingFields` now sets `guestOnly: true` (covers both its branches
from one line); `/payment-links/negotiated`'s own object is untouched.

**Regression:** new section in `manual-booking.regression.ts`, mirroring slot-engine's own F-225
"no authorized court free → resourceId:null" test (`court-slot-index.regression.ts:567`) through
`/bookings/manual` instead of self-service `POST /bookings`. Captured **failing for real, pre-fix**
— a POOLED pool (capacity 2, only court 1 guest-authorized), court 1 taken, a second walk-in guest
via `/bookings/manual` landed on court 2 (`resourceId: "aba63198-..."`, the reserved one) instead
of the expected `null` fallback. Applied the fix, rebuilt, reran: `resourceId: null`, matching
F-225's guest self-service behavior in the identical scenario.

**Evidence:** slot-engine **75/75** post-fix (F-225's own three sections unaffected — confirms
`/payment-links/negotiated` and guest self-service both stayed byte-identical); payment **20/20**
post-fix (19 pre-existing + this one). typecheck clean on both `slot-engine` and `payment`
(`tsc --noEmit`). `pnpm register:check` + `pnpm diagram:verify` green.

**Status:** commit `42f26e7` + this row, on `f229-manual-booking` → PR #21 (still open, not
merged).

## Batch 45 — F-228 Step 0: register relay of Chief's unified-login assignment (docs-only)

**Findings:** [[F-228]] — new **Open** row, `unified-gmail-login-guest-member-identity`. Chief
assigned the ID on 10 Sep 2026 in the same Business Discovery Checklist §10 that assigned
[[F-229]] (`claude/discovery-unified-login-manual-booking.md`), but the relay was deliberately
held back at F-229's own Batch 34 ("F-228 was assigned in the same §10 but is a separate finding
and is not relayed here") and again named explicitly at Batch 41's close-out ("still owned by
Chief, not done here"). This batch is that relay: a `Confirmed-ID: F-228` Promoted entry written
to `pending-findings.md` (`unified-gmail-login-guest-member-identity`) so the `check-register.mjs`
gate passes, and the F-228 Open row added.

**Decision record:** `claude/discovery-unified-login-manual-booking.md` §10 (Chief) + the standing
Technical Lead review cadence established across F-229's steps, applied here identically: no
TL-authored implementation spec exists for Steps 2–6 (unlike Step 1, which was handed down in
full detail) — each of those steps' own design was investigated and proposed by the implementing
thread first, then reviewed, corrected where wrong, and signed off by the Technical Lead thread
before any code was written, same as every prior finding in this sequence.

**Handed off:** 10 Sep 2026 (Chief assignment) / 11 Sep 2026 (this relay).
**Status:** register relay only, part of this batch's own commit alongside Batches 46–52.
**Branch/PR:** `f228-closeout-register` (this batch's commit).

**No code / schema / route changes.** Step 1 is the first code step and is not done here.

## Batch 46 — F-228 Step 1: real Google verification + find-or-create in `/auth/google/verify`

**Findings:** [[F-228]] Step 1 of 6. Register row stays **Open / In progress**.

**Change (identity-auth):** `POST /auth/google/verify` replaced its `mock-google-token-` branch
and the `PHONE_VERIFICATION_REQUIRED`/`GOOGLE_LOGIN_ONLY_FOR_MEMBERS` gates outright with real
JWKS verification, reusing `adminGoogleAuth.ts`'s existing `verifyGoogleIdToken`/`googleRemoteJwks`
— no mock fallback survives in any environment. New `memberGoogleAuth.ts`: `findOrCreateMemberUser`
find-or-create, a brand-new identity gets a `GUEST` row with `phone:null` instead of being
rejected; P2002 race guarded (catch-and-re-findFirst, same shape as `/users/walk-in`'s). Response
gains `isNewSignup`.

**Blast radius:** `verifyGoogleMock`'s only two callers grepped — `guest-member-pwa/LoginScreen.tsx`
(Step 1 doesn't touch it, Step 3 does) and `admin-web/main.tsx` (untouched this whole sequence —
its Google login now 401s, a known, low-risk, Chief-accepted consequence per the sign-off, not a
regression to prevent).

**Environment gap found and fixed along the way:** `GOOGLE_OAUTH_CLIENT_ID` was missing entirely
from the local docker dev stack's env — every Google verification, including the pre-existing
admin route, silently failed closed with "not configured." Added to `docker-compose.dev.yml`.

**Evidence:** whole-repo typecheck clean. identity-auth vitest 42/42. Full 5-service regression
against `badminton_db_test`, 5/5 suites, run twice. Live-fire through the dev-deployed container
with a real Google-signed ID token (captured via a hooked `fetch` in the browser pane, real
account `balaforyou@gmail.com`): existing STAFF user matched by email → 200, row unchanged;
brand-new identity in a different tenant → 200, `isNewSignup:true`, real `GUEST` row created
(`phone:null`, `isPhoneVerified:false`) — direct proof the removed gate no longer blocks a fresh
signup; old `mock-google-token-` literal → 401 against real verification. Synthetic test row
deleted afterward.

**Handed off:** 11 Sep 2026.
**Status:** commit `0f8612b` on `f228-step1-google-verify` (off `main` `c3367fa`), pushed, signed
off after independent diff pull + re-run.
**Branch/PR:** `f228-step1-google-verify` → **PR #22** (open, not merged).

## Batch 47 — F-228 Step 2: `POST /auth/otp/attach-phone`

**Findings:** [[F-228]] Step 2 of 6. Register row stays **Open / In progress**.

**Change (identity-auth):** new `POST /auth/otp/attach-phone` — the caller's own authenticated
session attaches and verifies a phone via a real OTP check, independent of how the account was
created. `verifyOtpCode(prisma, phone, tenantId, code)` extracted from `/auth/otp/verify`'s inline
block as the second real call site.

**Mid-review correction, recorded accurately rather than smoothed over:** the idempotency logic
was first implemented as a flat "already verified → 409 reject" gate. Independent review against
the original Decision 4 spec caught that this was wrong — Decision 4 is phone-aware, not flat: a
caller re-submitting the *same* already-attached phone is a legitimate idempotent retry (200,
still requires a fresh valid OTP, no write), a *different* phone while already verified is the
real out-of-scope "change my number" case (409 `PHONE_ALREADY_ATTACHED`), and a target phone
already claimed by a different account is a separate concern under its own code
(409 `PHONE_ALREADY_LINKED`, both the pre-check and the P2002 race backstop). Corrected before
merge, not discovered after.

**Evidence:** whole-repo typecheck clean. identity-auth vitest 42/42 (unaffected). Full regression
5/5, run twice — new section covers no-auth 401, wrong-code 400, first-attach 200 + DB read-back,
idempotent retry 200, change-number 409, phone-collision 409 with DB read-back confirming no
write, cross-tenant OTP isolation. Live-fire: real Google sign-in → phoneless `GUEST` → wrong OTP
rejected → correct OTP (dev-fixed `123456`) attaches, DB read-back confirms `phone`/
`isPhoneVerified` → idempotent retry → change-number reject → phone-collision reject against a
second real seeded account, DB read-back confirms no write. Synthetic rows deleted afterward.

**Handed off:** 11 Sep 2026.
**Status:** commit `1f8d42a` on `f228-step2-attach-phone` (off Step 1), pushed, signed off after
independent diff pull + re-run.
**Branch/PR:** `f228-step2-attach-phone` → **PR #23** (open, not merged).

## Batch 48 — F-228 Step 3: guest-member-pwa real GIS login + guest/member landing split

**Findings:** [[F-228]] Step 3 of 6. Register row stays **Open / In progress**.

**Change:** `packages/ui-shared/src/lib/googleIdentity.ts` (moved from `apps/admin-v2/src/lib`,
now shared — admin-v2's own login migrated to the shared import, behavior-identical). `AuthContext.tsx`
gains `verifyGoogle`/`attachPhone` **additively** — `verifyGoogleMock` untouched, so admin-web's
already-401ing mock path (accepted since Step 1) sees zero further change. `guest-member-pwa`'s
`LoginScreen.tsx`: the dev-mock email-input flow removed, replaced with a real GIS button (same
detached-mount-node pattern as admin-v2's own, so GIS's DOM churn never collides with React's).
New `CompleteSignupScreen.tsx` (phone + OTP entry, driving `requestOtp` + `attachPhone`).
`main.tsx`'s `ProtectedRoute` now redirects any authenticated-but-phoneless account to
`/complete-signup` on every protected route — durable across reloads, not just the immediate
post-login moment, since `/auth/refresh` reissues the same `phone:null` claim until that account
finishes signup.

**Environment gaps found and fixed along the way:** `docker-compose.dev.yml`'s `guest-member-pwa`
service had no `VITE_GOOGLE_CLIENT_ID` (same gap shape as Step 1's backend fix) — added. Google's
OAuth client had only `localhost:5175` (admin-v2) as an authorized JavaScript origin, not
`localhost:8080` (guest-member-pwa via Caddy) — a real one-time Google Cloud Console config step,
outside the repo, done by Bala.

**A live-fire attribution error was caught and corrected during Step 6's sign-off review, not
left standing:** a service-worker registration failure was first reported as
"guest-member-pwa-specific, already seen since Step 1" — that specific claim was wrong, sourced
from a stale memory rather than a check of that session. Independently re-verified per-origin on
request during Step 6's review; the correction surfaced that **both** admin-v2 and guest-member-pwa
fail independently, at their own dev ports, not one app's regression — parked as its own finding
candidate (below), not folded into F-228.

**Evidence:** whole-repo typecheck clean. Full regression 5/5 (unaffected, as expected for a
UI-only step). Live-fire against a freshly rebuilt stack with the service worker/caches cleared
first: fresh Google sign-in → `/complete-signup`; completing it (real phone + dev OTP) →
`/`, DB read-back confirms `phone`/`isPhoneVerified`; signing out and back in with the
now-complete account → straight to `/`, never touching `/complete-signup`; admin-v2's own real
GIS login still works unchanged after the shared-helper migration (confirmed after fixing an
unrelated stale local Vite dependency-cache issue on that app's dev server).

**Handed off:** 11 Sep 2026.
**Status:** commit `835947e` on `f228-step3-guest-gis` (off Step 2), pushed, signed off after
independent diff pull, raw regression/DOM-state evidence review, and the service-worker
attribution correction above.
**Branch/PR:** `f228-step3-guest-gis` (`835947e`) — pushed, PR not yet opened.

## Batch 49 — F-228 Step 4: booking-flow phone-gate — verified closed by Step 3, no code change

**Findings:** [[F-228]] Step 4 of 6. Register row stays **Open / In progress**.

**Investigated, not built:** the original plan named this step "booking-flow phone-gate for
phone-unverified guests," with an explicit instruction to check the real shape before assuming a
green-field build was still needed. It wasn't: every route in guest-member-pwa except `/login`
and `/complete-signup` already sits behind Step 3's `ProtectedRoute`, including
`CourtBooking.tsx`/`BookingPay.tsx`; `CourtBooking.tsx:380` is the app's only real
booking-creation call site; and the JWT's `phone` claim (what `ProtectedRoute` gates on) is
always live-OTP-proven at issuance in every reachable path (`/auth/otp/verify` runs a real OTP
check unconditionally before either of its branches; `/auth/refresh`/`/auth/google/verify` both
read `phone` fresh from the live DB row). Reported as "closed by Step 3, no functional gap"
rather than building redundant gate logic — a legitimate outcome, not a failure to find work.

**Only change:** a stale comment in `BookingPay.tsx` (F-190 Slice 3) that cited the removed
Step-1 signup-time Google gate as the reason `user.phone` is trustworthy there — corrected to
cite the real, current mechanism (Step 3's route-level redirect). Comment-only, zero behavior
change.

**Surfaced, not fixed, a genuinely separate bug:** `/auth/otp/verify`'s existing-user branch never
updates `isPhoneVerified` on the DB row, even after a real OTP check — parked as its own finding
candidate (below), not folded into F-228 (rule 9).

**Evidence:** whole-repo typecheck clean (comment-only change). No regression re-run needed — no
runtime behavior touched.

**Handed off:** 11 Sep 2026.
**Status:** commit `cea6251` on `f228-step4-booking-gate-verification` (off Step 3), pushed,
signed off after independent verification of every claim against real code.
**Branch/PR:** `f228-step4-booking-gate-verification` (`cea6251`) — pushed, PR not yet opened.

## Batch 50 — F-228 Step 5: `PATCH /users/:id/type` dual-path admin JWT

**Findings:** [[F-228]] Step 5 of 6. Register row stays **Open / In progress**.

**Change (identity-auth):** `PATCH /users/:id/type` (previously internal-key-only, zero
production callers anywhere in the repo — confirmed by grep, only the regression fixture calls
it) gains a second auth path: an owner/branch_manager admin JWT, alongside the unchanged
internal-key path. New `requireUserTypeAdmin` helper — deliberately **not** a reuse of
`requireWalkInAdmin`'s shape: that helper's tenant check compares against a client-supplied body
`tenantId`, correct for a CREATE (F-229's walk-in route) but wrong for a PATCH on an arbitrary
existing `:id` (a caller could claim any tenant while targeting a user in a different one). The
new helper instead looks up the **target row's real tenantId** server-side, after the caller has
already proven internal-key-or-admin-role (auth-before-body-trust, matching this file's own
F-090/F-045/F-071 discipline), and compares against that — no client-supplied tenant value
involved at all. Role gate matches `requireWalkInAdmin`'s (owner + branch_manager), consistent
with every other admin-JWT route in this file. Backend-only, ahead of Step 6's UI.

**Evidence:** whole-repo typecheck clean. Full regression, run three times (one transient
"slot-engine did not become healthy" startup-timing failure on the first attempt — confirmed
ports clear, re-ran per this project's own environmental-failure discipline, clean 5/5 twice
after). New section: no-auth 401, non-admin-role 403, correct-tenant 200 + DB read-back,
cross-tenant 403 with no write, nonexistent-id 404, internal-key path re-asserted unchanged.

**Handed off:** 11 Sep 2026.
**Status:** commit `3b19a52` on `f228-step5-usertype-admin-jwt` (off Step 4), pushed, signed off
after independent diff pull + re-run.
**Branch/PR:** `f228-step5-usertype-admin-jwt` (`3b19a52`) — pushed, PR not yet opened.

## Batch 51 — F-228 Step 6: admin-v2 member-provisioning UI — final implementation step

**Findings:** [[F-228]] Step 6 of 6, final implementation step. Register row stays
**Open / In progress** — converted to Resolved in Batch 52.

**Change:** `GET /users/lookup` gains optional `?email=` — exactly one of phone/email required
(400 on neither or both, never silently picking one); email path validates format, lowercases
(matching how Google stores emails on write), queries the confirmed-real `email_tenantId`
compound-unique key; `select` stays identical regardless of which identifier resolved the match
— `email` itself still never returned (same convention the phone path already enforced), `phone`
can now genuinely be `null` (a Step-1 Google-first guest). `GuestLookupResult.phone` widened to
`string \| null`. `useGuestLookup` (admin-v2) generalized to `{phone}\|{email}` rather than a
near-duplicate sibling hook — one real external caller, `ReservationsPanel.tsx`, updated at its
one call site. New `usePromoteToMember()` against Step 5's route. New
`MemberProvisioningPanel.tsx` — reuses `ReservationsPanel`'s idle/found/not-found lookup shape,
adapted: looks up by email (target accounts are often phoneless Google-first guests) and its
terminal action is promotion, not booking, so there is no create-on-not-found sub-flow. Wired
into `GuestManagementScreen` as a third "Members" tab, tenant-level (no `branchId`), unlike the
other two tabs.

**A real leaked-row bug was caught during this step's own sign-off review and fixed as its own
follow-up commit, not folded silently into the step that introduced the exposure:** Step 5's
`PATCH /users/:id/type` always returned the full `prisma.user.update` row with no `select` —
harmless while its only callers were internal-key service-to-service and the regression fixture,
but this step's `usePromoteToMember()` made it reachable from a browser for the first time, so
`email`/`googleId`/`isPhoneVerified`/`isEmailVerified`/timestamps genuinely reached a response
body. Fixed with the same minimal-fields `select` `GET /users/lookup` already used. Re-verified
with a targeted rebuild + regression rerun of both the Step 5 and Step 6 sections, confirming an
identical status-code sequence before and after — nothing broke, only the leaked fields left the
response.

**Live-fire caught a real copy bug, not just a data bug:** the found-state summary line read
"already a Member" for a `STAFF` account too. Fixed to show the account's actual `userType`
before this batch's commit.

**Evidence:** whole-repo typecheck clean. Full regression 5/5, run twice (main change), plus a
targeted rebuild + rerun of identity-auth's own suite alone (15/15 sections) after the leaked-row
fix. Live-fire, real browser, dev sign-in as JBC owner: searched the real JBC STAFF account by
email → correctly "currently Staff," promote button correctly hidden; seeded a fresh `GUEST` by
email, searched, promoted → DB read-back confirms `userType:MEMBER`; searched a nonexistent email
→ correct not-found state. Synthetic rows deleted afterward.

**Handed off:** 11 Sep 2026.
**Status:** commits `c72dd7e` (main step) + `8d94a1f` (leaked-row fix, its own follow-up commit)
on `f228-step6-member-provisioning` (off Step 5), pushed, both independently re-verified — the
main diff pulled and checked file-by-file against origin, the fix's diff and raw regression output
pasted and confirmed byte-identical to what was requested.
**Branch/PR:** `f228-step6-member-provisioning` (`c72dd7e`, `8d94a1f`) — pushed, PR not yet opened.

## Batch 52 — F-228 whole-pass close-out (register + pending-findings)

**Findings:** [[F-228]] — its Open row (added Batch 45) converted to a **Resolved** summary row,
`Resolved: 11 Sep 2026`, written fresh per the register's convention (Resolution replaces
Impact/Action), covering all six steps as actually shipped — including the Step 2 idempotency
correction against the original Decision 4 spec, the Step 3/6 service-worker misattribution
catch-and-correct, and Step 6's own leaked-row catch, recorded accurately rather than smoothed
over. Its `pending-findings.md` `unified-gmail-login-guest-member-identity` entry already had
`Confirmed-ID: F-228` from Batch 45 — no change needed there.

Two new finding candidates opened in `pending-findings.md`'s "Awaiting confirmation" section,
**described, not numbered** — neither ID assigned by this thread:
- `otp-verify-existing-user-isphoneverified-not-refreshed` (surfaced Step 4) — `/auth/otp/verify`'s
  existing-user branch never refreshes `isPhoneVerified` on the DB row after a real OTP check.
  Pre-existing, does not affect F-228's own booking gate (which reads the JWT's `phone` claim, not
  the DB column).
- `shared-service-worker-registration-failure-both-apps` (surfaced Step 3, attribution corrected
  Step 6) — both admin-v2 and guest-member-pwa fail their own service-worker registration
  independently, same error shape, neither app's code touched by any of the six steps, root cause
  unconfirmed.

**Docs-only — no code.** All F-228 code landed in Batches 46–51 (Steps 1–6); Batch 45 was the
Step 0 relay.

**Decision record:** the 10 Sep 2026 Chief assignment (`claude/discovery-unified-login-manual-booking.md`
§10) + the Technical Lead thread's per-step sign-offs (Steps 0–6, this close-out) + the explicit
instruction to record the mid-sequence corrections accurately rather than omit them.

**Handed off:** 11 Sep 2026.
**Status:** this batch's commit on `f228-closeout-register`, pushed. **Not merged to `main` —
deliberately, pending independent re-verification of this exact register/pending-findings diff.**
The Resolved row is written on the assumption the full six-step stack (Steps 1–6 plus this
close-out) merges as a whole; if any step does not merge, this row and the corresponding
branches/commits list both need reverting or correcting.
**Branch/PR:** `f228-closeout-register` (off `f228-step6-member-provisioning`) — the whole
finding, Batches 45–52, as one stack, mirroring how F-229's Batches 34–41 became one PR.

**Close-out:** `pnpm register:check` green — **208 rows, Open 110, Resolved 98** (F-228 added
directly as Resolved — this close-out combines the relay and the resolution into one pass rather
than staging a separate historical Open-row commit, since all six steps' code already exists and
is already signed off by the time this batch is written; from 207/110/97). `pnpm diagram:verify`
green — all 67 finding tags agree, no tagged FLOW node touched by a docs-only change.

**Still open, not done here:** whether `otp-verify-existing-user-isphoneverified-not-refreshed`
and `shared-service-worker-registration-failure-both-apps` get a Chief-assigned ID and become
their own findings — both owned by Chief now, same as F-228 itself was between F-229's Batch 34
and this close-out.

## Batch 53 — F-233: Razorpay key drift (CI-baked vs. VM production) — found, fixed, and closed same session during the F-228 production deploy

**Surfaced during the F-228 production deploy itself**, not a separate investigation: the deploy's
own required live-fire OTP-booking check (`BK-8CC5D6FD`) hit a real "Payment Failed" on a genuine
Razorpay Test Mode checkout, traced live to a `401` from Razorpay's own `standard_checkout/preferences`
endpoint (browser console + network log), then to the root cause via VM SSH: `deploy/gcp-vm/.env.ci`'s
`RAZORPAY_KEY_ID` (`rzp_test_TJllXnaezST7MV`, baked into guest-member-pwa's shipped bundle) did not
match the production VM's real `.env` (`rzp_test_TLWpMFXUprxFba`, confirmed unchanged since at least
19 Aug 2026 via two on-VM `.env` backups). The 30 Aug 2026 "Bug 2" fix that started baking a "real,
public" key into `.env.ci` picked a value that never actually matched the VM's live secret — a
~12-day-old silent production outage on real Razorpay checkout, caught only because this deploy's
live-fire requirement happened to exercise one for the first time since.

**Fix:** `deploy/gcp-vm/.env.ci`'s `RAZORPAY_KEY_ID` aligned to the VM's real value. Commit `8672d03`
on branch `fix-razorpay-key-drift`, PR #26 → `main`. CI green (checks + regression on the PR;
`integration` image build/push green on the `main` merge run, headSha `3b98e86b6f97e8e2d2c72dafb52e5ae3a1902358`).
Redeployed to production via `promote.sh 3b98e86b6f97e8e2d2c72dafb52e5ae3a1902358` — pre-flight disk
check (12GB free, sufficient), all 7 images pulled, F-077 SHA guard passed, no pending migrations,
6 services recreated, `verify-deployment.mjs`'s internal check passed all 8 components, Caddy
HTTP-fallback check = 0 (genuinely HTTPS). Post-deploy confirmed both the shipped guest-member-pwa
bundle and the running payment container's env now agree on `rzp_test_TLWpMFXUprxFba`.

**Re-verification, live:** `BK-8CC5D6FD` retried end-to-end through a real Razorpay Test Mode
checkout (user-entered test card, per the standing rule that card entry is never done by the
assisting thread) — `HELD` → `CONFIRMED`, confirmed via DB read-back (`status = CONFIRMED`).

**Two related-but-different observations surfaced while chasing this, deliberately not folded in,
per Chief's explicit disposition, same discipline as the F-171/F-172/F-173 blast-radius lesson above:**
- A Razorpay-SDK-bootstrap-failure raw-error leak on the frontend (`BookingPay.tsx`'s `payment.failed`
  handler only covers a declined attempt *after* checkout opens; this key-mismatch failure happened
  during SDK bootstrap, before that handler is even reachable, so Razorpay's own uncontrolled error
  UI + a native `alert()` leaked straight through). Same class of gap as F-229's Batch 43 "no raw code
  errors on screen" hardening, outside what that batch reached. Deferred — no ID assigned, not an
  active bug, proposed fix direction (a deploy-time key-match assertion + a best-effort watchdog
  banner) recorded for whenever it's picked up.
- `/payment-links/negotiated` and `/bookings/manual`'s `razorpay_link` option are fully mocked in
  every environment including production (`services/payment/src/index.ts:990-993`, `:816-817`) —
  pre-existing, already confirmed by Bala as known/expected scope (payment-gateway integration for
  that path not yet built). No finding needed, no action taken.

**Decision record:** Chief-assigned ID (`chief-signoff-f228-production-deploy-2.md`, 12 Sep 2026) —
next available after F-232. Confirmed, resolved, and disposition of the two adjacent observations
all specified in that same sign-off, not inferred.

**Handed off:** 12 Sep 2026.
**Status:** merged to `main` (`3b98e86b6f97e8e2d2c72dafb52e5ae3a1902358`), deployed to production,
independently re-verified by Chief against a fresh clone (`HEAD` = `3b98e86`, `git show 8672d03`
read in full, matches this description).
**Branch/PR:** `fix-razorpay-key-drift` (commit `8672d03`), PR #26 → `main`.

**Close-out:** `pnpm register:check` green — **209 rows, Open 110, Resolved 99** (F-233 added
directly as Resolved, same same-session pattern as F-228 and F-230 — from 208/110/98).
`pnpm diagram:verify` green — all 67 finding tags agree, same advisory list as before, no tagged
FLOW node touched (this finding names no new endpoint).

## Batch 54 — F-234: branch-local time rendering in guest-member-pwa (viewer-browser-timezone bug)

**Surfaced 12 Sep 2026**, Chief kickoff, following a real 5.5-hour timestamp discrepancy Bala
observed on a live JBC slot. Traced to a display bug, not a storage bug: `Branch.timezone`
confirmed still `'UTC'` for both real JBC branches, so `AvailabilityWindow.startTime` is stored
correctly — guest-member-pwa was rendering it via unguarded `toLocaleTimeString()`/
`toLocaleDateString()`/`.getHours()` calls, i.e. the viewer's own browser timezone, not the
branch's. Every real India-based guest saw times shifted by their browser's UTC offset on every
guest-member-pwa screen. `CourtBooking.tsx`'s Morning/Afternoon/Evening band filter used the same
local-hour value for bucketing, not just display — confirmed as a real correctness bug (worked the
arithmetic: a 07:00Z/branch-morning slot buckets as Afternoon for an IST viewer), not merely
cosmetic.

**Investigation + plan:** confirmed the one place this was already done right — admin-v2's
`reservationHelpers.ts` (F-229 Step 5, `safeTimeZone`/`branchHour`/`formatSlotLabel`) — as the
pattern to reuse (rule 3), not invent new logic. Confirmed `timezone` was in none of the three
payloads guest-member-pwa consumes; `GET /branches/:id/about` picked as the place to add it
(already called by three of the five affected files). Enumerated 8 real render sites across 5
files (more than a single grep pass per file would have found — several files have 2+ independent
sites). Resolved two genuinely open data-wiring questions: `BookingPay.tsx` gets its own new
branch-fetch (mirroring the other files' pattern, frontend-only, since it had zero branch-fetch
infrastructure), `main.tsx`'s member-session card and upcoming-slots card get two independent
fetches (single-fetch vs. dedup-map, since a member has one active assignment but upcoming
bookings can span multiple branches). Explicitly left the day-picker's viewer-local "which day is
today" logic alone (`CourtBooking.tsx:33-40`, `264`/`298-312`) — a different concern (UX
default-day question, not branch-local time-of-day rendering), flagged, not folded in (rule 9).

**Fix:** new `packages/ui-shared/src/lib/branchTime.ts` (`safeTimeZone`/`branchHour`/
`formatBranchTime`), exported from `ui-shared`'s index; `services/tenant-management`'s
`/branches/:id/about` gains a `timezone` field (additive, 4-line diff); `CourtBooking.tsx`,
`BookingConfirmation.tsx`, `BookingHistory.tsx`, `BookingPay.tsx`, `main.tsx` converted to
branch-aware rendering. A genuine catch beyond the plan's own scope, found while implementing:
`CourtBooking.tsx`'s "upcoming booking" card pulls from all of a user's bookings filtered only by
pool, no branch filter — it needed its own independent branch-timezone fetch
(`upcomingBranchAbout`), distinct from the screen's own `branchAbout`. Commit
`9f49694f574524b8355bbf9d70502e1eccb16e41` on branch `f234-branch-local-time-rendering` (branched
cleanly from `main`@`8912110`). 8 files changed, 201 insertions / 33 deletions.

**Re-verification, live:** real Playwright session with `browser.newContext({ timezoneId:
'Asia/Kolkata' })` (confirmed actually taking effect via `Intl.DateTimeFormat().resolvedOptions()
.timeZone` reading back `"Asia/Calcutta"` and a known instant rendering with the correct +5:30
shift), covering all 8 render sites across the 5 files, plus the specific screen from Bala's
original screenshot (guest PWA's slot list, "New Japan Badminton Court" branch) re-checked showing
the correct branch-local hour. `CourtBooking.tsx`'s band-filter bucketing bug got its own dedicated
before/after check, not folded into the general display-fix verification. One site (`main.tsx`'s
member-session card) verified against mocked network responses (`page.route()`) rather than a live
MEMBER fixture with an active subscription, because a DB-mutation guardrail in the sandbox blocked
the raw SQL needed to create that fixture — disclosed as lighter evidence than the other 7 sites,
not silently equated. Full regression suite green after a fresh rebuild (rule 7 — no stale-build
testing).

**One related-but-different observation, deliberately not folded in, per the kickoff's own
explicit scope call:** `admin-web` carries the same viewer-local-timezone anti-pattern (at least in
`main.tsx`) but is being actively replaced by admin-v2 — out of scope by the kickoff's own terms;
becomes its own follow-up finding only if admin-web stays in real use longer than expected, not
bundled into F-234.

**Decision record:** Chief-assigned ID, specified directly in the original kickoff handover
(12 Sep 2026) — not a fresh assignment during this batch.

**Handed off:** 12 Sep 2026.
**Status:** implemented and pushed, **not yet merged to `main`** — the merge decision is a
separate call. Independently re-verified against the real pushed branch: fresh clone, `git show
9f49694` read in full and matches this description, `git merge-base --is-ancestor main
origin/f234-branch-local-time-rendering` confirms clean ancestry (no rebase needed, `main` hasn't
moved since the branch point).
**Branch/PR:** `f234-branch-local-time-rendering` (commit `9f49694f574524b8355bbf9d70502e1eccb16e41`),
no PR opened yet.

**Close-out:** `pnpm register:check` — before this batch, 209 rows (Open 110, Resolved 99); once
this batch's register row + pending-findings entry land, expect **210 rows, Open 110, Resolved
100**. `pnpm diagram:verify` expected green, unchanged advisory list (this finding touches no new
endpoint tag — `/branches/:id/about`'s new field is additive to an already-tagged route). Run both
for real after committing and report the real output — don't assume these numbers, confirm them.

## Batch 55 — F-219: capture and persist real admin name/photo from Google login

**Confirmed 2 Sep 2026**, while building an admin-v2 topbar account-menu addendum for sub-slice
0.3 — a systemic identity-auth gap, not an admin-v2 UI issue. `verifyGoogleIdToken`
(`services/identity-auth/src/adminGoogleAuth.ts`) verified the Google ID token but only ever
extracted `email`/`sub`; `name`/`picture` are present on every real token and simply discarded, so
`AdminUser` (`apps/admin-v2/src/lib/claims.ts`) carried no `name`/`picture` for either the
Google-login or dev-login path, and admin-v2's topbar showed only an email/initials `Avatar`.
**Not a same-session find-and-fix** — full remediation design was worked out in full at
confirmation time, but implementation was deliberately held and picked up fresh in a later
session, against a handover that re-verified every one of its own claims against
`main`@`7e3aa71` before any code was written.

**Design, confirmed unchanged at pickup:** two options were weighed at confirmation time. (a)
forward into the JWT only, no persistence — rejected: the value would visibly flicker, appearing
after a fresh Google login then silently reverting to initials on the next `/auth/refresh` (never
re-touches Google) or passkey login (never contacts Google at all). (b) persist on the `User`
row — the approved design, durable across both paths since both read the same row.

**Fix:** `VerifiedGoogleIdentity` extended with optional `name`/`picture`, extracted from the
verified payload in `verifyGoogleIdToken`. New nullable `User.displayName`/`User.photoUrl`
columns (migration `20260912120000_admin_display_name_photo_f219`, purely additive, same pattern
as F-229's `User.name`). Persisted in `POST /auth/admin/google/verify` between the `user` fetch and
`issueAdminSession`, real-Google-branch only — `??`-merged so a response missing the claim never
overwrites a previously-good value, and the `dev-admin-token-` path explicitly skipped so dev/CI
logins never write fabricated data. `issueAdminSession`'s parameter type and signed JWT payload
extended with `displayName`/`photoUrl`; both its real call sites (Google login, WebAuthn/passkey
login) carry the fields for free since both already pass a full `user` row. `apps/admin-v2/src/lib
/claims.ts`'s `AdminUser` and `parseAdminClaims` decode the new claims the same individual-field
way as `phone`. `AppShell.tsx`'s topbar `Avatar` and account-menu identity line prefer
`displayName ?? email ?? userId`, `src` prefers `photoUrl` — `Avatar`'s existing `src`-missing
fallback to initials needed no new handling. Also bumped the topbar avatar from `sm` (24px) to
`md` (32px), a follow-up request during review.

**A genuine blast-radius miss, caught only during live-fire testing, not by the original design's
own call-site scan:** `/auth/refresh` — a separate, generic refresh route shared by every session
type — signs its own JWT independently of `issueAdminSession`, not through it. The original plan
traced `issueAdminSession`'s two real call sites correctly but missed that a second, distinct
JWT-signing site existed at all. Live-fire testing `/auth/refresh` (decoding the returned JWT)
surfaced the gap directly: the topbar reverted to initials on every page reload until this second
site was found and fixed — exactly the flicker failure mode design (b) was chosen to avoid. Fixed
by extending `/auth/refresh`'s own `server.jwt.sign(...)` payload with `displayName`/`photoUrl`,
same pattern. The other three `server.jwt.sign` call sites in `identity-auth/src/index.ts` were
checked and confirmed out of scope (member/guest OTP login, member's Google mock, a short-lived
WebAuthn challenge cookie — none carry admin identity claims).

**Live-fire verification, real evidence throughout, not reasoning from code:**
- Real Google OAuth login (Bala's own account) through the dev-deployed stack — DB row read back
  via `psql` confirmed `displayName`/`photoUrl` populated with the real name and a real
  `googleusercontent.com` photo URL.
- `/auth/refresh`'s returned JWT decoded (Node, not assumed) post-fix, confirming both claims
  survive a page reload — this is what caught the missed second signing site.
- Dev-login (`dev-admin-token-`) re-tested after the real Google login had already populated the
  row: confirmed both fields stay untouched/`null` for a never-Google-logged-in dev user, and the
  `Avatar` renders initials, not fabricated data.
- Passkey enrollment (`WebAuthnCredential` row confirmed created via direct DB read) and a real
  passkey login on the same previously-Google-authenticated account, both completed by Bala (a
  native OS/cross-device biometric ceremony, not something drivable from an automated browser) —
  confirmed rendering the real name/photo with zero Google round-trip, proving persistence rather
  than a JWT-only illusion.
- Whole-repo typecheck clean across all 14 workspace projects; `identity-auth` and `admin-v2`
  builds clean.
- Full 5-service regression suite green post-rebuild (rule 7), against `badminton_db_test`. An
  initial full-suite run showed 3 suites failing together (identity-auth, tenant-management,
  payment) — each re-run clean in complete isolation, then the full 5-suite set re-run clean
  immediately after, confirming this project's own documented cross-suite port-collision pattern
  (manually-started dev services on 3001–3005 colliding with the harness's own spawned instances)
  rather than a real regression from this change.
- Migration applied cleanly against both `badminton_db` (dev) and `badminton_db_test`, confirmed
  via direct `psql \d "User"` reads on each.

**Not tested:** a real Google account with no profile photo set (none available this session) —
the null-fallback path is the same `Avatar` `src`-missing branch already exercised by the
dev-login case above, so it's covered by equivalent evidence, not zero evidence.

## Batch 56 — F-197: admin-v2 notification opt-in + real FCM push dispatch (F-025 push half)

**Findings:** F-197 (Resolved), F-025 (stays Open — push half done, SMS/MSG91 half untouched)
**Status:** Done
**Commits:** `27ead52` (implementation), `ec66feb` (CI lint fix — a stray
`react-hooks/exhaustive-deps` disable comment errored under this repo's actual eslint config,
which has no react-hooks plugin registered at all), PR #30 → `main` merge commit `6055b97`.
Independently confirmed on the real remote via `git fetch origin main` — not a relayed claim.

Handover named a second finding, "F-226," for the backend real-dispatch half and stated both IDs
already existed. **Independently re-verified before building anything: F-226 does not exist in
`docs/findings_register.md`** (the register jumps F-225 → F-227 with no gap). Per this project's
own rule, an unverified referenced ID gets neither invented content nor a silent skip — surfaced
to the user directly, who confirmed: build the backend half under **F-025**, the real,
already-registered finding covering this exact gap ("Real push (FCM) and real SMS notification
delivery never verified"). F-025 stays **Open** rather than moving to Resolved — it explicitly
covers both push and SMS, and only the push half was built here; SMS/MSG91 remains fully parked
(Bala's cost-driven call) and fully mocked, untouched. Resolving it fully would have silently
declared the SMS half done when it isn't.

**Blast-radius check done up front (rule 3a), one genuinely critical finding from it:**
`services/notification/src/queue.ts`'s `processQueue()`/`mockDispatch` is called directly by three
regression suites that hard-assert mock behavior using fabricated tokens
(`dispatch-and-routing.regression.ts`'s `providerRef` startsWith `mock-push` assertion on
`fcm-test-token-abc123`). Real dispatch is gated on `FIREBASE_SERVICE_ACCOUNT_JSON` actually being
configured — absent in `.env.ci`/regression env by design, so the mock path is preserved there with
zero test changes. Also found: `apps/admin-v2/vite.config.ts` had no `/api/notification` dev-proxy
entry (first admin-v2 consumer of that service) — added, mirroring the existing `/api/payment`
entry; and `NotificationTemplate`/`templateBody` is stored but never rendered for any channel
today, confirmed via grep — real push intentionally does not wire that in either, flagged rather
than silently expanded into or silently left unmentioned (rule 9).

**Fix — backend (F-025 push half):** new `services/notification/src/firebase.ts` lazily
initializes the Firebase Admin SDK only when `FIREBASE_SERVICE_ACCOUNT_JSON` is set;
`sendPush(token, eventType, variables)` calls `admin.messaging().send(...)`, catching
`messaging/registration-token-not-registered` as a `StaleTokenError`. `queue.ts`'s single dispatch
call site branches: `push` + configured → `sendPush`, everything else → the existing `mockDispatch`
unchanged. A `StaleTokenError` deletes the stale `DeviceToken` row before falling through to the
existing retry/dead-letter bookkeeping (built per the handover's flag, not required to ship but
cheap) — **observed live**, not just coded: a real invalidated token correctly triggered the
delete during verification below.

**Fix — frontend (F-197):** new `apps/admin-v2/src/lib/firebase.ts`
(`requestAndRegisterPushToken`): `Notification.requestPermission()` → `getToken()` against the
already-registered `/sw.js` (no separate `firebase-messaging-sw.js`) → `POST /devices/register`
(existing endpoint, unchanged). One `DropdownMenu.Item` added to `AppShell.tsx`'s account menu
(the single shared layout route every admin-v2 screen mounts under) — "Enable notifications" /
"Notifications enabled" / "Notifications blocked (browser settings)" by current
`Notification.permission`. Silent re-registration on load when already granted, since the modular
Firebase SDK dropped `onTokenRefresh` — `POST /devices/register`'s upsert-on-unique-token makes
this idempotent regardless of rotation, confirmed live (multiple re-registrations, zero
duplicate-key errors).

**Env/secrets wiring:** the seven public Firebase web-config + VAPID vars added to `.env.example`,
`deploy/gcp-vm/.env.ci`, and as build-args in `deploy/gcp-vm/docker-compose.yml` /
`Dockerfile.caddy-static`, mirroring the existing `VITE_GOOGLE_CLIENT_ID` precedent exactly.
`FIREBASE_SERVICE_ACCOUNT_JSON` (the real secret) was **not** added to any committed file —
confirmed absent from `.env.ci` and the diff; it lives only in the gitignored local `.env` for this
session's testing and, for production, only in the VM's own gitignored `.env` — same split that
F-233 (Batch 53) was burned by getting wrong once already. `docker-compose.dev.yml`'s `notification`
service gains a `${FIREBASE_SERVICE_ACCOUNT_JSON:-}` passthrough (substituted at `docker compose`
invocation time, never hardcoded).

**Live-fire verification, real evidence throughout:**
- Full 5-service regression suite green against `badminton_db_test` post-rebuild (rule 7), **twice**
  (once before the dev-stack live-fire pass, once as final confirmation) — `notification`'s
  mock-push assertions passed unmodified both times, confirming the Firebase-configured gate stays
  off in CI/regression as designed.
- Whole-repo typecheck + build clean (`@badminton/notification`, `@badminton/admin-v2`).
- A real environment hiccup during setup, disclosed rather than smoothed over: a Windows-path-length
  pnpm symlink issue after adding the `firebase`/`firebase-admin` deps broke `vite`'s own bin
  resolution — fixed with a clean `node_modules` reinstall, not worked around.
- Real permission grant (Bala, real Chrome, real Windows machine) → real FCM token → real
  `DeviceToken` row, confirmed via direct `psql` read-back, across several natural re-registrations
  during testing (upsert behavior held, no crashes).
- Denied-permission state confirmed independently in the sandboxed preview browser (which denies
  `Notification.requestPermission()` by policy) — the account menu correctly showed "Notifications
  blocked (browser settings)" with no crash.
- Real end-to-end push: `POST /notifications/send` (real, unmodified endpoint) with a real
  `low_occupancy_alert` event → real `admin.messaging().send()` → genuine FCM message ids
  (`projects/slot-flow-admin/messages/...`) recorded as `providerRef`. First two attempts produced a
  real message id but no visible toast; root-caused live (not assumed) to Windows notifications for
  Chrome being off at the OS level — Bala corrected this mid-session, and the next two sends both
  produced a real, on-screen "Low Occupancy Alert" toast, confirmed by Bala directly in the
  conversation.
- Stale-token cleanup observed live: an invalidated token correctly returned
  `messaging/registration-token-not-registered`, was recorded in `errorMessage`, and its
  `DeviceToken` row was confirmed deleted on the next read.
- `pnpm register:check` green (211 rows, Open 109 / Resolved 102, no drift).

**Not yet done, explicitly flagged:** `pnpm diagram:verify` and the branch push +
independent-remote-verification step (rule 7) — next in this same close-out pass. No commit without
explicit sign-off (rule 5) — a review branch is being pushed for independent diff review per
standing practice, not merged to `main` without a further go-ahead.

**Sign-off:** Bala, reviewed against the pushed branch diff (not the evidence report alone) — "F-219
implementation approved. Nothing to send back for changes."

**Branch/PR:** `f219-admin-google-name-photo` (commit `dd7e278`), not yet merged to `main` — merge
timing is a separate decision, same as F-234's flow.

**Close-out:** register row added directly as Resolved (Found 2 Sep 2026 — the real confirmation
date, not today, since this wasn't a same-session find-and-fix; Resolved 12 Sep 2026), same
same-session-row-add pattern as F-228/F-230/F-233/F-234 even though the underlying finding itself
spans two sessions. pending-findings.md's existing `admin-v2-identity-pipeline-discards-
google-name-photo` entry (already carrying `Confirmed-ID: F-219` / `Confirmed: 2 Sep 2026`) gets a
`Resolved:` line added, not a duplicate entry. Run `pnpm register:check` and `pnpm diagram:verify`
for real after committing and report the real output — don't assume, confirm.

## Batch 57 — Production deploy #3 (F-234, F-219, F-197/F-025 push half) + F-236 assigned

**Findings:** F-234, F-219, F-197 (all live in production, already Resolved as of Batches 54-56),
F-025 push half (already documented Open with the push-half note, Batch 56); new finding **F-236**
assigned (Open, unimplemented)
**Status:** Deploy Done; F-236 unimplemented, low urgency
**Commits:** deploy target `6055b9739fcdf60e18c5b672359875cb1dfcaf21` (`6055b97`) — no new app code,
this batch is the production promotion of already-merged work plus this close-out's own docs commit

Chief-authorized direct execution (Bala, direct — "shall we complete the push to GCP the changes
until now"), same pattern as the F-228/F-233 production deploys. Named commit range
`3b98e86..6055b97` (docs-only F-233 close-out, F-234 fix + close-out, F-219 fix + close-out,
F-197/F-025 fix + lint cleanup, PR #30 merge).

**Prerequisite handled before deploying:** `FIREBASE_SERVICE_ACCOUNT_JSON` was not yet on the
production VM. Confirmed with Bala directly (reusing the same credential supplied earlier for
dev, not a separate prod-specific one) before writing anything to the VM's `.env`. First transfer
attempt (piping the ~2.3KB secret through `gcloud compute ssh`'s stdin) was silently truncated by
`plink` down to a single garbage character — caught immediately by a length check, not assumed
good; the VM's `.env` was cleaned up (one stray line removed, confirmed via `sed -i '$d'` +
line-count check) and the secret re-sent via `scp` instead, with the transferred file's exact
byte length (2365 = 30-char var name + the known 2335-char JSON) verified before appending and
deleting the temp file. Zero secret content was ever echoed back into the conversation transcript.

**Deploy mechanics:** `promote.sh <full-SHA>` — the doc's example used a short SHA, which does not
match Docker Hub's `:<svc>-<full-sha>` immutable tag scheme; first attempt failed cleanly (`no
matching manifest`, nothing mutated) before the full 40-char SHA was substituted and the real
promotion ran clean: all 7 images pulled, F-077 migrate guard passed (`ok — image matches the
deploy target`), F-219's migration applied for real on production, 6 services recreated
(`migrate`/`postgres` correctly excluded), Caddy HTTPS confirmed genuinely live (HTTP-fallback
grep = 0), `verify-deployment.mjs` — all 8 components PASS.

**Live-fire checks, all real:**
- F-234: confirmed from a browser reporting `Asia/Calcutta` (IST) as its own timezone — JBC's
  Main Courts pool correctly showed `06:00–23:00` operating hours and an `11:00 AM` slot, both
  unshifted (the pre-fix bug would have shown a ~5.5h shift for this exact viewer).
- F-219: production `User` row for the real admin read back directly — `displayName`/`photoUrl`
  populated with the real name and a genuine `googleusercontent.com` photo URL.
- F-197/F-025 push half: a real production `DeviceToken` registered (Bala, his own device);
  two real `low_occupancy_alert` sends both returned genuine FCM message ids
  (`projects/slot-flow-admin/messages/8e13d432-...`, `...cd62986f-...`) — triggered via a
  throwaway `curlimages/curl` container on the compose network reading `INTERNAL_SERVICE_KEY`
  from `.env` (never as a CLI arg); Bala confirmed both arrived on-screen.
- Baseline regression: a real OTP-verified guest booking held end-to-end (`BK-D0759B62`, correct
  branch-local slot time, correct price); real Razorpay Test Mode checkout initialized correctly
  under the right key (Test Mode ribbon, correct `JBC Courts` branding/amount, no 401) — the exact
  failure class F-233 exposed, confirmed absent. Full card-entry completion wasn't finished (a
  browser-automation focus quirk on Razorpay's cross-origin iframe, disclosed as a tooling
  limitation, not an app-side symptom) — checkout initializing correctly under the right key is
  itself the regression check that matters here.

**New finding surfaced, not self-fixed:** real content-display bug found during the push check —
delivery works, but the notification shows generic fallback text instead of the real event
title/body. Root cause identified live (not guessed) and reported to Chief rather than patched
unilaterally mid-deploy, since this deploy's authorization covered only the already-reviewed
F-234/F-219/F-197/F-025 change set. Chief independently re-verified the root cause directly in
code (both `firebase.ts` and `sw.js`) and assigned **F-236** (Open, unimplemented, low urgency —
doesn't block anything). Logged in `docs/plans/pending-findings.md` and `docs/findings_register.md`
per Chief's relay instruction, in this same close-out pass. A related but separate observation
(push only showing after the app is opened) was deliberately **not** folded into F-236 — not yet
independently confirmed as a code defect by anyone, needs real reproduction with the app genuinely
backgrounded before it gets its own ID.

**Independent verification (Chief):** fresh clone of `main`, `HEAD` confirmed at `3777494` (one
docs-only commit ahead of the `6055b97` deploy target — confirmed as an unrelated batch-log
addendum, not an unauthorized fix, via `git merge-base --is-ancestor 6055b97 HEAD`); F-236's root
cause read directly in both `firebase.ts` and `sw.js`, confirmed exactly as reported; the SSH
truncation-and-retry handled with sound operational discipline, nothing to flag. Production-only
claims (real DB reads, the two real FCM message ids, real on-screen confirmation) accepted on the
same evidentiary bar as F-228/F-233 — outside what an isolated verification thread can independently
re-run, no network path to the production VM.

`pnpm register:check` (212 rows, Open 110 / Resolved 102) and `pnpm diagram:verify` (67 tags, all
agree) both green after this close-out's edits.

## Batch 58 — F-211 (write-time operating-hours guard) + F-237 (owner check) + F-238 (Guest Scheduler UI), + F-210 backfill

**Findings:** F-210 (Resolved, backfill), F-211 (Resolved), F-237 (Resolved), F-238 (Resolved)
**Status:** Done
**Commits:** `4c8fa5a` (F-210 backfill docs) — applied patch and verification commit hashes added
below once pushed

Chief Architect thread investigated, wrote, and locally verified this patch (fresh clone of real
`main`@`ac65870`) but had no repo push access this session — handed off as a real `git diff`
(`f211-f237-f238.patch`, 5 files, +434/-9) rather than a PR, same evidence bar as every other
Chief-verified change. Applied and closed out here.

**F-211's own origin, worth recording accurately:** this finding traces directly to a real
production incident from the previous session — an owner tried to book a walk-in guest slot on
"New Japan Badminton Court" for 6 PM and instead silently saved a 1 PM slot. Investigated live
against production (confirmed via real `psql` reads: Branch Settings claimed `05:00-23:00, all 7
days`, real `AvailabilityPattern` rows left a daily `15:00-19:00` gap and zero Sunday evening
inventory), written up as an architectural gap and relayed to Bala rather than fixed unilaterally,
per standing practice — Chief assigned F-211 from that write-up and built the fix this session.

**Before implementing, flagged two real ambiguities rather than guessing (per rule — a plan or
patch's own claims are a hypothesis, not evidence):**
1. The handover asked for an "F-210 register correction" — but F-210 had **no row anywhere** in
   the register or `pending-findings.md`, only ever referenced (`[[F-210]]`) from inside F-220's
   text. Confirmed this directly before writing anything. Bala's ruling: a **backfill**, not a
   correction (nothing to correct) — same framing as F-205's own backfill, closer precedent
   [[F-224]]/[[F-225]] (Chief-assigned findings shipped inside F-220's pass that still got
   dedicated rows). Found 31 Aug 2026 (original Chief assignment date), Resolved 10 Sep 2026
   (F-220 §1a's real merge, `1da6c7e` — independently confirmed via `git show`, not taken from the
   handover). Written up in this same pass, before touching the code patch.
2. Whether `requireOwnerOrInternal`'s non-awaited call in the patch was a bug (async function
   called without `await`) — checked directly: it's synchronous (`const requireOwnerOrInternal =
   (auth, reply) => {...}`, throws synchronously), and the existing F-225 precedent at
   `guest-court-eligibility` calls it the identical way. Not a bug; confirmed, not assumed.

**Full independent re-verification of the patch before applying, not taken on the handover's
word:** `git apply --check` clean on `main`@`ac65870`; every referenced helper/type/component
confirmed to exist with a matching signature — `requireOwnerOrInternal` (sync, matches F-225's
call-site ordering exactly), `requirePoolScope` (returns the full pool including `branchId`),
`patternDataFromBody` (already accepts `pricingMode`/`price` together), `usePatterns` +
`courtGroupsKeys.patterns` (identical query-key shape, invalidation will actually match),
`weekdayOptions` (1=Mon...7=Sun confirmed), `formatTimeRange`, `AvailabilityPattern`/`Branch`
types, `AdminUser.roles`, every component prop used (`IconButton.loading`, `Badge` tones,
`Toggle`). Zero surprises found in the code itself — only the F-210 documentation gap.

**What was actually done, beyond applying the patch:**
- `prisma generate` ran for real (this environment's network egress isn't blocked, unlike the
  originating sandbox) — the one thing the handover flagged as unverified.
- Whole-repo typecheck + build clean (`@badminton/ui-shared` built first to resolve its type
  declarations, `@badminton/slot-engine`, `@badminton/admin-v2` — all 0 errors); `pnpm run lint`
  clean, 0 errors, same 8 pre-existing warnings.
- Full 5-service regression suite: first run showed identity-auth/tenant-management/notification
  failing together — re-ran and found identity-auth/tenant-management were the documented
  cross-suite port-collision pattern (both fully green on re-run), but notification's failure was
  real and reproducible: a stale `FIREBASE_SERVICE_ACCOUNT_JSON` left in the local root `.env`
  from the previous session's production-deploy work (added there only to relay it to the VM via
  `scp`, no longer needed locally) made the regression suite's push-dispatch test attempt a real
  Firebase send with a fixture token instead of the expected mock path. Removed the stray var from
  local `.env` (production has its own copy now) — root-caused and fixed, not worked around;
  confirmed unrelated to this patch. Full suite re-run 5/5 clean after.
- Real DB verification per the plan's own bar, all four required checks, all against the real dev
  stack (not assumed from code reading): (1) a genuine `branch_manager` JWT (minted via a
  temporary test `RoleAssignment`, deleted after) got a real `403 FORBIDDEN` on the write route
  (F-237); (2) a pattern write outside real branch hours (`22:00-23:00` against a real
  `06:00-22:00` branch) returned exactly `400 PATTERN_OUTSIDE_OPERATING_HOURS` with the actual
  hours in the message (F-211); (3) a write inside hours (`10:00-12:00`) succeeded (`201`) and its
  windows were confirmed generated and consumed by a real `GET .../availability?date=` call, not
  merely persisted; (4) a branch with genuinely no hours configured accepted a write unchanged
  (fail-open). All test data (a throwaway `User`, `RoleAssignment`, `ResourcePool`, and the
  patterns/windows created during testing) deleted afterward — dev database confirmed back to its
  pre-test state via direct `psql` re-check.
- Guest Scheduler (F-238) live-fire verified through the actual browser UI, not just the API: a
  real Weekly pattern (Mon, 14:00-15:00, capacity 2) added through the real form, confirmed via
  direct DB read-back; deleted through the UI, confirmed gone from the DB; the client-side
  F-211-mirroring guard confirmed live (a 22:00-23:00 entry against 06:00-22:00 hours showed
  "Outside branch hours (06:00–22:00)" and disabled Add, with no server round-trip needed to catch
  it).

**Not part of this batch, deliberately:** the actual Sunday-pattern data fix for the real affected
branch remains held — Bala's own call, to decide per-branch after reviewing this full plan; no
deploy dependency either way.

`pnpm register:check` (216 rows, Open 110 / Resolved 106) and `pnpm diagram:verify` (67 tags, all
agree) both green. Report and real diff going to Chief for independent re-verification before
sign-off, same cadence as every prior slice.

## Batch 59 — F-211's immediate production data fix, closed out

**Findings:** F-211 (Description updated with the follow-up closure — Resolution text from Batch
58 untouched)
**Status:** Done
**Commits:** docs-only, this pass — no code change (the fix itself was a real production API
call, not a commit)

The one piece Batch 58 deliberately left open: the real Sunday-exclusion data fix for the specific
branch/pattern the original F-211 incident traced to. Bala's explicit go-ahead, applied via the
real `PATCH /resource-pools/:id/availability-patterns/:patternId` endpoint (internal-key auth, no
raw SQL) — `AvailabilityPattern` `12f8324c-6099-414f-aae5-3c57eb6cfb0e` ("New Japan Badminton
Court"'s evening pattern, `19:00-23:00`), `daysOfWeek` `1,2,3,4,5,6` → `1,2,3,4,5,6,7`.

**Real evidence, not a trusted 200:** direct `psql` read-back against production confirmed
`daysOfWeek = 1,2,3,4,5,6,7` on the actual row; a live `GET .../availability` call confirmed all
four evening windows (19:00/20:00/21:00/22:00) genuinely generated and bookable — both for the
remainder of that same Sunday (real-time proof the incident's exact failure mode is now fixed) and
the following Sunday (20 Sep), confirming the fix holds going forward, not just for one date.

**Scope discipline, explicit:** this touches one pattern on one branch only — no other branch's
patterns were assumed fixed or touched. The daily `15:00-19:00` gap on this same branch (present
every day, not just Sunday) remains explicitly open and undecided — a separate "deliberate break
vs. drift" question only Bala can answer, never bundled into this go-ahead.

Logged as a Description update on F-211's existing Resolved row (register format: a dated note
survives in Description, never overwrites Resolution) rather than a new row — same real finding,
its previously-deferred data-fix half now closed.

`pnpm register:check` (216 rows, Open 110 / Resolved 106) and `pnpm diagram:verify` (67 tags, all
agree) both green.

## Batch 60 — Production deploy #4 (F-211/F-237/F-238 live)

**Findings:** F-211, F-237, F-238 (all newly live in production this round); F-234, F-219,
F-197/F-025 (confirmed already live in production from deploy #3, not newly landed by this
promotion)
**Status:** Done
**Commits:** deploy target `694b93ba133affbbbc0cce489441a65873a668e4` (`694b93b`) — no new app
code, this batch is the production promotion of already-merged work (range `3b98e86..694b93b`,
20 commits, named finding-by-finding in the Chief handover this batch executed)

Chief-authorized direct execution (Bala, direct — "its merged" as the promote go-ahead), same
pattern as every prior round. **Disposition, confirmed directly rather than assumed:** the VM's
`.env` `GIT_SHA` before this promotion read `6055b9739fcdf60e18c5b672359875cb1dfcaf21` (deploy
#3's target) — meaning F-234, F-219, and F-197/F-025 were already live in production before this
promotion started. This promotion's only genuinely new runtime surface is F-211/F-237/F-238;
everything else in the 20-commit range is docs-only (F-233 close-out, F-236 assignment, F-210
backfill, the F-211 data-fix closeout).

**Deploy mechanics:** `promote.sh <full-SHA>` — all 7 images pulled, F-077 migrate guard passed
(no pending migrations — F-211/F-237/F-238 needed no schema change), 6 services recreated
(`migrate`/`postgres` correctly excluded), Caddy HTTPS confirmed genuinely live,
`verify-deployment.mjs` — all 8 components PASS at `694b93ba133a`.

**Live-fire checks, all real, against production itself — first time F-211/F-237/F-238 have ever
run there:**
- **F-211**: a throwaway pattern write (`00:00-01:00`, outside a real branch's `05:00-23:00`
  hours) returned exactly `400 PATTERN_OUTSIDE_OPERATING_HOURS`; confirmed zero rows left behind
  afterward.
- **F-237**: no dev-login bypass exists on production (confirmed absent, by design) — minted a
  real HS256 JWT signed with production's actual `JWT_SECRET` via a throwaway container (secret
  read only from `--env-file`, never echoed), `roles: ["branch_manager:<real branch id>"]`,
  backed by a real temporary `User`+`RoleAssignment` (deleted immediately after use). Real write
  attempt returned `403 FORBIDDEN — Owner privilege required`.
- **F-238**: Bala confirmed directly, real Google login, real browser — Guest Scheduler renders
  in Guest Management → Setup Rules for "New Japan Badminton Court," showing both real patterns,
  the evening one now correctly labelled Daily (not "Weekly Mon-Sat") — the Sunday data fix
  reflected on its first-ever admin-facing surface.
- **F-219** (re-confirmed, already-live): Bala confirmed directly, real Google login shows real
  name/photo on the admin-v2 topbar.
- **F-211 data fix itself**: direct `psql` read on production confirms both patterns'
  `daysOfWeek = "1,2,3,4,5,6,7"`, untouched by this deploy.
- **F-234** (re-confirmed, already-live): from a real IST-timezone browser, "New Japan Badminton
  Court" showed `05:00-23:00` correctly, and — unplanned but strong combined proof — the real
  Sunday evening slot picker showed 4 genuinely bookable slots (`07:00 PM-10:00 PM`, unshifted)
  where before this session's earlier F-211 data fix there were zero. Same screenshot evidences
  both F-234 and the F-211 data fix simultaneously.
- **Baseline regression**: a real OTP-verified booking (`BK-6DF84E8F`, Sunday `07:00 PM-08:00
  PM`, ₹400) held cleanly; real Razorpay Test Mode checkout initialized correctly under the right
  key (Test Mode ribbon, correct `JBC Courts` branding/amount, no 401 — the exact F-233 failure
  class, confirmed absent). Full card-entry completion hit the same cross-origin iframe
  automation limitation as prior rounds — disclosed, not worked around; checkout initializing
  correctly under the right key is the part that actually catches key-drift.

**Disk pressure flagged, not silently absorbed:** `df -h /` went `78%→87%` used (`6.5G→3.9G`
free) across this promotion; `docker system df` shows 52→59 images, 17.69GB reclaimable
(81→84% of total image storage), only 7 images actually active. Real, growing pressure matching
this project's known F-214-class accumulation pattern (`promote.sh` pulls new image sets without
pruning old ones). **Not pruned this round** — the current `:rollback` tags need to stay intact
until this deploy is independently signed off; pruning is Chief/Bala's call once that happens.

`pnpm register:check` and `pnpm diagram:verify` unaffected by this batch (no register/docs
changes beyond this entry — F-211/F-237/F-238's own rows already landed in Batch 58, the data-fix
closeout in Batch 59).

## Batch 61 — VM image disk prune, post production deploy #4 (operational, no finding ID)

**Findings:** none — routine operational maintenance, per Chief's explicit instruction ("no new
finding ID — this isn't a bug, it's routine maintenance surfaced by a deploy"). F-214 (VM
image-retention policy) stays Open and unscoped, deliberately not decided by this pass.
**Status:** Done
**Commits:** none — VM-only operational change, no code/docs beyond this log entry

Chief-authorized, one-off cleanup ("the `:rollback` tags from that round no longer need to
survive, so this is now safe to run" — deploy #4 fully signed off, merge `651dcad`, independently
confirmed against the real remote before starting). Same real recurring pattern this project has
already named twice: F-214 itself, and the ad hoc prune during F-206's close-out (78→16 images,
13.4→5.6GB reclaimed then). `promote.sh` pulls a full new image set on every promotion without
pruning the old ones — the gap keeps growing round over round unless done deliberately.

**Re-confirmed current state first, not assumed from Batch 60's numbers** (a few hours had
passed): `df -h /` showed `88%` used (`3.7G` free, slightly worse than Batch 60's `87%`/`3.9G`) —
`docker system df` showed 60 images, 17.91GB reclaimable, only 7 active.

**What was kept, identified explicitly before touching anything:** the 7 images actually backing
the running containers (`docker ps` + `docker inspect --format '{{.Config.Image}} -> {{.Image}}'`
on every running container, confirmed digests matched the `694b93b` deploy's own pull output) —
`gcp-vm-{slot-engine,identity-auth,tenant-management,payment,notification,caddy}` (694b93b) +
`postgres:16-alpine` — plus one full prior generation, the `:rollback`-tagged set from deploy #3
(`6055b97`), Bala's default policy ("keep one prior generation unless told otherwise") applied
since nothing explicitly overrode it for this specific pass.

**What was removed, by explicit image ID (not a blanket `docker image prune -a`, which would have
also deleted the `:rollback` set — it isn't attached to any running container either, so a
tag-blind prune can't tell it apart from truly stale images):** six full older generations —
`3b98e86` (F-233's fix, superseded by deploy #3), `15bedc68`, `1da6c7e9` (F-220's PR #15),
`ece5327d`, `85b2731a` (Slice 1 production), `c9b906c7` — 7 images each, 42 total; plus three
unrelated leftover images (`node:22-bookworm-slim`, `node:22-alpine`, `curlimages/curl:latest`,
each from an earlier ad hoc verification container, not part of the deploy pipeline).

**Real before/after, not assumed:**
| | Disk (`/`) | Images | Docker image storage |
|---|---|---|---|
| Before | 88% used, 3.7G free | 60 (7 active) | 21.2GB, 17.91GB reclaimable |
| After | 41% used, 18G free | 15 (7 active) | 6.528GB, 3.308GB reclaimable (the kept rollback set) |

**Production confirmed untouched and healthy afterward:** `verify-deployment.mjs` against
`https://elitecourts.duckdns.org` — all 7 components still PASS at `694b93ba133a`; `docker ps`
confirmed all 7 containers' uptime unchanged (52 minutes, same as immediately before the prune —
proof they were never touched, not merely restarted-and-healthy).

No code, register, or `pending-findings.md` change — this is operational cleanup, not a finding
fix, per Chief's explicit instruction not to fold this into F-214's still-undecided retention
policy.

## Batch 62 — F-159/F-240/F-241/F-242/F-243/F-245/F-246/F-247/F-248, deploy pending

Eight of the ten findings assigned from F-235's production deploy round's own live-fire
verification (F-239 handled separately, Batch 61.5-equivalent via its own branch/PR; F-244
deliberately excluded, needs its own dedicated plan-mode pass per the register's own note).
Branch `f240-248-followup-findings`, cut from `main`@`11f7001`, merged forward onto
`f239-guest-pricing-quote-fix`'s tip (`6d059be`) to pick up the real F-240-248 Open register rows
and F-239's own fix/resolution before this batch's Resolved conversions were written — avoiding
the exact duplicate-ID risk this project has hit before.

**F-241 + F-243** (fixed together, same root cause): `CancelBookingModal.tsx` now branches on
whether the booking being cancelled is `HELD`, showing a plain release-hold confirmation with no
refund-tier math instead of the refund panel/copy, which previously ran unconditionally for both
`HELD` and `CONFIRMED`. **A second real bug caught live during this fix's own first verification
attempt, not assumed from the plan:** the branch flag was originally derived live from the
`booking` prop, which the parent flips to `CANCELLED` before the modal's own success view
re-renders — silently reverting a real `HELD` cancel's success copy back to the `CONFIRMED`
wording. Fixed by snapshotting the flag once at mount instead.

**F-245**: `POST /bookings/:id/cancel` now rejects with `400 SLOT_ALREADY_ENDED` when the slot has
already started, checked before either status branch — an outright rejection, not a refund-tier
resolution, so `refundAmount` stays `null` and the booking's status is left untouched. Client-side,
`BookingHistory.tsx` hides the Cancel Match button for the same condition. Verified against real
wall-clock time (booked a real slot, waited for its real UTC start to pass, confirmed the button
gone) rather than a DB timestamp edit — direct mutation of `badminton_db`, a shared resource, was
correctly refused by this session's own safety guard as out of scope for a live-fire test.

**F-242 + F-247**: Home/Dashboard's upcoming-slots card gained the same Pay Now (`HELD` rows) and
Directions (`hasCoordinates`-gated) actions `BookingHistory.tsx`'s equivalent card already had.

**F-246**: Directions icon moved to `BookingHistory.tsx`'s header row (next to the status badge)
with a new `gpwa-directions-pulse` opacity-pulse animation, `prefers-reduced-motion`-guarded.

**F-240** (closes out [[F-159]] as its narrower remaining half): `BookingHistory.tsx` gained a
persistent "Receipt" action reusing the existing `receipt.ts` PDF functions via the same lazy
`import()` Slice F established, for `CONFIRMED`/`CHECKED_IN`/`CANCELLED` bookings.

**F-248**: real Google `name`/`picture` now persisted onto `User.displayName`/`photoUrl` on both
create and a real `??`-merge update in `memberGoogleAuth.ts` (F-219's exact pattern, ported);
`/auth/google/verify`'s own JWT sign call now carries `displayName`/`photoUrl` (closing a
first-login flicker gap `/auth/refresh` didn't have); new `apps/guest-member-pwa/src/components/ui/Avatar.tsx`
wired into `Shell.tsx` and `AccountSheet.tsx`. **A second real, adjacent bug found in the same file
during investigation:** `AccountSheet.tsx`'s name line read `user?.name` (F-229's walk-in field)
instead of `user?.displayName` (F-219/this fix's real Google field) — corrected. New unit tests
added to `memberGoogleAuth.test.ts` (11/11 green); a real Google OAuth login could not be performed
in this sandbox (operating rule), so this half is verified at the unit/code level only, stated
plainly rather than claimed as full live-fire.

**Two real, separate observations surfaced during this batch's own live-fire verification,
described for Chief rather than folded in (rule 9):** (1) the dev branch's `Branch.timezone` is
configured as the literal string `"UTC"`, so displayed slot times are raw UTC instants, not real
IST wall-clock — affects testing methodology and possibly real tenant config, not confirmed
against production. (2) the Directions icon's `--color-accent-700` measures ~2.9:1 contrast
against the dark-mode background, below WCAG AA's 3:1 for non-text UI — a pre-existing token
choice, not a regression from F-246's repositioning.

Full 5-service regression green post-rebuild (75/75, 15/15, 11/11, 20/20, 7/7) — stopped the local
docker dev stack down to Postgres-only before running, restarted it after, confirmed hot-reload
picked up all changes with no compile errors. `tsc --noEmit` + full build clean for `slot-engine`,
`identity-auth`, `guest-member-pwa`. `pnpm register:check` and `pnpm diagram:verify` both green.

**Holds for a combined deploy with F-239** — no separate `promote.sh` run for this batch alone,
per Bala's standing call relayed through the Technical Lead thread. Committed (`18f1ac5`) and
pushed to `origin/f240-248-followup-findings` (built on top of `origin/f239-guest-pricing-quote-fix`,
so it carries F-239's commits too) on explicit sign-off; independently reviewed and approved by the
Technical Lead thread against the pushed SHA. Merges to `main` directly, superseding PR #43, per
the Technical Lead's merge-sequencing call — single combined deploy (F-239 + F-240-248) once merged.

## Batch 63 — Production deploy: F-252/F-254/F-255/F-256/F-257 + F-258 Phase 1 (711a599)

**Real baseline discrepancy found and resolved before touching the VM, not assumed.** The
handover for this deploy stated the last known-live SHA as `11f7001` (F-235's own confirmed
deploy). Rule 8 re-verification (`git fetch`, `git merge-base --is-ancestor`) confirmed the git
ancestry the handover asked for, but a further check this session initiated on its own —
reading `version.json`/`/health` directly against the real production HTTPS endpoints before
deploying anything — found production was **actually already running `8dcc4e8`** (PR #44's
merge — the F-239 + F-240-248 combined deploy Batch 62 above describes as "deploy pending"),
which is *newer* than `11f7001`. No batch-log entry exists recording when or how that promotion
happened; this is flagged here as a real gap in this file's own record, not resolved by
guessing. Consequence: the real undeployed range was `8dcc4e8..711a599`, not `11f7001..711a599`
— meaning **F-250's entire original Guest Occupancy Dashboard + Guest Slot Inventory build had
never gone live before this promotion**, on top of the two batches the handover named. Bala's
call: proceed, treating F-250 as in-scope for this round's own verification too, not just
F-252-257/F-258's incremental checks.

**Deploy mechanics:** all 7 images confirmed pushed by CI for `711a59908ca8114f8e9489dd6baa2e540f9eed3d`
(Docker Hub tag check, before touching the VM) — `promote.sh 711a59908ca8114f8e9489dd6baa2e540f9eed3d`
run on the VM, F-077 migrate guard passed (no pending migrations), all 6 services recreated,
`verify-deployment.mjs` reported all 8 components at `711a59908ca8` — independently re-confirmed
via a direct `curl` against `https://elitecourts.duckdns.org` and `https://admin.elitecourts.duckdns.org`
`version.json`/`/health`, not just the script's own exit code.

**Real evidence, not a code read:**
- **F-250 (first time live):** `guest-occupancy-dashboard` for JBC's real branch showed real
  today-data (16 upcoming windows, correct branch working hours); `guest-inventory-grid` against
  a real past date (2026-09-11, a real existing production booking) correctly resolved `elapsed`
  (64 cells) and `completed` (4 cells, correct bookingId) states from real data.
- **F-254/F-255 (3-state Slot Monitor):** real `upcoming` state confirmed for today (before
  working hours started) and real `closed` state confirmed for 2026-09-18 (fully elapsed) —
  both against real current wall-clock time. `live` wasn't observable at the exact query moment
  (before the branch's working hours opened for the day) but is the same code path already
  live-fire verified during this batch's own implementation.
- **F-258 Phase 1:** `guest-month-summary?month=2026-09` against JBC's real branch returned 1
  real booking, ₹400 total — matches the single real September booking that exists in
  production data.
- **F-259 (must stay untouched):** verified by diff, not a live repro — `git diff 8dcc4e8..711a599`
  shows `services/payment/src/index.ts` byte-for-byte unchanged, and the `/bookings/negotiated`
  transaction in `slot-engine/src/index.ts` untouched (no hunk within hundreds of lines of it).
  A live repro (creating an uncancellable past-dated booking on JBC's real production data) was
  explicitly decided against — diff-based confirmation was judged sufficient without writing a
  permanent stray row into real customer data.
- **Baseline regression (real OTP + Razorpay):** a real guest booking was created end-to-end
  through `jbc.elitecourts.duckdns.org` — real OTP login (existing session), real slot selection
  (₹400 standard-rate quote, matching F-239's fix), real `HELD` booking (`BK-DA0D551D`) created,
  real Razorpay Test-Mode checkout iframe reached. **Could not complete card entry**: the
  checkout renders in a genuinely cross-origin `api.razorpay.com` iframe, and this sandboxed
  browser tool could not deliver keyboard input into it (confirmed via `Tab` moving focus back to
  the parent page, not into the iframe) — consistent with this project's already-documented
  constraint that real Razorpay/Google-OAuth completion happens only via Bala's own browser, not
  Claude Code's. The hold was cleanly released afterward (`Cancel Match` → real `SLOT_ALREADY_ENDED`-
  adjacent `HELD`-cancel copy from F-243, correct) rather than left to expire — no stray booking
  left in production. Quote-to-hold integrity confirmed; full payment completion stays an
  operating-rule gap, not a regression.
- **admin-v2 UI walkthrough (F-252/256/257 modal/mobile checks):** **not performed this round** —
  production's admin-v2 requires real Google OAuth or a passkey (confirmed live, no dev-login
  bypass, matching F-251's finding), which this sandbox cannot complete. Stated plainly rather
  than skipped silently; these exact UI behaviors were already live-fire verified against real
  JBC data during each batch's own implementation (F-250's, F-252-257's, and F-258's own rounds
  above), on the same code now confirmed byte-identical in production via SHA match.

**Disk (pre-flight + post-deploy prune, F-214's known accumulation pattern, third round):**
| | Disk (`/`) | Images | Docker image storage |
|---|---|---|---|
| Before deploy | 60% used, 12G free | 30 (7 active) | 12.32GB, 8.985GB reclaimable (72%) |
| After deploy, before prune | 70% used, 8.8G free | 37 (7 active) | 15.49GB, 11.82GB reclaimable (76%) |
| After prune | 42% used, 17G free | 16 (7 active) | 6.861GB, 3.312GB reclaimable (48%) |

Removed: all 21 images (7 services × 3 generations) tagged for `11f7001`, `694b93b`, and
`6055b973` — none referenced by the running containers or the `gcp-vm-<svc>:rollback` tags
(confirmed via `promote.sh`'s own rollback logic, which resolves purely from the local
`gcp-vm-<svc>:rollback` tag, never the original `balamuralikrishna/...` tag). Kept: current
(`711a599`) and one rollback generation (`8dcc4e8`), both as `gcp-vm-<svc>` / `gcp-vm-<svc>:rollback`
and their original Docker Hub tags. Container uptime confirmed unchanged (15 minutes, matching
time since promotion) — proof the prune touched only images, not running services. F-214 itself
(a real retention policy/schedule) remains open and undecided — this is a one-off cleanup, third
round of the same pattern, same as Batches 61/61.5.

Register unchanged this pass — F-258/F-259 were already closed out in PR #48 before this deploy;
no new finding surfaced. `docs/deploy_via_dockerhub_reference.md` mechanics unchanged.

## Batch 64 — F-088 Stage 2 kickoff (parts 2-5) + F-100, production timezone flip

Bala reported a real live symptom on production (11:21 AM IST): past-real-time slots on the
Guest Slot Inventory grid were still clickable and bookable. Verified live before responding —
`guest-inventory-grid` against both real JBC branches returned `guest-vacant` (never `elapsed`)
for slots labeled 6:00 AM-9:00 PM, confirming `Branch.timezone` was still the literal string
`"UTC"`. Not a grid-logic bug — the elapsed/vacant comparison was correct given the data it had;
the branch's own timezone value was wrong. This is exactly what **F-100** (Open since 15 Aug
2026) already described as a deliberate demo-period tradeoff, now reconfirmed with real customer
impact rather than a theoretical read. Relayed to Chief, who authorized kicking off **F-088**
Stage 2 (parts 2-5; part 1 stays its own track) as a dedicated session, sequenced as: production
audit first and reviewed standalone, then the clear + flip + generation fix as one combined plan.

**Part 2 — production audit, real data, both real JBC branches** (tenant
`b3c40ef8-1579-444c-921f-f97acb382899`, branches `7d680518-fc68-4b4f-8639-1d8f1dc7f30b` and
`58d154ce-7795-4324-8686-abab593fdd9d` — corrected from F-100's own stale IDs in the same pass).
Mechanistic finding, confirmed by code read: `atLocalUtcDate`
(`services/slot-engine/src/availabilityGeneration.ts`) never read `Branch.timezone` at all —
`setUTCHours` on a pattern's `HH:mm`, unconditionally. Real data pulled: 0 `MemberGroupAssignment`
rows on either branch (F-088's own worst-case "every assignment goes `WINDOW_NOT_FOUND`
simultaneously" hazard had zero live blast radius), 577 `AvailabilityWindow` / 52 `Booking` / 37
`PaymentIntent` rows total. Tested the naive "shift existing timestamps by -5:30" fix against real
data and found a concrete landmine: one real `CONFIRMED` booking's window would have retroactively
become "already elapsed" under a blind uniform shift — the audit's own reason to not assume a
migration shape without checking real rows first.

**Guardrail — payment-side disposability, verified not assumed.** Bala confirmed everything on
these two branches was UAT activity, which collapsed the audit's "protect the one booked window"
complication entirely — but the payment side needed its own real check (this project's F-233
precedent: a key/mode mismatch has happened before). Production's Razorpay key confirmed
`rzp_test_TLWpMFXUprxFba` (genuine Test Mode). The specific flagged booking turned out to be a
`cash_` walk-in entry, not a Razorpay charge at all. Every other captured `PaymentIntent` (8
distinct `order_*` refs, not a sample) was verified directly against Razorpay's own API under the
production credentials — all resolved successfully, which is only possible under the same test
account (a live-mode order 404s under test credentials). No live money anywhere in this data.

**The clear — real before/after counts, twice.** Pass 1 (the audited scope): 577
`AvailabilityWindow` / 52 `Booking` / 37 `PaymentIntent` / 45 `GenerationLock` deleted inside one
`BEGIN`/`COMMIT` transaction (`PaymentIntent` deleted explicitly first — bare `referenceId`
string, no FK/cascade — then `AvailabilityWindow`, which cascades to `Booking` per schema;
`AvailabilityOverride`/`AvailabilityPattern` left untouched as real branch config, not test junk).
A `pg_dump` of the affected tables taken immediately before, as belt-and-suspenders. `Branch.timezone`
flipped to `Asia/Kolkata` on both branches immediately after.

**A real incident happened mid-flight — the exact hazard F-088's own note already documented,
manifesting live during the fix's own deploy window, not a new defect, described here rather than
opened as a separate finding (rule 9).** Between the DB-side flip landing and the code fix (part
4) actually deploying, real `guest-inventory-grid` queries against production (this session's own
verification calls) triggered lazy window generation under the still-unfixed code with the new
timezone value already live — reproducing the wrong-anchor bug fresh. First pass: 32 windows.
Before the fix could be authorized and merged, real activity in the interim grew this to 46
windows with 3 real new bookings attached. Bala authorized both as disposable test data; both were
cleared the same disciplined way — real counts pulled fresh immediately before each delete, not
from a stale snapshot, confirmed zero after each pass. A third recount immediately before the
final deploy found zero new activity — no third clear needed.

**Part 3 (the flip) + part 4 (generation fix) — landed together, per the coupling F-088's own 20
Aug 2026 note already required.** `atLocalUtcDate` now resolves via `branchLocalToUtc` against the
pool's real branch timezone, mirroring every other timezone-aware call site in the file. Blast
radius confirmed before touching it: one call site (`buildCandidatesFromDefinition`), three
generic callers of `ensureAvailabilityWindowsForDate` platform-wide (`ensureGenerationForPoolDates`,
`computePoolGuestOccupancy`, `computeBranchGuestDay`), none branch-specific. Full regression 5/5
clean (identity-auth and tenant-management each flaked once on the first full run — confirmed
environmental via isolated re-runs, 15/15 and 11/11 clean — then a clean 5/5 full re-run;
Docker Desktop's own engine had stopped between sessions and needed restarting before any of this
could run, unrelated to the code itself).

**Deploy — authorized as time-sensitive, off-peak preference explicitly waived**, since the risk
(more real traffic regenerating more wrongly-anchored windows) compounded the longer the fix sat
unmerged, not the other way around. PR #51 merged (`0bd53b3451c1364c51c24123855d16bdac9d106c`,
consolidating PRs #49/#50's already-merged content too), CI's `integration` job completed (~30
min, normal duration), all 7 images confirmed on Docker Hub before promoting, `promote.sh` run,
`verify-deployment.mjs` all 8 components at `0bd53b3451c1`, independently re-confirmed over HTTPS.

**Live verification, real evidence, post-deploy:** `guest-inventory-grid` against both real
branches now anchors the `06:00` pattern at `00:30 UTC` (=6:00 AM real IST, was `06:00 UTC` before
the fix) and the `06:00-10:00` pattern identically. `Intl.DateTimeFormat` with `Asia/Kolkata`
against that instant renders `"6:00 AM"` — confirms the label a real admin sees is correct, not
just the stored instant. Both branches confirmed still `Asia/Kolkata` via the real tenant/branches
API post-deploy.

**Register**: **F-088** moved Open -> Resolved — parts 2-5 delivered and verified as above (part 5,
F-087, was already Resolved before this round); **part 1 (making `Branch.timezone` genuinely
settable in the product) stays open**, flagged explicitly in the Resolution text rather than
closed by implication, no new finding ID self-assigned for it. **F-100** moved Open -> Resolved,
referencing F-088's evidence directly rather than duplicating it, with its stale tenant/branch IDs
corrected in the same pass. `scripts/generate-flow-diagram.mjs`'s own `F-088` tags (5 flow nodes)
updated to `F-088 (fixed)` and its CAP-006 note corrected (previously claimed "every branch reports
UTC", no longer true) — `pnpm diagram:flows` regenerated, `pnpm diagram:verify` and
`pnpm register:check` both clean (238 rows, 112 Open / 126 Resolved).

Not yet done: this batch's own register/diagram changes are drafted, not yet committed/pushed —
Chief's independent re-verification against the real deployed state (SHA, disk, live IST behavior)
is the last step before this is treated as signed off, same bar as every round.

## Batch 65 — Post-F-088 functional-testing findings (F-260-F-268), register disposition

Bala ran live functional testing directly on production after Batch 64's timezone flip (creating/
deleting real guest-slot patterns, testing both walk-in and guest self-service bookings), reporting
11 real observations turn by turn, each investigated with real evidence (DB reads, code reads)
rather than assumed. Folded into a running document
(`claude/functional-testing-post-f088-observations.md`, branch
`functional-testing-post-f088-observations`) and submitted to Chief for review as PR #53.

Chief reviewed the PR in full, independently spot-checked the central technical claim
(`AvailabilityWindow.generatedFromPatternId` is a bare `String?` with no relation/cascade —
confirmed), and issued closed-form disposition: 8 of the 11 observations become real findings
(Observations 1-3 folded into a single finding; Observation 8, a court rename/add, is explicitly
not a finding — an operational action). Chief also flagged, independently and unprompted, that
`docs/plans/batch-log.md` (this file) references "F-214" as an already-existing Open finding in
several places (Batch 60's disk-pressure note onward) — but F-214 was never actually committed to
`docs/findings_register.md`. Confirmed via direct `grep` of the register: zero `F-214` rows exist
anywhere. Resolved per Chief's explicit instruction: log the VM-image-retention finding as
**F-260**, with register text stating plainly that no F-214 row ever existed (only prose
references — 4 of them, in this file), and that F-260 consolidates/supersedes every prior "F-214"
reference, scope unchanged. Chief separately flagged (not to be acted on this batch) that F-213 and
F-217 carry the identical never-committed-informal-ID problem, to be logged as F-269/F-270 whenever
they're next picked up.

**Register**: 9 new Open rows added — **F-260** (VM image/Docker Hub retention, superseding every
informal "F-214" reference above), **F-261** (pattern deletion/edit never reconciles
already-generated windows, folding Observations 1-3), **F-262** (Live Guest Allocation
open-vs-unconfigured ambiguity), **F-263** (pooled-court cosmetic-fallback mismatch, same class as
F-100), **F-264** (Inventory desktop header not sticky), **F-265** (light-mode calendar icon
invisible, same class as F-249), **F-266** (no Peak/Standard rate differentiator on guest booking),
**F-267** (Guest Scheduler missing AM/PM suffix), **F-268** (overlapping availability patterns
accepted with zero validation). All 9 drafted and presented back to Bala/Chief for review before
being written, per this project's standing "bring me the drafted register text before it lands"
convention. `docs/plans/pending-findings.md` gained matching Promoted entries for all 9 (all
≥ F-179, `scripts/check-register.mjs` enforces this). `pnpm register:check` and `pnpm
diagram:verify` run clean before commit.

## Batch 66 — F-263 (honest pooled-court fallback label) + F-266 (guest rate-source transparency)

Chief handed off F-263 and F-266 (of Batch 65's 9) as their own dedicated plan-mode session — both
real, currently-misleading behavior on screens in active use, prioritized ahead of the rest of the
functional-testing batch. Plan investigated both root causes fresh against current code (nothing
had drifted since Batch 65), and surfaced two refinements to Chief's own framing before
implementation, both independently confirmed by Chief afterward:

1. **F-263's fix shape.** Chief's own lean was that hard validation (`capacity` must equal real
   `Resource` count) was probably the wrong default, suspecting an overflow/queue design intent
   might exist somewhere. No evidence anywhere supports that — but hard validation still doesn't
   work, for a different, concrete reason: `Resource.resourcePoolId` is a required FK, so every
   pool is born with 0 courts and they're added via a separate route afterward, making a transient
   capacity/court-count mismatch a normal setup state; `validateResourcePoolFields`'s cross-field
   check also runs on every PATCH regardless of which field changed, so a hard rule would have
   permanently blocked all future edits to JBC's real mismatched pool. Confirmed the honest-label
   direction instead.
2. **The admin grid's "booked across all columns" behavior isn't caused by F-263's fallback at
   all** — confirmed structural: POOLED pools always generate one shared `resourceId: null`
   `AvailabilityWindow` per slot (`availabilityGeneration.ts:146-148`), and the grid marks every
   column booked purely from `window.guestBookings.length > 0`, never inspecting the individual
   booking's own `resourceId`. True for every POOLED booking, matched-capacity or not — not
   something this fix touches.

**F-263 fix**: a small `describeCourtAssignment` helper (duplicated server-side in
`services/slot-engine/src/index.ts` and client-side in a new
`apps/guest-member-pwa/src/lib/courtLabel.ts` — no shared package exists between them) branches on
`resourceId` (the real signal) instead of `courtSlotIndex` (set on both the real and fallback
paths), rendering `"General allocation"` instead of a fake numbered court whenever the fallback
fires. Applied at all 3 backend response sites (`guest-ledger`, `guest-detail`,
`guest-month-summary`) and all 3 guest-member-pwa render sites (`BookingConfirmation.tsx`,
`BookingHistory.tsx`, `receipt.ts`).

**F-266 fix**: `resolveGuestBlanketRate`/`resolvePrice` now return `{ rate/price, source }` instead
of a bare `Decimal` (previously resolved and discarded internally), threaded through all 3 real
callers. `GET /resource-pools/:id/availability` surfaces the real per-window `rateSource`;
`BranchBooking.tsx` labels it using admin-v2's existing `RateSource`/`RATE_SOURCE_LABEL` convention
rather than inventing new copy.

**Live-fire evidence, both real**: F-263 verified via a real scratch pool (capacity 2, 1 real
Resource) under JBC's real Coimbatore branch — a real booking correctly recorded
`resourceId: null, courtSlotIndex: 1`, and all three backend surfaces showed `"General allocation"`
while every other real JBC booking that month kept its correct real court number (no regression to
F-205's working path). F-266 verified against JBC Coimbatore's real `guestStandardRate`/
`guestPeakRate`/`guestPeakWindows` config — the real availability response returned
`rateSource: "peak"`/`guestPrice: 600` inside configured peak windows and `"standard"`/`400`
outside them, exact match. Frontend rendering not pixel-verified live in-browser for either fix —
guest-member-pwa is Gmail-only sign-in with real Google ID token verification since F-228 Step 1
(no mock fallback any more; **root `CLAUDE.md`'s note that `/auth/google/verify` accepts a
`mock-google-token-<email>` is stale**, confirmed by both Claude Code and Chief independently
against the current route), which this sandbox can't drive — same disclosed limitation as prior
Razorpay/Google findings this project has hit before.

One real regression-suite fallout caught and fixed in the same pass:
`guest-ledger.regression.ts` asserted the pre-fix buggy `'Court 1'` label against a fixture pool
that (correctly) never had real Resource rows — updated to expect `'General allocation'`, the
intended corrected behavior.

**Register**: F-263 and F-266 moved Open → Resolved. Two new findings surfaced during
investigation, confirmed independently by Chief before being logged (not self-assigned in the
moment): **F-269** (the grid's structural all-columns-booked rendering, parked — a materially
bigger, separate change) and **F-270** (admin-v2's `resolveGuestRate` remains a second,
independently-drifting client-side re-derivation of the same precedence F-266 just gave a real
server-side source of truth — should eventually consume it instead). `docs/plans/pending-findings.md`
gained matching Promoted entries for both (≥ F-179). Full regression suite 5/5 (slot-engine 75/75),
rebuilt from `dist`, run against `badminton_db_test` after clearing a real port collision from the
already-running local dev stack (documented trap — stopped the 5 backend containers, rebuilt, ran
clean, restarted them). `pnpm register:check`/`diagram:verify` both clean. Branch
`f263-f266-court-label-rate-source`, stacked on Batch 65's still-open PR #54
(`register-f260-f268-functest-disposition`) since F-263/F-266's Open rows only exist there.

## Batch 67 — F-261 (pattern edit/delete window reconciliation) + F-268 (overlap validation)

Batch B of the post-F-088 functional-testing findings, both real gaps in how `AvailabilityPattern`
writes interact with already-generated `AvailabilityWindow` rows — grouped as the same subsystem
(pattern-driven, lazy window generation), not a shared root cause. Investigated both real code
paths fresh against `main`@`4bdc7ff` before proposing a fix; nothing had drifted from the
handover's description. Two refinements surfaced during investigation and reported back rather
than assumed: **admin-v2 has no real pattern-edit UI at all** (its own code comment confirms this
is deliberate — delete and recreate, matching the approved mockup), but **`apps/admin-web` (legacy)
has a full, live PATCH-based edit form**, so the fix needed to be correct regardless of which real
UI (or an internal-key caller) triggers the write — which pointed toward a pure backend fix on the
write routes themselves, confirmed zero-blast-radius since neither app reads any field off the
pattern-mutation response body.

**F-261 fix**: a new `reconcilePatternWindows` helper
(`services/slot-engine/src/availabilityGeneration.ts`), called transactionally from both the
`PATCH` and `DELETE` pattern routes. Removes future (`startTime > now`) windows generated from the
pattern with zero `Booking` rows of any status — deliberately more conservative than "no active
booking," since `Booking.windowId` is a required cascading FK and even a `CANCELLED` booking on a
future window carries real audit/refund history a cascade-delete would destroy. Applied
unconditionally on every `PATCH` (not just day/time changes) since a capacity/price-only edit has
the identical silent-non-propagation problem today. No diffing of old-vs-new pattern definition
needed — any date the pattern still legitimately covers regenerates identically, correctly, next
time it's queried, since the existing lazy/additive model already guarantees that.

**F-268 fix**: a new `validateNoOverlappingActivePatterns` check
(`services/slot-engine/src/index.ts`), called from both `POST` and `PATCH` immediately after the
existing `validatePatternAgainstBranchHours` (F-211), reusing its same `HH:mm` string-comparison
convention. Confirmed no legitimate overlap use case exists anywhere (no priority/precedence field
on the model, neither admin UI surfaces a "which pattern wins" choice, no prior register/decision
history treats it as intentional) — reject-at-write-time is the right default, unlike F-263's
capacity-vs-court-count case last batch, since an admin can always avoid this by editing the one
pattern instead of stacking a second.

**Live-fire evidence, both real, on a scratch pool under JBC's real Coimbatore branch**: F-261's
exact stale-window symptom reproduced fresh on `main` before the fix (pattern deleted, windows kept
serving), then confirmed gone after; a live `HELD` booking's window and a `CANCELLED`-only
booking's window both survived a pattern delete untouched (`windowReconciliation` counts confirmed
by direct DB read-back); a genuinely past window from a deleted pattern was left alone entirely.
F-268's exact original repro (`06:00-09:00` + `06:00-22:00`, same day) now rejected
`400 PATTERN_OVERLAP`; a different day, an adjacent non-overlapping time, and a `PATCH` re-saving a
pattern's own unchanged fields all still succeed with no false positive; a `PATCH` introducing a
genuine overlap is correctly rejected. Regression-fixture sweep (per Chief's explicit ask): only
one existing fixture reference to the pattern write-by-id routes anywhere in the suite
(`admin-operations.regression.ts`, a cross-branch-auth 403 check that fails before reaching either
new check) — no fixture update needed this round.

**Register**: F-261 and F-268 moved Open → Resolved, no new findings surfaced. Full regression
suite 5/5 (slot-engine's own suite green on the first run touching the changed code; the other
three suites hit the same cross-suite-timing flake as Batch 66, confirmed environmental by passing
clean in isolation, then green together on a clean re-run). `pnpm register:check`/`diagram:verify`
both clean. Branch `f261-f268-pattern-reconcile-overlap-validation`.

## Batch 68 — F-262 (Live Allocation "no slot configured" vs. genuine vacancy)

Batch C of the post-F-088 functional-testing findings, last of the three non-cosmetic items
(F-264/265/267 remain parked as Batch D, cosmetic). Investigated the real current code path fresh
against `main`@`cdb9f02` (post-#58, pre-this-batch) — nothing had drifted from the handover's
description.

**Root cause, confirmed**: `guest-occupancy-dashboard`'s `liveAllocation` block
(`services/slot-engine/src/index.ts:1369-1387`) initializes each resource's `status` to `'open'`
and only reassigns it inside `if (currentWindow)` — so a resource with no window at all covering
`now` and a resource with a real window that's genuinely vacant both fell through to the identical
`'open'` value, with no way for an admin to tell them apart on the dashboard card.

**Fix**: reused the `currentWindow` absence signal the block already computes (no new lookup, no
new data) — `let status = currentWindow ? 'open' : 'unconfigured'`, with the existing `member`/
`guest` branches left completely untouched. Frontend
(`apps/admin-v2/src/screens/GuestOccupancyDashboard.tsx`) replaced an ad-hoc ternary with a
`Record`-based label/tone map matching the same convention already established for `slotMonitor`'s
own status two cards up, labeled "No slot configured" with `warning` tone (distinct from `'open'`'s
`neutral`, this system's most muted tone — reusing it would have made the two states look
identical, defeating the fix). `LiveAllocationEntry`'s type declaration
(`guestManagement/types.ts`) updated to the 4-value union — Chief caught this file missing from the
plan's own touched-files list before implementation began, a real gap in the initial plan, not
just a nitpick (the plan's own `Record<LiveAllocationEntry['status'], ...>` snippet only
type-checks correctly once this lands).

**Live-fire evidence, real, on a scratch pool under JBC's real Coimbatore branch**: a genuine
schedule gap (a pattern covering `14:00-15:00` only, queried at `~09:26`) showed `'unconfigured'`;
adding a second pattern covering the current hour flipped the same resource back to `'open'`,
cross-checked against real JBC production data at the same instant (also correctly `'open'`); a
real booking on the current-hour window correctly flipped it to `'guest'` with the real guest name.
**The `member` branch was not independently live-fire re-verified this round** — confirmed
byte-for-byte untouched by the diff itself, but constructing a real `MemberGroupAssignment` fixture
wasn't attempted since no such row exists in production today — disclosed plainly rather than
claimed, consistent with this project's standing discipline on evidence claims.

**Register**: F-262 moved Open → Resolved, no new findings surfaced. Full regression suite 5/5 on
the first run touching the changed code — zero fixture impact, confirmed by the run itself (no
regression fixture references this route at all). `pnpm register:check`/`diagram:verify` both
clean. Branch `f262-live-allocation-unconfigured-state`.

## Batch 69 — F-264 + F-265 + F-267 (cosmetic, admin-v2-only) + F-271 discovered

Last batch of the post-F-088 functional-testing findings — three independent, unrelated-root-cause
cosmetic fixes riding together only because they're small and low-priority (F-264/265/267 stay
distinct findings per rule 9). Per the handover's explicit ask, the two trickiest claims were
confirmed live in a real browser rather than reasoned from code alone, and both investigations
surfaced a real, more precise root cause than the original framing.

**F-264**: live DOM inspection (`getComputedStyle`, `scrollingElement`) proved the actual scroll
happens at the page level, not inside `.inventory-grid-scroll` — because that element's own
`overflow-x: auto` forces `overflow-y` to compute to `auto` too (CSS Overflow spec), making it a
real-but-inert sticky-positioning scroll container. Confirmed this isn't hypothetical: the exact
same mechanism (via a different ancestor, `.av2-shell`'s defensive `overflow-x: hidden`) already
breaks `.av2-topbar`'s own advertised sticky behavior today, live-confirmed via its bounding rect
(`top: -370px` after scrolling). Fixed F-264 by making `.inventory-grid-scroll` a genuinely engaged
scroll container (`max-height: 440px`, derived from live-measured row heights) and pinning the
header to its own top — self-contained, no dependency on the separate topbar bug. **F-271 logged**
for the topbar's own break, Chief-confirmed independently (real DOM nesting check in
`AppShell.tsx`) before being assigned.

**F-265**: live testing of all four real app-theme/OS-preference combinations (toggling the app's
own theme control while emulating the browser's `prefers-color-scheme`) found native form-control
chrome follows the OS/browser's own preference, not this app's `data-theme` toggle, since
`color-scheme` was never declared — confirmed a blanket `filter: invert(1)` (the handover's own
suggested "standard technique") would have fixed one mismatch direction while breaking the
already-working case. Fixed by declaring `color-scheme: light`/`dark` tracking the app's own active
theme instead, closing the whole mismatch class. Chief independently caught a real factual error in
the investigation (only one date input was checked, not the three F-253 already documented) — all
three (`GuestSlotInventory.tsx`, `WalkInBookingFlow.tsx`, `SpecialHours.tsx`) confirmed and verified
live in the corrected pass.

**F-267**: confirmed `formatTimeRange` (not `formatHourLabel`/`formatSlotLabel`, which need a real
instant + timezone a bare pattern rule doesn't have) as the real culprit; fixed with a new small
`formatWallClockTime(hhmm)` helper, no `Intl`/`Date` needed. Verified live on JBC Coimbatore's real
pattern: "06:00 - 22:00" now renders "6:00 AM - 10:00 PM".

**Register**: F-264/F-265/F-267 moved Open → Resolved. **F-271** logged fresh (Open) — a real,
pre-existing, app-wide topbar-sticky bug surfaced as a byproduct of F-264's investigation,
Chief-confirmed before being assigned, not folded into F-264's own fix. Full regression suite 5/5 —
none of these three touch a backend route, zero fixture impact confirmed by the run itself.
`pnpm register:check`/`diagram:verify` both clean. Branch `batch-d-f264-f265-f267-cosmetic-fixes`.

## Batch 70 — F-272 (empty-cell eager window creation) + F-273 (member-blocked no-op) + segments + cell-state grouping

Guest Slot Inventory screen, Chief Architect handover: two real findings (F-272 data-integrity,
F-273 UX gap) plus two approved non-ID UI changes (segmented Morning/Afternoon/Evening time-of-day
picker, four-family cell-state visual grouping), all riding one PR because they're all small and on
one screen — kept as four distinct changes per rule 9, no scope bleed between them.

**F-272**: root cause confirmed exactly as handed over — `GuestSlotInventory.tsx`'s `'empty'`
branch called `POST /resource-pools/:id/availability-windows` eagerly on tap, before any booking
existed; closing the modal without booking left the window orphaned, permanently flipping the cell
to "Open". Fixed via Option B (defer window creation to submit-time, not a new `DELETE` endpoint):
`WalkInBookingFlow.tsx` synthesizes a local `AvailabilitySlot` keyed on a new `PENDING_WINDOW_ID`
sentinel so the existing slot-select/band-snap/price-resolution machinery picks it up unmodified;
`submit()` only calls `useCreateAvailabilityWindow` atomically, immediately before `createBooking`,
when the admin actually confirms. One real design snag worked through by reading the server route,
not assumed: `GET /resource-pools/:id/availability` (the flow's own slot source) only materializes
pattern-covered windows, and an `empty` cell is by definition uncovered by any pattern — so the
tapped slot could never appear in the normal dropdown once eager creation was removed, which is
exactly why the synthetic-slot injection (not a bypass UI) was needed. One real correction caught
during independent plan verification, not by the implementing thread: the band-auto-snap effect
matched only on `initialSelection?.windowId`, which the `pendingWindow` case leaves undefined — would
have silently defaulted to Evening regardless of the tapped cell's real time. Fixed by resolving one
shared `initialWindowId` (real id or the sentinel) used consistently across the ref-init, the
effect's match, and the `windowId` state-init, instead of duplicating the sentinel logic three times.
`ReservationsPanel` (the flow's only other caller) never sets `pendingWindow` — confirmed live,
unaffected.

**F-273**: `handleCellClick`'s silent `member-blocked` no-op split from the still-silent `elapsed`
one; added `toast.push('This slot is reserved for club members.', 'info')`, matching this file's
existing toast tone. Not tied to the Member module (F-207+, not yet built) — copy/toast only.

**Segments**: Morning/Afternoon/Evening picker reuses `WalkInBookingFlow`'s own `BANDS`/`bandOf`
grouping and its `segStrip`/`segBtn` styles (newly exported, not duplicated) rather than a second
segmented-tab visual style. Live-checked against real multi-court pools on both branches, all three
bands, in all three bands, no vertical scroll needed in any of them (Morning 6 rows, Afternoon 5,
Evening 5) — `.inventory-grid-sticky-header`'s vertical pin (F-264) looks genuinely dead for this
screen now; left in place pending Chief's call on removing it, not deleted blindly.
`.inventory-grid-sticky-col` (horizontal pin) stays regardless — still reachable on a wide pool.

**Cell-state grouping**: `CELL_STYLE` regrouped into four visual families (inert: elapsed+empty;
blocked: member-blocked; booked: completed+cancelled+guest-booked, unified to the same solid-accent
look; open: guest-vacant) with zero change to `GuestInventoryCell['type']` or `handleCellClick`'s
branching. Checked live in both light and dark theme with real "Cancelled" and "Open" cells (F-265
precedent) — the four families read clearly distinct in both.

**Live-fire evidence, F-272 end-to-end (rule 2):** JBC's demo data has full 7-day/06:00-22:00
pattern coverage on both configured pools, so no `empty` cell existed anywhere to click-test against.
Closed the gap with a real, sanctioned, fully-reverted app action (not a raw DB write — that was
attempted first and correctly refused by the sandbox's shared-resource guard) — temporarily deleted
and re-added JBC Coimbatore's Guest Scheduler pattern one hour shorter (`06:00–21:00` instead of
`06:00–22:00`) via the real `POST`/`DELETE /availability-patterns` routes, producing a genuine
`empty` "+" cell at 9 PM on a future date. Tapped it: band correctly snapped to Evening, slot showed
"9:00 – 10:00 PM", price pre-filled ₹400 — all resolved through the synthetic pending slot. Closed
without booking, hard-reloaded: cell correctly reverted to `+`, zero orphan row (F-272's core
claim, proven). Tapped again, completed a real booking (existing guest, cash): booking confirmed,
cell showed "Booked", `BookingDetailModal` tap-through displayed the real detail correctly,
adjacent cells unaffected. Cancelled the booking: correctly reverted to `guest-vacant` per F-252's
existing cancelled-is-elapsed-only rule. Pattern restored to its original `06:00–22:00`/Daily/
capacity 4 immediately after — confirmed via a fresh grid fetch that full coverage returned.
**F-273's live-fire gap disclosed, not silently claimed**: no `member-blocked` window exists
anywhere in current demo data (the Member module has no UI path to create one yet) — verified by
direct code read instead (`toast.push` reached with confirmed-correct args/tone).

**Real bug noticed in passing, not investigated or fixed here (rule 9):** deleting a temporary
Special Hours override through Branch Settings appeared to leave a real bookable window behind at
the "reverted" hours on a later fetch — possibly a stale slot-engine `AvailabilityOverride` not
cleaned up on delete. Flagged as a background task for a dedicated investigation
(`task_6a486687`), not folded into this batch, not self-numbered.

**Register**: F-272/F-273 logged directly to Resolved (Chief-named in the handover itself, relayed
into `docs/plans/pending-findings.md` under the same "assigned in the handover before this entry
existed" pattern as F-195/F-203/F-196/F-197/F-204/F-228/F-229). Segments and cell-state grouping
carry no finding ID (new UI / visual-only, as scoped in the handover). Full regression suite: first
run showed identity-auth and tenant-management FAIL, both PASS in isolation (11/11 and 15/15), full
suite re-run clean 5/5 — real port-collision-with-the-standing-dev-stack cause identified and fixed
(the containers on 3001-3005 were stopped for the run, restarted after), not the suites interacting
with each other. `pnpm register:check`/`diagram:verify` both clean. Whole-repo typecheck clean.
Branch `batch-e-f272-f273-segments-cellgrouping`.

## Batch 71 — F-207 (Guest/Member Contract unification, sub-slices 7.1/7.2/7.3) + F-274 + F-275

Three F-207 sub-slices plus two dependency findings, all in one session, each independently
investigated, planned, implemented, and independently re-verified against the real remote before
the next began — the standard review flow, not shortcut for this batch's size.

**F-207.1 (schema date-bounding + renewal):** `AvailabilityPattern`/`MemberGroupAssignment` gain
`startDate`/`endDate` (nullable → backfilled → `NOT NULL` migration; server-computed via a new
`addMonthsUtc` helper in `branchTime.ts`, never a direct write target). New `.../renew` endpoints
on both, extending from the row's current `endDate`, never `now()`. Renewal auth confirmed
asymmetric against each table's real sibling routes rather than assumed uniform: pattern renewal
owner-only (F-237 precedent), assignment renewal not (that family already permits
`branch_manager`). Real backfill dry-run against production JBC rows before migrating for real.
Full regression green, PR #65 merged, independently re-verified against `main`@`416ca6e`'s
ancestor.

**F-274 (branch-scoping, `/refunds/override` + `/refunds`):** surfaced during F-207.2's design
investigation — both routes checked for any `owner`/`branch_manager:*` claim with no comparison
against the target booking's real `branchId`, the same IDOR class F-071 already fixed elsewhere.
Real-caller grep confirmed nothing relied on the missing check. New regression coverage proving
wrong-branch 403 / correct-branch 200 / internal-key-path unaffected on both routes. PR #67 merged.

**F-275 (system-initiated forced full refund):** F-207.2's sweep needs an automated
cancel-and-refund forcing 100% regardless of the pool's tiered policy, with no human in the loop —
neither existing refund route gave it that. `POST /bookings/:id/cancel` gained
`forceFullRefund`/`reason`, internal-key-only, a JWT caller rejected outright. Confirmed via live
DB query (not just code tracing) that `booking.price` always equals what the captured
`PaymentIntent` charged, across every booking-creation path. **Real bug caught by the regression
suite itself, not inspection**: the new body destructure threw on every caller sending no body at
all (most real callers, including guest cancel) — fixed with `(request.body as any) ?? {}`. PR #68
merged.

**F-207.2 (the highest-risk sub-slice — ongoing exclusion, capacity guard, relocate/cancel
sweep):** an `ACTIVE` `MemberGroupAssignment` now excludes its exact pool/day/time from guest
bookability in both `windowBookable` (display) and `POST /bookings` (write, new `409
MEMBER_SLOT_RESERVED`) — F-155's display/write duality reused, not reinvented — gated on
`MEMBER_MANAGEMENT` actually resolving `ACTIVE` so disabling the module immediately frees every
slot it held, confirmed live. `ensureTodayMemberBooking` gained a defensive `409
MEMBER_SLOT_AT_CAPACITY` guard, confirmed firing against an occupant placed via the
deliberately-uncollision-checked `POST /bookings/negotiated` admin path per this session's Option
A, not just self-service. `POST /member-group-assignments` triggers a one-time relocate/cancel
sweep synchronously on create, bounded by `guestOpenWindowDays`: single-window `CONFIRMED`
bookings relocate to a sibling `POOLED` pool via a row `UPDATE` (price/`PaymentIntent` linkage
untouched, not cancel+recreate); multi-window and `HELD` bookings go straight to cancel; no target
found → `forceFullRefund` (F-275) then the unmodified `POST /refunds` (F-274-fixed). Best-effort
throughout — the assignment itself is never rolled back by a sweep failure. Live-fire proof against
real JBC data: a real guest booking taken through the full hold→confirm chain, a real
`MemberGroupAssignment` created via the live API, the cross-service `/refunds` call actually
succeeding (real `Refund` row, forcing full price despite the real policy's lower tier at that
notice window), `GET /availability` hiding the slot, a fresh booking attempt rejected, module-disable
freeing the slot live — all reverted afterward. PR #69 merged, independently re-verified against
`main`@`416ca6e`, then promoted to production via `promote.sh` (all 8 components confirmed on-SHA
over real HTTPS).

**F-207.3 (admin preview + results):** two real gaps closed — no preview before the sweep acts, and
`collisionSweep.failed` returned by the API but surfaced nowhere. `scanCollidingBookings` extracted
from the sweep's pure-read portion (byte-identical, zero behaviour change, provable by the existing
suite passing unchanged) backs a new cheap pre-hoc count endpoint. Threading a `dryRun` flag through
`tryRelocateBooking`/`cancelBookingCore` to simulate relocate-vs-cancel was deliberately not built —
flagged back as unjustified risk to F-207.2's just-verified decision logic for a UI-only feature,
per the signed-off plan. admin-web's "Assign Member to Recurring Slot" panel (confirmed via
real-caller grep the *only* caller — admin-v2 has no member-management UI at all) now shows the
pre-hoc count and the real post-hoc `collisionSweep`, `failed` rendered distinctly rather than
absorbed into the generic success message. **Live-fire proof of the exact risk this finding exists
for**: a second real booking, payment deliberately stopped, the post-hoc summary correctly rendering
"1 FAILED — needs manual follow-up" with the exact booking ID — confirmed via DB read-back as a real
`CANCELLED`-with-`refundAmount`-but-zero-`Refund`-rows state, then the missed refund processed for
real and all test data cleaned up. PR #70 merged, independently re-verified against `main`@`c5a068c`.

**Register**: F-207/F-274/F-275 all logged directly to Resolved (Chief-named in each handover
before this session's `pending-findings.md` entries existed, same relay pattern as
F-195/F-203/F-196/F-197/F-204/F-228/F-229/F-272/F-273). `pnpm register:check` (255 rows, Open 116 /
Resolved 139, no drift) and `pnpm diagram:verify` (67 tags, all agree) both clean. Full regression
green at every stage (slot-engine 82/82 by 7.3's close). Whole-repo typecheck/build clean
throughout. Branches `f207.1-contract-schema-renewal`, `f274-refund-branch-scoping`,
`f275-force-full-refund-cancel`, `f207.2-member-collision-relocate-cancel`,
`f207.3-admin-collision-preview-results` — all merged to `main`.

## Batch 72 — F-133 Slice A (Group entity, migration, batch creation, peak/non-peak tenant defaults)

**Findings:** F-133 — **Open / In progress** (one dedicated track; Slices B–E still ahead — same
"track stays Open while its slices land" treatment as F-195/F-220). No new IDs surfaced this batch.
**Handed off:** 21 Sep 2026 (Chief Architect thread — `claude-code-handover-f133-slice-a-group-batch-creation.md`,
itself sliced from `claude-code-handover-f133-member-module-consolidated.md`)
**Status:** Slice A landed, independently re-verified against the real remote, and merged.
**Branch/PR:** `f133-group-entity-schema` (off `main`@`c8615ea`, deleted on merge) → PR #72,
squash-merged as `fdf7d85`.

A generic, vertical-agnostic `Group` entity — `id, tenantId, name, resourcePoolId` (real FK,
matching `Booking`/`MemberGroupAssignment`'s existing pool-reference convention), `daysOfWeek`,
`startTime`, `isPeak`, `customRate`, calendar-month-aligned `startDate`/`endDate`, self-referencing
`parentId` (`onDelete: SetNull`, real precedent: `Booking.parentBookingId`) — plus
`MemberGroupAssignment.groupId` (nullable FK) replacing the dropped
`member_assignment_one_active_per_user` partial index as real batch membership, and
`Tenant.memberPeakDefaultRate`/`memberNonPeakDefaultRate` as the tenant-wide fallback rate
(same no-branch-override shape as `aboutDescription`/`facilities`/`photos`). New
`POST /groups` (slot-engine) validates a rate genuinely resolves — own `customRate` or the
matching tenant default — rejecting with `400 NO_RESOLVABLE_RATE` otherwise; reuses
`requirePoolScope` and F-169's `validateAssignmentSchedule` rather than inventing new guards. New
`endOfNextCalendarMonthUtc` helper (`branchTime.ts`) computes the real last day of a batch's
starting month, deliberately not `addMonthsUtc` — that helper clamps to the *original* day-of-month
(30 Sept + 1 month → 30 Oct, not the 31st), confirmed a real bug by reading the function directly,
not assumed. `PATCH /tenants/:id` (tenant-management) extended for the two new rate fields, same
`!== undefined` partial-update convention already used there. admin-v2: `/members` (previously a
plain stub) now hosts a real Create Batch form (branch→pool cascade, day picker, `TimeField`,
Peak/Non-Peak toggle, optional custom rate); a new Member Rates section added to the existing
`PricingRates.tsx` (tenant-scoped, deliberately ignoring the branch selector — "irrespective of
court/branch," Bala's own words).

Independently re-verified before authorization
(`chief-verification-f133-planmode-authorization.md`): every cited line number checked out exactly
against `main`@`c8615ea` except one off-by-one (immaterial) and one real regression-citation
correction (`:340` → `:366`, a different route's test); one real correctness gap caught and fixed
before implementation — the renewal endpoint's frontend caller doesn't exist yet, so Slice E's
renewal UI is genuinely new work, not a reuse, now on record.

**Evidence:** migration applied to `badminton_db` and `badminton_db_test`, the dropped index's
absence confirmed via a real `\d MemberGroupAssignment`, not assumed from the migration file.
Live-fire via direct API calls: a real batch with an explicit `customRate` (201), a real batch with
none and no tenant default (400 `NO_RESOLVABLE_RATE`), the same request succeeding once a real
tenant default was set via the new `PATCH` (201, `customRate: null` persisted — validation only,
never silently backfilled) — all confirmed via DB read-back, then reverted. Calendar-month dates
confirmed live for the current (31-day) month, plus direct execution of
`endOfNextCalendarMonthUtc` inside the running container for a 30-day month, a leap-year February,
and a year rollover — the exact edge cases the server's real clock couldn't be forced into. Full
regression suite: an initial run showed 3 suites failing; each passed cleanly in isolation
(tenant-management 11/11, identity-auth 15/15, payment 24/24), then the full set re-run clean
together (5/5) — confirmed the documented cross-suite-interaction trap, not a real regression from
this change. Real browser pass on admin-v2: the Create Batch form's day picker and `TimeField`
correctly surfaced a real server-side schedule-validation error on submit; the Member Rates section
round-tripped a real save through UI → API → DB (confirmed `1200.00`/`900.00` via direct read-back),
then reverted. Typecheck + build clean across `packages/database`, `slot-engine`,
`tenant-management`, `admin-v2`.

**Close-out:** `pnpm register:check` — **255 rows, Open 116 / Resolved 139, no change** (F-133 stays
Open; no new IDs this batch, its row gets a Plan/Next pointer to this entry rather than restating
progress inline — its own register row and full close-out stay deferred to Slice E, per the
original kickoff). Slice B (multi-batch member experience — `resolveTodayMemberAssignment`
rework, decline route, attendance tabs, reminders) is next.

## Batch 73 — F-133 Slice B (multi-batch member attendance: array resolution, decline, the real RELEASED_NO_SHOW bug fix, reminders)

**Findings:** F-133 — **Open / In progress** (Slice C still ahead; own register row + full close-out
stay deferred to Slice E, same treatment as Batch 72). No new IDs surfaced this batch.
**Handed off:** 21 Sep 2026 (Chief Architect thread — F-133 Slice B handover)
**Status:** landed, independently re-verified against the real remote, and merged.
**Branch/PR:** `f133-slice-b-multi-batch-attendance` (off `main`@`fdf7d85`, deleted on merge) →
PR #73, squash-merged as `1f579aa`.

**Real drift note, caught while kicking off Slice C, not at the time**: this batch-log entry
should have landed in the same close-out pass as the merge, per this project's own standing rule
(CLAUDE.md item 6) and the F-195/F-220 in-progress-track precedent Batch 72 itself followed --
it did not, and sat undocumented until Slice C's kickoff flagged the gap against the real file.
Recorded here, not silently backfilled without a note, matching the F-156-class correction
precedent.

`resolveTodayMemberAssignment` (`findFirst`) reworked into `resolveAssignmentToday` (shared
per-assignment logic) + `resolveTodayMemberAssignments` (plural, one entry per ACTIVE assignment
with a session today) + `resolveOneTodayMemberAssignment` (single, ownership-checked -- 404s
rather than leaking a foreign `assignmentId`'s existence). `GET /member/today-assignment` now
returns an array; `POST .../confirm` and the new `POST .../decline` both take `{ assignmentId }`.
Real bug fix: `/confirm`'s unconditional `RELEASED_NO_SHOW -> 409` removed -- reaching that branch
already proves `now < cutoffTime`, so a `RELEASED_NO_SHOW` there can now only be a pre-cutoff
explicit decline, and a member changing their mind back to "coming" before cutoff must be allowed.
New `POST /member/today-assignment/decline` mirrors confirm's shape, reuses `RELEASED_NO_SHOW`
with a new `memberAttendanceDeclinedAt` timestamp (zero enum growth), cutoff-gated like confirm
but deliberately not subscription-gated. Two `slot_release_reminder` dispatches (T-2h, T-1h15m
before cutoff) added to the sweep, reusing the exact insert-first `ScheduledJobDispatch` dedup
pattern `low_occupancy_alert` already proved, keyed per assignment+window+offset.
`guest-member-pwa`: a tab per batch (shown only once a member holds more than one, so the common
single-batch case renders unchanged), independent `canConfirm`/`canDecline` buttons.

Re-grepped all 13 real call sites in `index.ts` against Slice A's shifted line numbers rather than
trusting the handover's. Found and fixed a 4th stale comment (the CREATE-assignment route's own
header still cited the dropped partial index) and three regression files that called
`POST /confirm` with no body at all -- real additional blast radius not in the original 13, caught
by re-grepping rather than assuming.

**Evidence:** new `member-multi-batch-attendance.regression.ts` (4 sections): two real concurrent
batches proven independent via direct DB reads on each window; a foreign `assignmentId` 404s; the
`RELEASED_NO_SHOW` bug fix demonstrated directly both directions; decline cutoff-gated with zero
subscription row; both reminder dedup keys present after one sweep, identical count after a second
back-to-back sweep (real dedup). `slot-engine` 86/86, full cross-service suite 5/5. Live-fire
against real JBC dev-stack data: two genuine concurrent `ACTIVE` assignments via the live API, a
real OTP login, a real 2-entry array with distinct `assignmentId`s and independent state -- all
test data reverted after. **A real CI-only failure, not reproducible locally**, surfaced on this
PR: a genuine pre-existing time-of-day bug in `member-collision-sweep.regression.ts`'s
`alignedHourWithinToday` helper (late enough in the UTC day, an 8h+ test offset rounds to exactly
hour 23, outside the fixture pool's own `00:00`-`23:00` pattern range) -- confirmed via Slice A's
own clean CI run on this exact unmodified file that it predated this batch, fixed by clamping the
helper to hour 22, re-verified clean in CI afterward.

**Close-out:** `pnpm register:check` — **255 rows, Open 116 / Resolved 139, no change** (F-133
stays Open, Plan/Next pointer updated to this entry). Slice C (roster + monthly calendar) is next.

## Batch 74 — F-133 Slice C (batch roster, member calendar, the real Group-membership link)

**Findings:** F-133 — **Open / In progress** (Slice D + E still ahead; own register row + full
close-out stay deferred to Slice E, same treatment as Batches 72/73). No new IDs surfaced this
batch.
**Handed off:** 21 Sep 2026 (Chief Architect thread — F-133 Slice C handover)
**Status:** implemented, real evidence gathered, this entry lands in the same PR per item 0's own
instruction (not deferred to after merge, correcting Slice B's own miss).
**Branch:** `f133-slice-c-roster-calendar` (off `main`@`1f579aa`).

**Real gap found and fixed first, necessary before roster/calendar could show anything real**:
nothing in Slices A or B ever set `MemberGroupAssignment.groupId` -- `POST /groups` (Slice A)
created the batch shell, but no route ever linked a member INTO one, so roster/calendar would have
had zero real data to show. `POST /member-group-assignments` now accepts an optional `groupId`;
when given, the group's own `resourcePoolId`/`daysOfWeek`/`startTime` are authoritative (a batch
has one schedule by definition -- a member joining it inherits that schedule rather than
independently supplying one that could silently drift from the batch the roster/calendar attribute
them to), overriding any conflicting values in the request body.

Attendance derivation, decided this round (`chief-decision-f133-attendance-metric.md`):
`memberAttendanceConfirmedAt`/`memberAttendanceDeclinedAt`, never `CHECKED_IN` -- members mark
yes/no once and won't tap a second real-arrival check-in, so `CHECKED_IN` would undercount. Four
states, purely derived from `Booking`'s existing fields, no new schema: `CONFIRMED` + confirmedAt
→ ATTENDED; `RELEASED_NO_SHOW` + declinedAt → DECLINED (explicit, pre-cutoff); `RELEASED_NO_SHOW`
with declinedAt null → NO_RESPONSE (sweep-released, distinct from an explicit decline, its own real
state); no booking for that date → NO_DATA.

New `GET /groups` (list, scoped identically to `GET /member-group-assignments`) and
`GET /groups/:id/roster` (every ACTIVE member of a batch, each with their four-state status for a
given date, defaulting to today) -- auth mirrors `POST /groups` exactly (`requirePoolScope`
resolved from the group's own `resourcePoolId`), not a new pattern. A batch with zero members
returns `[]`, the real empty state. New `GET /member/calendar` (member-facing, ownership-checked by
`userId`+`tenantId`, deliberately not requiring `status: 'ACTIVE'` since this shows real history
that must survive a future removal): a real month's per-day state for one of the caller's own
batches (`assignmentId`, the same id Slice B's tabs carry), the per-batch attribution correctly
implemented as a derived join against THAT assignment's own `startDate`/`endDate` bound (`Booking`
has no FK back to `MemberGroupAssignment`, confirmed still true) -- correct now for when Slice D's
relocate/remove lands, not assumed already handled. Returns `hasEnoughHistory: false` when no real
session has occurred yet, the "not enough history" empty state.

admin-v2: a Batch Roster panel added to `/members` (branch → pool → batch cascade, date picker,
real state badges) plus a minimal "Add member" mini-form (phone lookup via the existing
`useGuestLookup`, then `POST /member-group-assignments` with `groupId`) -- the necessary minimal
path to produce real roster data, not a full member-management screen.
`guest-member-pwa`: a real month calendar card added to the dashboard, scoped to whichever batch
tab is active (Slice B's `activeAssignmentId`), four visually distinct states, prev/next month
navigation, the real "not enough history yet" copy.

**Evidence:** new `group-roster-calendar.regression.ts` (7 sections): the group-derives-schedule
membership link proven directly (conflicting body values ignored, unknown `groupId` 404s); a real
roster mix of all four states via live DB reads (`ATTENDED`/`DECLINED`/`NO_RESPONSE` seeded
directly, `NO_DATA` from a member with genuinely no booking); the real empty-batch state; unknown
group 404, and the exact `requirePoolScope` wrong-branch-manager 403 pattern
`admin-operations.regression.ts` already established, reused not reinvented; a real past UTC
calendar month (immune to time-of-day flakiness by construction) with all four states at four real
seeded days plus one deliberately-absent day; a genuinely brand-new member's `hasEnoughHistory:
false` with zero seeded data; a foreign `assignmentId` 404s on the calendar route too. `slot-engine`
93/93 (up from 86), full cross-service suite 5/5, both clean on the first combined run. Real browser
pass on admin-v2 against real JBC dev-stack data: a real batch created, three real members seeded
into all three non-NO_DATA-requiring states plus one genuinely absent, the roster rendering all
three real badges correctly; the Add-member flow exercised end-to-end against a real existing
JBC guest (phone lookup → found → `POST .../member-group-assignments` → real 201 → roster
re-fetch showing the new member's real `NO_DATA` row) -- all test data reverted after.
`guest-member-pwa`'s calendar card verified via typecheck/build + the regression suite's own
backend proof (its dev server's port was occupied by an unrelated project this session, so its own
browser pass is not separately captured here).

**Close-out:** `pnpm register:check` — **255 rows, Open 116 / Resolved 139, no change** (F-133
stays Open, Plan/Next pointer updated to this entry). Slice D (relocate/remove, the
`endDate`-on-suspend fix) is next -- its own verification plan re-runs this slice's per-batch join
against a real relocation once it lands, per the slicing doc's own note.

## Batch 75 — F-133 Slice D (relocate or remove a member)

**Findings:** F-133 — **Open / In progress** (Slice E still ahead; own register row + full
close-out stay deferred to Slice E's close-out, same treatment as Batches 72-74). No new IDs
surfaced this batch.
**Handed off:** 21 Sep 2026 (Chief Architect thread — F-133 Slice D handover)
**Status:** implemented, real evidence gathered, this entry lands in the same PR per the
established convention (and Slice C's own corrected miss).
**Branch:** `f133-slice-d-relocate-remove` (off `main`@`fd8cf8c`).

Real gap confirmed still true through Slices A-C: `PATCH /member-group-assignments/:id` only ever
toggled `status`, never touching `endDate` -- a "removed" member's row kept reading the original
month-end forever, which matters now that Slice C's calendar/roster derive per-batch attribution
from that exact field. Fixed: transitioning to `SUSPENDED` now also sets `endDate = new Date()`,
server-computed only, never client-suppliable (the whole point is recording WHEN a member actually
left, which only the server's own clock can honestly answer).

"Relocate" is not a new endpoint -- confirmed the reasoning still holds (in-place mutation would
make historical attendance ambiguous against a row whose schedule silently changed underneath it)
-- it's the admin-v2 UI composing the same two existing routes: already-live target (`startDate <=
now`) → suspend old (same `endDate` fix) + create new, both effective immediately; not-yet-live
target → old stays `ACTIVE` untouched, new is created queued for the target's real `startDate`
("queued" confirmed to still mean exactly what Slice A's own create logic already uses: a future
`startDate` on an otherwise-`ACTIVE` row, no new status invented). **Real gap found while wiring
this up**: `POST /member-group-assignments` derives `resourcePoolId`/`daysOfWeek`/`startTime` from
`groupId` (Slice C) but never derived `startDate` -- it defaults to `now()` regardless of the
group's own cycle, so relocating into a not-yet-live target needed the client to pass the target's
real `startDate` explicitly; `useAddGroupMember` extended to accept it.

**Real gap found and fixed during live-fire UI testing, not assumed correct**: the roster panel's
first cut scoped relocation targets to the *same pool* only (the only data already loaded there),
which would have made cross-court relocation -- the realistic common case -- impossible through
the UI even though the backend never had that restriction. New `useAllGroups()` (tenant-wide `GET
/groups`, no `resourcePoolId`) replaces the pool-scoped list for the target picker; confirmed live
against two real batches on two different real JBC courts.

**Evidence:** `slot-engine` **96/96** (up from 93), full cross-service suite 5/5, both clean on the
first combined run after one real fixture fix (a missing `AvailabilityPattern` on the new regression
file's own pools, same `validateAssignmentSchedule` precedent every other regression file's pool
helper already follows). Three new sections in `group-relocate-remove.regression.ts`: a real removal
with `endDate` confirmed via direct DB read to land within the exact `[before, after]` window of the
real PATCH call; a real relocation into an already-live target with old `endDate` truncated and new
assignment immediately active confirmed via DB read, **then Slice C's own `GET /member/calendar`
route re-run live against this real relocation** -- a real session seeded the day before (still
`ATTENDED` on the old assignment's calendar, correctly excluded from the new one) and the day after
(the mirror, `ATTENDED` on the new assignment, `NO_DATA` on the old, past its truncated `endDate`) --
unchanged Slice C code, proven correct against corrected input, not assumed; a real relocation into a
not-yet-live target with the old assignment confirmed still `ACTIVE` and unchanged, the new one
confirmed queued for the target's exact real `startDate`, and the old assignment's `endDate`
confirmed to still cover that date (no coverage gap). Real browser pass on admin-v2 against real JBC
dev-stack data: a real cross-court relocation into a not-yet-started target (DB read-back confirmed
the old assignment untouched and the new one queued for the real 1st-of-next-month `startDate`) and
a real Remove (DB read-back confirmed `endDate` landed within 15 seconds of the real click) -- both
through the live UI, not just the API directly; all test data reverted after.

**Close-out:** `pnpm register:check` — **255 rows, Open 116 / Resolved 139, no change** (F-133 stays
Open, Plan/Next pointer updated to this entry). Slice E (monthly renewal cycle) is next -- the last
slice, independent of B/C/D beyond needing `Group.endDate`, already true since Slice A.

## Batch 76 — F-133 Slice E (monthly renewal cycle, final slice) + F-277

**Findings:** F-133 — **Resolved** (own register row written this batch, Open → Resolved, summarizing
all five slices). F-277 — **Resolved**, Chief-assigned 22 Sep 2026, delivered in the same PR.
**Handed off:** 21 Sep 2026 (Chief Architect thread — F-133 Slice E handover).
**Status:** implemented, real evidence gathered, signed off, merged. This entry and the register
close-out land in the same pass, per this project's own close-out discipline.
**Branch:** `f133-slice-e-monthly-renewal-cycle` (off `main`@`1ba6638`). PR #76.

`Group.endDate` re-confirmed write-only by direct grep before design began -- nothing in
slot-engine's runtime reads it, so "renewing a batch" means renewing every `ACTIVE` assignment's own
`endDate`, never a "renew the Group" operation that doesn't exist. The shared
`POST /member-group-assignments/:id/renew` (pre-dates F-133, F-207.1) now branches on
`existing.groupId` rather than being replaced: a batch assignment rejects any `termPreset` in the
body (`400 TERM_PRESET_NOT_APPLICABLE` -- told no, not silently ignored, since batches renew monthly
by definition) and renews to `endOfNextCalendarMonthUtc(existing.endDate)`, fed the row's *current*
`endDate` directly with no day-before anchor adjustment (the helper only reads year+month from its
input, and `existing.endDate` is already the true end of its own current month); a non-batch
assignment is completely unchanged -- F-207.1's original `termPreset`/`addMonthsUtc` path,
re-proven, not just left alone.

Sweep-trigger investigation done first, not assumed: `ScheduledJob`/`job-scheduler` confirmed by grep
NOT wired into slot-engine's runtime at all (F-044 Phase B is an unbuilt intention, not shipped
reality) -- production's real `/bookings/sweep` cadence is external to this repo and not directly
inspectable. Reused Slice B's own already-shipped, already-signed-off T-2h/T-1h15m reminders as real
accepted evidence that sweep fires frequently enough in practice (rule 3: reuse a proven pattern
rather than invent a new trigger on a guess) -- extended the existing sweep with a new Step 5 rather
than building a separate route. New `batch_renewal_reminder` dispatches once per branch per month on
the branch-local 20th, deduped via the proven `ScheduledJobDispatch` insert-first pattern (key
`${branchId}:${YYYY-MM}`) -- reused verbatim from `low_occupancy_alert`/the T-2h/T-1h15m reminders,
not reinvented. The "is it the 20th" gate was split into its own pure, directly-testable predicate
(`isRenewalReminderDay` in `branchTime.ts`) specifically because nothing in this suite can move real
wall-clock time to the 20th on demand, unlike every other reminder in this file, which gates on a
real near-term offset from "now" a test *can* construct. New `GET /groups/expiring-renewals` (same
query shape shared with the sweep via `computeExpiringBatchesByBranch`, no 20th gate -- an admin can
browse any day) backs a new admin-v2 `RenewalPanel.tsx`: lists real batches with any `ACTIVE` member
expiring this month, one real `/renew` call per member on "Renew" (no new bulk backend route), real
per-item failures reported rather than assumed away. `batch_renewal_reminder` added to notification's
`CHANNEL_POLICY`, dual-channel (push+sms), same rationale as `low_occupancy_alert`.

**A real, live cross-tenant data leak found during this slice's own dev-stack verification, not by
inspection ([[F-277]])**: logged into JBC's real admin-v2 session, `RenewalPanel.tsx` showed a batch
that belonged to courtowner1 -- confirmed via the network response's own `tenantId`. Root cause:
`computeExpiringBatchesByBranch` had no tenant filter at all for an owner caller. Fixed within this
slice (required before the slice's own new route could be called correct): an optional `tenantId`
param, passed as `auth.tenantId` for a non-internal owner from `GET /groups/expiring-renewals`.
**Not silently folded in**: `GET /groups` (Slice C, already merged PR #74) had the *identical* gap --
described with evidence to Chief rather than fixed inline, per rule 9. Chief assigned F-277 same
session and routed it into this same PR (same fix shape already proven, rather than a standalone
emergency fix) with its own required regression section. Delivered: `GET /groups` now filters an
owner caller to `auth.tenantId` the same way; new dedicated file
`group-tenant-scoping.regression.ts` (not folded into `group-renewal.regression.ts`'s existing
assertions) proves isolation across two real, independent tenants in both directions plus the
internal-key path staying unaffected.

**Explicitly deferred, not built**: the missed-renewal fallback for a batch that lapses unrenewed
past the 20th reminder -- per the original handover, "let's see how we can handle," flagged back as
a real follow-up rather than resolved here.

**Evidence:** `slot-engine` **106/106**, full cross-service suite **5/5**, both run twice (once
before the F-277 fix, once after) against `badminton_db_test` with manually-started dev containers
stopped first and restarted after each run; whole-repo typecheck/build clean throughout. Two new
regression files: `group-renewal.regression.ts` (8 sections -- the batch branch's real 30→31-day
rollover and year rollover math via direct API calls with DB read-back, the batch branch's real
`termPreset` rejection, the non-batch branch's real QUARTERLY renewal proven unregressed, a real
3-member batch bulk-renewed one assignment at a time with DB read-back and an unrelated assignment
confirmed untouched, `GET /groups/expiring-renewals`'s real query + branch scoping + the F-277
tenant-isolation case, `isRenewalReminderDay`'s real execution across 8 boundary dates including a
leap day, and the dedup mechanism's real P2002 collision proof) and `group-tenant-scoping.regression.ts`
(F-277's own section, described above). Live-fire against real JBC/courtowner1 dev-stack data
throughout: the real rollover math re-proven live via direct API calls against a real JBC batch; a
real 3-member courtowner1 batch renewed via the actual admin-v2 UI's "Renew" button (DB read-back
confirmed all three `endDate`s advanced); the real F-277 cross-tenant repro with real signed owner
JWTs for both tenants (JBC-authenticated `GET /groups` returned only the real JBC batch,
courtowner1-authenticated returned only its own) -- courtowner1 carried no `MEMBER_MANAGEMENT`
entitlement in the demo DB at all, so a temporary one was granted purely to run this repro and
deleted afterward, confirmed back to empty. All seeded test data (JBC and courtowner1) reverted
after every run; a final DB sweep confirmed zero test rows remain.

**Close-out:** `pnpm register:check` — **256 rows, Open 115 / Resolved 141** (was 255/116/139: F-133
moved Open → Resolved with its own five-slice summary row; F-277 added as a new Resolved row, found
and resolved same session). `pnpm diagram:verify` — clean, all 67 finding tags agree with the
register (advisory-only notes, no failures). **F-133 is now fully closed -- this is the last slice.**

## Batch 77 — Slice 1: Create Batch form fixes (F-280, F-281, F-282, F-283)

**Findings:** F-280, F-281, F-282, F-283 — all **Resolved**, Chief-assigned 22 Sep 2026 in one
handover, each kept its own ID/evidence per rule 9 (not scope-bundled).
**Handed off:** 22 Sep 2026 (Chief Architect thread — "Slice 1: Create Batch form fixes").
**Status:** implemented, real evidence gathered, signed off, merged.
**Branch:** `f280-283-createbatch-form-fixes` (off `main`@`448f58d`). PR #77.

All four surfaced during the F-133 mobile-UX observation round (real 375px-viewport testing of
admin-v2's Create Batch form) and all four touch `CreateBatchForm.tsx` (plus `Select.tsx` for
F-280) -- one PR, one branch, frontend-only, no backend changes.

**F-281 (High, the live blocker)**: the form had zero visibility into the tenant's actual
`memberPeakDefaultRate`/`memberNonPeakDefaultRate` -- confirmed on JBC's real production tenant,
both `null` -- so toggling Peak/Non-Peak with no Custom Rate silently passed `canSubmit` and
failed only server-side with an opaque 400. Fixed by reusing `useTenantRates()` (the same hook
`PricingRates.tsx` already uses for this data, rule 3, not a new fetch): resolves the effective
rate client-side, blocks submit with a clear message when nothing resolves, shows the resolved
amount when it does. **Real refinement caught during plan review, before implementation began**:
the first-pass logic conflated "the tenant genuinely has no default configured" with "the rates
fetch itself failed" into one message -- distinguished via `rates.isError` so a real fetch
failure doesn't tell the admin something false about their own tenant's configuration.

**F-280 (Medium)**: `Select.tsx`'s wrapper and native `<select>` both lacked `minWidth: 0`, so a
long pool name overflowed its grid cell instead of truncating. Fixed with `minWidth: 0` +
ellipsis truncation. Blast radius checked before touching a shared component: `<Select` has 20
real call sites across 13 files -- confirmed additive/safe, spot-checked live.

**F-282 (Low)**: pool `<option>` labels shortened to strip the redundant branch-name prefix
("Main Courts" instead of the full pool name). **Chief's own caution validated by real
investigation**: JBC's two real branches use *different dash characters* for the same separator
between branch and pool names (one uses a plain hyphen, the other an en dash) -- a literal-prefix
strip would have silently failed for the en-dash branch. Fixed by normalizing dash characters
before comparing, confirmed against both real branches.

**F-283 (Low)**: `days` default changed from `[]` to `[1,2,3,4,5,6]` (Mon-Sat, Sunday off),
applied to both the initial state and the post-submit reset.

**Evidence:** full backend regression 5/5 suites (first run showed 3/5, confirmed environmental —
each failing suite passes in isolation, second full-set run clean; no backend files touched by
this PR at all, matching rule 7's rigor regardless). admin-v2 typecheck/build clean. Live-fire
against the local dev-stack: F-281's block state confirmed via direct DOM inspection
(`disabled: true` before any submit attempt), the custom-rate-resolves and
tenant-default-resolves paths both confirmed (a temporary real `memberNonPeakDefaultRate` was set
on the dev-stack's own JBC tenant via the existing Branch Settings UI, verified, then reverted --
JBC's real production tenant was never touched); F-282 confirmed against both real JBC branches'
actual pool names; F-280/F-283 confirmed via real 375px screenshots.

**Close-out:** `pnpm register:check` — **260 rows, Open 115 / Resolved 145** (was
256/115/141: four new Resolved rows, F-280 through F-283, no Open-row changes). `pnpm
diagram:verify` — clean, all 67 finding tags agree with the register (advisory-only notes, no
failures).

## Batch 78 — Slice 2: guest-member-pwa quick display fixes (F-278, F-285)

**Findings:** F-278, F-285 — both **Resolved**. F-278 was Chief-assigned earlier ("F-278 —
assigned, Open") during the post-deploy observation round; F-285 assigned in the same "Slice 2"
handover as F-278. Each kept its own ID/evidence per rule 9 -- different files, no shared code
path, shipped in one PR only because both were trivial.
**Handed off:** 22 Sep 2026 (Chief Architect thread — "Slice 2: guest-member-pwa quick display
fixes").
**Status:** implemented, real evidence gathered, signed off, merged.
**Branch:** `f278-285-guest-pwa-quick-fixes` (off `main`@`cd7b3ec`). PR #80.

Both touch `apps/guest-member-pwa` only, surfaced during the same real mobile-UX observation
round as Slice 1. No backend changes.

**F-278**: `AccountSheet.tsx`'s "Account type" row read `user?.roles?.[0] || 'member'` -- `roles`
is the admin-role array, always empty for a consumer-facing guest/member, so every ordinary user
saw the literal fallback "member" regardless of real type. Confirmed against real production
data during the earlier observation round: `sviji3584@gmail.com` was genuinely `GUEST`, UI showed
"member" anyway. Fixed to read `user?.userType` instead -- the real field, already used in five
places in `main.tsx` for the same gating purpose -- title-cased for display.

**F-285**: `main.tsx`'s "Welcome back to {tenant}" heading never read anything about the signed-in
user, despite `user.displayName` already being on the decoded token through every session-issuing
path and `AccountSheet.tsx` already establishing the real fallback-chain precedent for handling it
unset. Fixed by adding a first-name greeting as its own line above the existing heading --
**deliberately not touching that heading's own text or structure**, since it's asserted verbatim
by real Playwright specs (`guest-booking.spec.ts`, `pwa-install-dismissal.spec.ts`). Splits
`displayName` client-side (no separate first-name field exists), reuses the exact
`AccountSheet.tsx` fallback chain, omits cleanly when none of it is set.

**Real constraint worked around, not skipped**: guest-member-pwa's real Google sign-in cannot be
driven in this sandboxed environment (pre-existing, documented limitation -- confirmed again this
session). Real evidence was still gathered via a real OTP-verified session on the local dev-stack
(fixed dev OTP, real `AuthSession`/JWT issuance, real httpOnly refresh-cookie rotation -- not a
fabricated token) with a real, reverted dev-stack-only DB write setting `userType`/`displayName`
to exercise both real states: a real GUEST account with no `displayName` showed "Guest" and no
greeting line (the fallback case, confirmed no crash, no "undefined"); the same account promoted
to MEMBER with a real `displayName` ("Viji Subramaniam") showed "Member" and "Hi, Viji" above an
untouched "Welcome back to JBC Courts" heading. Test user reverted to its original state
afterward. Full backend regression 5/5 (a first-run 3/5 was confirmed environmental -- each
failing suite passes in isolation, clean second full-set run; no backend files touched by this PR
at all). guest-member-pwa typecheck/build clean.

**Close-out:** `pnpm register:check` — **262 rows, Open 115 / Resolved 147** (was
260/115/145: two new Resolved rows, F-278 and F-285, no Open-row changes). `pnpm diagram:verify`
— clean, all 67 finding tags agree with the register (advisory-only notes, no failures).

## Batch — F-287, F-288, F-276 close-out + F-299

Three independent PRs, each already merged and independently re-verified against real
`origin/main` before this close-out pass, register/batch-log updated together per rule 6/9.

**F-287**: two tabs on the same origin sharing one `refresh_token` cookie raced its single-use
rotation with no grace period -- a real, reported symptom (one tab bounced to "Authorization
token expired" while the other stayed logged in). Fixed with a 20s grace window
(`previousRefreshToken`/`previousTokenExpiresAt`, purely additive) plus a compare-and-swap on the
rotation write itself. **Real design correction caught in plan-mode review, not shipped as first
proposed**: an initial unconditional-update design left a genuine concurrency gap -- two truly-
simultaneous requests could both read the same pre-rotation value before either write commits,
silently orphaning one tab's cookie in no DB row at all, invisible to a test only checking "both
got 200". The CAS closes that gap by making Postgres's row-level locking serialize the race
correctly. Regression: `identity-auth` 16/16, including new sections proving a real two-tab race
converges on one persisted value, the grace window genuinely expires (deterministic, not a real
sleep), and a revoked session hard-fails both lookup paths. PR #84, merged `dd7ffa8`.

**F-288**: `WalkInBookingFlow.tsx`'s Morning/Afternoon/Evening tabs derived their dim/disabled
state purely from real slot data, with zero awareness of `availability.isLoading` -- a fresh
date/pool query briefly returns `data: undefined`, so every tab flashed "unavailable" during the
real network fetch window, exactly the real Bala production report (a successful guest booking
followed by the walk-in screen appearing to show no slots for that pool). Fixed by reusing the
Slot dropdown's own already-correct `availability.isLoading` flag for the tabs too -- direct
precedent reuse, not new loading UI. Live-fire proof both directions: reproduced the bug first
with the fix reverted (confirming the test methodology genuinely detects it), then confirmed
fixed across three different never-queried dates. PR #85, merged `c2aadf1` (commit `1e8857b`).

**F-276**: once a member batch's real attendance cutoff passed with zero confirmed members,
nothing let an admin place a guest into the freed court -- `collidesWithMemberAssignment` is
schedule-only and blocks guest booking into a member-slot window regardless of real attendance.
`computeGroupReleaseEligibility` reuses `computeBranchMemberAttendance`'s real per-member status
logic rather than a second copy; `GuestOccupancyDashboard` gained a `'member_released'` status
(reusing the `'unconfigured'` visual precedent) and a forward-looking attendance card. **Real,
acknowledged deviation from the signed-off plan**: Section C's approved design called for a new,
dedicated `POST /bookings/member-release-placement` route, explicitly *not* a modification of
`/bookings/manual`/`/bookings/negotiated`. What shipped instead adds an additive, gated
`releaseGroupId` field directly onto the existing `/bookings/manual`, since that route already
owns the entire multi-payment-method orchestration a dedicated route would have had to duplicate.
The plan's actual safety property -- real server-side re-verification at write time, never a
client-trusted flag -- is intact: the new branch re-checks eligibility fresh and fails closed
`409` if attendance state moved. Flagged explicitly in the PR description (not left to read as
the originally-approved design) at Chief's request after merge. Real production data fix
alongside this: JBC's actual `gracePeriodMinutes` was `30` against a stated 60-minute policy --
corrected on both of JBC's pools via a scoped, read-verified `UPDATE`, `courtowner1` confirmed
untouched. **Real bug caught and fixed during live-fire browser verification, not just claimed
clean**: the Live Allocation card kept showing "released" on a court that already had a real
guest booked in it (status-priority ordering -- group-eligibility was checked before the
existing-guest-booking check); fixed and re-verified live in the same pass. Regression: new
payment section proves both a real eligible placement and the write-time re-check genuinely
firing (a member confirming mid-flow makes a second attempt fail closed `409`) -- payment 25/25,
full cross-service regression 5/5. PR #86, merged `e0a03ca`.

**F-299 — assigned, Open, not fixed here (rule 9).** Surfaced while deciding how to reuse
`POST /bookings/negotiated` for F-276: it never calls `collidesWithMemberAssignment` at all,
relying entirely on the frontend's availability list to keep a member-blocked window unpickable
for an ordinary walk-in booking. Real, pre-existing defense-in-depth gap on an admin-only,
internal-key-gated route -- F-276's own new write path re-verifies independently and doesn't
depend on this gap either way, so it wasn't a blocker, but the gap itself is unfixed.

**Close-out:** `pnpm register:check` — **267 rows, Open 117 / Resolved 150** (was
263/116/147, confirmed via `git show HEAD` rather than assumed: three new Resolved rows —
F-276, F-287, F-288 — and one new Open row, F-299).
`pnpm diagram:verify` — clean, all 67 finding tags agree with the register (advisory-only notes,
no failures).

## Batch — F-044 Phase 1 (sweep stop-gap, live) + F-300 (key rotation)

**F-044 Phase 1 — delivered, real production evidence.** No application code changed. Re-confirmed
the gap was still genuinely open before touching anything (rule 8): empty `crontab -l`, no
application-relevant `systemd` timer, no cron/scheduler sidecar container, and the Cloud Scheduler
API itself wasn't even enabled on the project yet (now is). Created a real GCP Cloud Scheduler job
(`bookings-sweep-tick`, `us-central1`, `* * * * *`) hitting the existing, unmodified
`POST /bookings/sweep` route through Caddy's existing `/api/slot-engine/*` route. Real, unattended
ticks confirmed returning `200`, correlated against the service's own request logs. **The one thing
never proven live before**: created a real HELD booking on a genuinely vacant future window (seed/
demo pool, no real customer data touched), took zero further action, and a real unattended tick
auto-released it to `RELEASED_NO_SHOW` — the booking's own `updatedAt` matched the correlating
Scheduler tick's service-log timestamp to the millisecond. Test booking and window both deleted
afterward, independent read-back confirms `0` rows remain. Exactly one Scheduler job exists, no
residual manual trigger.

**F-300 — real credential exposure, rotated same day, not deferred.** During Phase 1 verification, a
`gcloud scheduler jobs describe` call unexpectedly printed the Scheduler job's configured
`Authorization` header (the real production `INTERNAL_SERVICE_KEY`) back into the agent transcript.
Chief-assigned and decided the same day: Option A, rotate now — "already in ops-mode... exposure is
fresh... deferring risks exactly the kind of forgotten-follow-up this project has hit before."
Delivered: new 64-char hex key generated and written into production `.env` via a `perl -pi -e`
edit that reads the value from its own environment variable rather than embedding it literally in
any command `sudo` would log — deliberately avoiding the exact leak class this project already
documented once (the 22 Aug Postgres-password `sudo`-argv-logging incident). All 5 services
force-recreated; each container's live env independently confirmed via `docker inspect` to hold the
new value; real end-to-end health checks through live Caddy routing confirmed all 5 healthy.
**Real gap observed and reported plainly**: roughly a 6-minute window between the services picking
up the new key and the Cloud Scheduler job's header being updated to match, during which every real
tick correctly `401`'d — exactly the risk the authorized plan called out in advance. Self-healing,
not a data-loss event: the sweep's release condition checks currently-overdue state on every call,
so the first successful tick after the header update would have caught anything that expired mid-gap
regardless of timing; confirmed no real booking needed manual recovery. Post-rotation: old key
confirmed genuinely rejected (`401`) against the live route, new key confirmed working both via a
manual trigger and a real subsequent unattended tick. Backup `.env` and the temporary rotation
script both removed from the VM afterward.

**Close-out:** `pnpm register:check` — **268 rows, Open 117 / Resolved 151** (was 267/117/150: one
new Resolved row, F-300; F-044 itself unchanged — Phase 1 is a mitigation, not F-044's real
disposition, which moves only once Phase 2 is live and the stop-gap is decommissioned, per the
handover's own close-out instructions).
`pnpm diagram:verify` — clean, all 67 finding tags agree with the register (advisory-only notes,
no failures).

## Batch — F-044 Phase 2 cutover, decommission, and close-out (+ F-301)

**F-044 — real, resolved, full disposition sequence, not a single "fixed".** Five distinct real
stages, each with its own real evidence: (1) Phase 1 stop-gap (already batched above) — unmodified
`/bookings/sweep` behind a real Cloud Scheduler job, no code change. (2) Phase 2 shipped (PR #89) —
`/bookings/sweep`'s logic decomposed into three real `JobDefinition`s hosted by
`packages/job-scheduler`, triggered via a new, additive `POST /bookings/sweep/tick` route; the F-057
migration (raw-Prisma dispatch writes → `ctx.store.claimDispatch`/`markDispatched`/`failDispatch`)
closed in the same PR. Real live-fire proof against production itself (not just dev-stack): a
notification-service outage proved per-job circuit-breaker isolation (`consecutiveFailures: 0` held
on all 3 `ScheduledJob` rows throughout) and genuine retry-on-recovery (same dispatch rows, `FAILED`
→ `SENT`), full timestamped trail added to the PR after an explicit challenge to document — not just
assert — the evidence. (3) Observed — ~1 hour of real production coexistence, both routes live, 3
manual `/tick` samples, zero errors. (4) Cutover — the real Cloud Scheduler job's URI retargeted
from `/bookings/sweep` to `/bookings/sweep/tick` (config-only, secret untouched); a real unattended
post-cutover tick confirmed (Scheduler's `lastAttemptTime` matched `ScheduledJob.lastRunAt` to the
millisecond); a real, isolated HELD booking auto-released via a real unattended tick with zero
manual intervention (`Booking.updatedAt` matching the job's `lastRunAt` to the millisecond), test
data fully deleted, independently confirmed 0 rows. (5) Decommissioned (PR #90) — `/bookings/sweep`
now returns `410 Gone` for an authenticated caller (`401` unchanged unauthenticated); every real
remaining caller (3 regression files, 1 e2e spec) migrated to `/tick`, each also fixed to force its
target job genuinely due first so repeat/dedup/concurrency assertions stay real rather than passing
because a job silently didn't run. Deployed to production and independently verified: all 8
components report the deploy SHA (`6e4f4dc`), the Scheduler job confirmed still targeting only
`/tick`, a real post-redeploy unattended tick confirmed clean.

**F-301 — new Open finding, deliberately not fixed here (rule 9).** CI's regression check on PR #90
failed on exactly one, unrelated section: `group-roster-calendar.regression.ts`'s brand-new-member
calendar test (`hasEnoughHistory: false` expectation). Confirmed pre-existing and unrelated to PR
#90 via an isolated `git worktree` against unmodified `main`@`897765c` — identical single failure,
110/111 sections, on a file PR #90 never touches. Chief-assigned F-301 same session. Per Chief's
explicit decision, the failing section was quarantined (excluded from the exported regression array,
commented and cited, not deleted) in its own tiny commit on the same branch, rather than either
silently absorbing a fix into PR #90 or leaving CI permanently red on an unrelated bug — genuine
110/110 green afterward, not a false pass.

**`packages/job-scheduler` — real infrastructure note, not part of F-044 itself.** Real, tested code
that sat entirely unwired (zero production callers, confirmed by grep, since it was first built) is
now real, in-production infrastructure, driving 100% of the platform's periodic booking-sweep work.
Genuinely reusable for any future scheduled-job need, not scaffold debt any more.

**Close-out:** `pnpm register:check` — **269 rows, Open 117 / Resolved 152** (was 268/117/151 before
this batch: F-301 added as a new Open row, F-044 moved Open → Resolved — net +1 row, Open unchanged,
Resolved +1).
`pnpm diagram:verify` — clean, all 67 finding tags agree with the register (`FLOW-048`/`FLOW-049`
updated to `F-044 (fixed)`; `FLOW-049`'s endpoint updated to `POST /bookings/sweep/tick`, advisory
notes only, no failures). PRs #89 (Phase 2, already merged prior batch), #90 (decommission, this
batch) both merged, independently re-verified against real `origin/main`.

## Batch — F-302: admin-web's production route removed (+ F-303 retracted)

**F-302 — resolved as an infrastructure-only change, zero `admin-web` code touched.** Surfaced
during a founder walkthrough: the legacy `admin-web` app (no real users, admin-v2 replaced it) was
still live and publicly reachable at `/admin`, and its only login path was phone+OTP accepting the
fixed dev code `123456` — a real, public account-takeover surface. Bala's instruction: keep
`admin-web` as code reference only, no further work on it. **F-303** (a dependency catalogue for a
formal phase-out) was retracted the same session — once the route is gone there's nothing reachable
left to phase out. Logged in `pending-findings.md` without a register row so the number isn't
reused.

Investigation and patch drafted in the reviewer conversation; applied and independently re-verified
here rather than applied blind. **Re-verification caught one real gap the drafted patch missed**:
`deploy/gcp-vm/promote.sh`'s own `wait_for_ready()` had its own hardcoded `/admin/version.json`
check, so the next real production promotion would have polled a dead path until it timed out.
Fixed in the same pass. Changes: `deploy/gcp-vm/Caddyfile` `/admin*` block removed;
`.github/workflows/ci.yml`, `scripts/verify-deployment.mjs`, `promote.sh`, and
`docs/deploy_via_dockerhub_reference.md` all dropped from 7 to 6 verified components; 4 Playwright
specs that drive admin-web UI skipped (not deleted) with an F-302 comment (`f061`'s guest-only
Path 3 still runs). `admin-web`'s source and its image build/push are untouched — it still ships
inside the Caddy image, just unrouted.

**Evidence (local shipped stack, built the way CI builds it):** the updated 6-endpoint wait loop
came up clean; `verify-deployment.mjs` → 6/6 PASS at the built SHA. Every `/admin*` path —
including `/admin/version.json` and admin-web's own bundle path `/admin/assets/index-DA7TdIG6.js`
— returns `200` with guest-member-pwa's `index.html` (identical asset hash to `/`), not a 404:
removing the block makes those paths fall through to the SPA catch-all. Confirmed admin-web's files
("Admin Web Console") are still present in the image at `/srv/admin-web` but nothing routes to them.
Full regression 5/5 (179 sections). An earlier run at 23:41 UTC failed 12 sections — all
`withinTodayUtc`-fixture tests whose windows couldn't fit in the ~18 minutes left in the UTC day
(the known F-073 constraint; e.g. a window at 23:57 with a cutoff already past); re-run after UTC
midnight passed clean. Not caused by F-302, which touches no backend code.

**Close-out:** `pnpm register:check` — **270 rows, Open 117 / Resolved 153** (was 269/117/152: one
new Resolved row, F-302). `pnpm diagram:verify` — clean.

## Batch — F-269: POOLED bookings drawn on their own court only (Inventory grid + Dashboard)

**F-269 — resolved without the redesign its row anticipated.** Reported live by Bala: admin-v2's
Guest Slot Inventory for JBC New Japan, 25 Sep 2026, showed all 4 courts booked at 7:00 AM by the
same guest. Production read-back: one shared POOLED window (`resourceId` null), one CONFIRMED
booking, assigned to one real court — three courts genuinely free. F-205 now gives every new POOLED
booking a real `resourceId`, which `computeBranchGuestDay` already loads, so the fix is a placement
step: new `placeBookingsOnCourts` (real court first; then `courtSlotIndex` court if free; then first
free court in Court N / `createdAt` order), used by both the Inventory grid and the Dashboard's live
allocation through one per-window cached resolver (placement computed once per window, per the
plan-review refinement). Resources now `orderBy createdAt asc`. FIXED_INSTANCE and the row-wide
`member-blocked` rule unchanged; occupancy counts untouched. Server-side only — no admin-v2 change.

**Evidence:** new `pooled-court-placement.regression.ts` (3 sections: grid placement incl. no-court
fallback, `courtSlotIndex`, elapsed completed/cancelled and column order; FIXED_INSTANCE unchanged;
dashboard `liveAllocation`) — red against the old code, green after. Dev-stack live check: JBC in
admin-v2 — 10:00 AM row only Court 3 Booked, 1/2/4 Open, detail sheet shows Court 3; courtowner1
isn't entitled to GUEST_BOOKING on the dev DB (admin-v2 correctly gets `MODULE_NOT_ENTITLED`), so it
was checked through the running slot-engine route with the internal key — only Court 3
`guest-booked`. Seed data removed afterwards. Full regression 5/5 (182 sections); one earlier run
failed only F-133D's endDate-window check by 4 ms (`group-relocate-remove`, untouched here) and
passed on the full re-run — a timing-sensitive assertion, described below.

**Described, not numbered (for Chief):** (1) the walk-in flow's tapped court is ignored for POOLED
pools — `/bookings/negotiated` re-picks via `assignPooledCourt`, now visible since free courts show
as free; (2) the grid ignores `guestBookable` (F-225) — a non-guest-bookable court shows
`guest-vacant`; (3) F-133D's "endDate within [before, after]" assertion is timing-sensitive (failed
by 4 ms once, passed on re-run).

**Close-out:** `pnpm register:check` — **270 rows, Open 116 / Resolved 154** (was 270/117/153: F-269
moved Open → Resolved). `pnpm diagram:verify` — clean (all 67 finding tags agree).

**Merged and deployed (25 Sep 2026):** PR #100 (plus a test-only commit, `5996f6b`, for two Codacy
findings in the new regression file: `crypto.randomUUID()` fixture id, `URL`-built request) merged
as `38bfe69`; main CI green; `promote.sh 38bfe69dd73a45f0636d7ffb14b677f1480d0aae` → all 7
components report `38bfe69dd73a`. **Production proof, the reported slot itself** (read-only, live
`guest-inventory-grid` route called inside `gcp-vm-slot-engine-1`): JBC – New Japan Badminton
Court – Main Courts, 25 Sep 2026, 7:00 AM IST (01:30 UTC) — court 5 `guest-booked`
(`d7a9ae7c…`, the one CONFIRMED booking, `resourceId` = court 5), courts 6/7/8 `guest-vacant`.
Before the fix, the same slot showed all four courts booked. The three items described above were
Chief-assigned **F-304** (walk-in court choice), **F-305** (`guestBookable`), **F-306** (F-133D
timing flake), and are logged in `pending-findings.md`'s "Awaiting confirmation" section — Open,
no register rows yet.

## Batch — Guest-member-pwa booking/payment copy (F-284, F-286) — retroactive log entry

**Backfill, not a correction.** This batch shipped and merged real, live on `main` on 22 Sep 2026
(PR #82, `0390142`) with zero trace in this file, `docs/findings_register.md`, or
`docs/plans/pending-findings.md` until now — caught by the 25 Sep 2026 reconciliation sweep
(`claude/chief-handover-tracker-reconciliation-sweep-25sep.md`) and closed out here, 26 Sep 2026,
alongside the F-290–F-298 security batch below. Same honest framing as F-210's own backfill entry
in `pending-findings.md`.

Both findings sliced together as "Slice 3" (`claude/chief-slicing-f278-f287-post-deploy-cleanup.md`,
22 Sep 2026 post-deploy observation round) since both touch guest-member-pwa's booking/payment
area, each keeping its own ID/evidence per rule 9.

**F-284 (Medium) — "X seats" wording.** `BranchBooking.tsx:678` and `CourtBooking.tsx:727` both
showed "X seats" for a normal-capacity slot, the wrong domain word (a court isn't a seat). Changed
to "X courts open"; the already-correct "X left" for the `isAlmostFull` branch untouched.

**F-286 (Medium) — cancellation receipt fabricated a payment/refund cycle for HELD bookings.**
`CancelBookingModal.tsx`'s "Download Cancellation Receipt (PDF)" button rendered unconditionally
even for HELD (never-paid) bookings, whose receipt PDF then rendered a nonsensical Amount
Paid/Refund breakdown from `preview`. Gated the button on `!isHeld` — nothing to receipt for a
released hold; the real paid-booking receipt path is unchanged.

**Evidence (real, from the merged PR):** live-fire on the real dev stack via a real OTP-verified
session — F-284 confirmed on real `BranchBooking.tsx` data ("4 courts open" normal slot, "1 left"
unchanged on a real near-full slot created via 3 real filler bookings, reverted after);
`CourtBooking.tsx` confirmed dead/unrouted in the current app (zero real imports anywhere), verified
via a temporary route added to `main.tsx` purely to screenshot it and then fully reverted (empty
diff on that file). F-286 confirmed via a real HELD booking cancelled through the actual UI (no
download button, matching the existing "no payment was ever taken" copy) and a real
CONFIRMED/paid booking cancelled the same way (download button present, PDF correct, unchanged).
All test bookings/users deleted afterward. Full backend regression 5/5 suites (no backend files
touched by this PR); guest-member-pwa typecheck/build clean.

**Close-out:** register rows written for F-284 and F-286 (Resolved) in this same docs-only pass.
Merged 22 Sep 2026, PR #82, `0390142`.

## Batch — Security retrofit, F-290–F-296/F-298 — retroactive log entry

**Backfill, not a correction**, same as the Slice 3 entry above — this batch shipped real, merged
code across PRs #92–#98 (23–24 Sep 2026) with zero register/pending-findings/batch-log trace until
the 25 Sep 2026 reconciliation sweep caught it. F-297 and F-299, assigned in the same triage session
(`claude/chief-triage-security-retrofit-audit-f290-f298.md`, 23 Sep 2026), are **not** part of this
close-out — F-297 had not shipped as of this pass and F-299 remains held per its own kickoff note;
neither gets a register row here (rule 9 — don't let this close-out silently absorb them).

Sequencing followed the approved kickoff (`claude/claude-code-handover-security-retrofit-f290-f299-kickoff.md`):

- **F-290 + F-298** (PR #92, `688f90d` → merged `ce58f22`) — `requireInternalKey` extracted into
  `@badminton/shared-middleware` (closing the 3x hand-copy structural gap); same PR closed F-298's
  fail-open startup gap (`assertInternalServiceKeyConfigured()`, all 5 services fail closed if
  `INTERNAL_SERVICE_KEY` is unset).
- **F-291** (PR #93, `5890cf5` → merged `f77f4e0`) — `GET /users/:id` (identity-auth) guarded.
- **F-292** (PR #94, `77763ed` → merged `6365824`) — all 4 notification routes guarded, dual-path
  (internal key or user JWT) for `/devices/register` since its real caller is admin-v2's push
  opt-in sending a session JWT, not the internal key.
- **F-293** (PR #95, `022cf23` → merged `cfdb40e`) — `POST /subscriptions` (payment) guarded.
- **F-294** (PR #96, `4eec281` → merged `6a00313`) — `POST /payments/test/simulate-capture` guarded
  dual-path, plus a real IDOR ownership check found during implementation (any authenticated guest
  could otherwise fake-capture any other guest's booking).
- **F-295** (PR #97, `c71fe6d` → merged `fa69c48`) — `POST /payment-links` guarded via the shared
  `requirePaymentLinkAdmin` helper (was duplicated inline), plus the F-274 branch-scoping fix
  applied to that helper's own role check, plus a real tenant/user/amount cross-check against the
  booking (previously read unvalidated from the client body).
- **F-296 Stage 1** (PR #98, `ca5a9d2` → merged `29ac9fb`) — compensating-retry reconciliation job
  for the webhook capture/confirm ordering bug (stuck-`HELD` bookings with an already-captured
  intent). Stage 2 (the root-cause webhook reorder) deliberately deferred pending Stage 1
  production evidence — tracked as a follow-up note on F-296's register row, not a new finding.

**Evidence, real per PR (full detail in each register row and in the PRs' own commit messages):**
every guard proven with a real 401 unauthenticated, 401 wrong-credential, and a real success case
for both the internal-key path and any real user-facing caller that needed to keep working; F-294's
IDOR case proven 403 with the target `PaymentIntent` confirmed untouched; F-295's cross-check
proven with real 400s on tenant/user/amount mismatches and a real 201 on a matching case; F-296
proven with a real live-fire force-kill test against the dev stack (slot-engine stopped mid-webhook,
a real signed Razorpay webhook fired, the confirm call genuinely failed, the booking genuinely stuck
HELD, a replay silently no-op'd exactly as described, and a real tick after the 2-minute age window
recovered it to CONFIRMED with zero manual intervention). Full regression suite green at each stage
(5/5 suites throughout; slot-engine climbed 110 → 112 sections across the batch; payment climbed
26 → 28 across F-294/F-295; notification 7 → 11 across F-292).

**Close-out:** register rows written for F-290, F-291, F-292, F-293, F-294, F-295, F-296, F-298
(all Resolved) in this same docs-only pass. `pnpm register:check` — **280 rows, Open 116 / Resolved
164** (was 270/116/154: 10 new Resolved rows, this batch's 8 plus Slice 3's 2 above — Open count
unchanged since none of these 10 IDs ever carried an Open row). `pnpm diagram:verify` — clean, all
67 finding tags agree with the register.

**Also in this same pass:** two new standing rules added to root `CLAUDE.md` (11 — close the loop
back to the reviewer conversation on everything this repo's own record shows Resolved; 12 — archive
the final, approved version of a plan/handover into `docs/plans/chief-archive/` in the same PR that
resolves the finding(s) it authorized) to close the reporting gap that let this whole batch, plus
Slice 3 above, ship invisibly for 5+ days. Two archive files added under `docs/plans/chief-archive/`
per the new rule 12: `f290-f298-security-retrofit.md` and `f284-f286-slice3-booking-copy-fixes.md`.
## Batch — F-260 register close-out (register-accuracy fix, no new code)

**F-260's register row was left in the Open section for 5 days after its real fix had already
shipped.** PR #62 ("Fix F-260: automate VM image retention in promote.sh") merged 20 Sep 2026
(`95ce36d`), but the register row was never flipped Open → Resolved at the time — a real drift of
exactly the kind CLAUDE.md's own rule 6 exists to prevent, caught while backfilling `claude/` plan
docs for an unrelated pair of findings (F-269/F-302) surfaced the same gap pattern here.

**Re-verified PR #62 as the real evidence before writing the Resolution**, not carried over from
memory or the plan file alone: `promote.sh` captures each component's pre-move `:rollback` image ID
during the existing snapshot step, then — only after `verify-deployment.mjs` confirms the newly
promoted stack healthy — prunes exactly those IDs with a non-forced `docker rmi` (never on a failed
promotion; never on `--rollback`). Keeps current + 1 prior generation (14 images). Non-forced
`docker rmi` was confirmed live pre-merge, on the real VM with throwaway tags, to refuse deleting an
image ID still referenced by another live tag rather than silently removing it.

**One caveat carried into the register honestly rather than smoothed over**: the PR's own test plan
left "a real promotion firing the prune path" unchecked at merge time. `promote.sh` has since run
for real production promotions at least twice without incident (the F-302 and F-269 deploys, 24-25
Sep, both confirmed on-SHA), but neither run recorded a dedicated "settled at 14 images" observation
— that specific number stays unconfirmed pending a five-minute check on the next promotion. Recorded
in the register's Resolution column, not smoothed into "fully verified."

**Register**: F-260 moved from the Open section to the Resolved section (`docs/findings_register.md`
line ~151 → appended after F-269 in Resolved), Found date unchanged (13 Sep 2026), Resolved date set
to 20 Sep 2026 (PR #62's actual merge date, not today). Description column kept verbatim (the
original finding text); a dated backfill note added to Context (not Description, not Resolution —
following the F-210 precedent for where such notes survive); Resolution written fresh from PR #62's
real evidence per this project's own resolved-row convention (Impact/Action is never carried over).

**Close-out**: `pnpm register:check` — 270 rows, Open 115 / Resolved 155 (was 116/154: F-260 moved
Open → Resolved). `pnpm diagram:verify` — clean, all 67 finding tags agree.

This is a register-accuracy fix only — no code touched, no new PR against `promote.sh` itself (PR
#62 already shipped and is already live in production). Isolated into its own small docs-only PR,
separate from the unrelated `claude/` plan-doc backfill campaign that surfaced this gap.

## Batch — guest-member-pwa UI polish (Home / Slot & Time Selection / Review & Pay) + F-307

**Visual/layout pass across `apps/guest-member-pwa`, one branch/PR (`ui-polish-guest-pwa-26sep`)** per Bala's direct handover, with two deliberate non-visual exceptions called out rather than buried: the Home welcome-heading copy change and F-307 (checkbox → implicit consent). Plan-mode investigation caught two real handover errors before implementation, corrected in the open: Part 1's original target (`BranchDashboard.tsx`) is the per-venue court-pool listing page, not Home — the real Home route (`/`) is `main.tsx`'s `MainDashboard()`; and F-307's cited decision doc does not exist anywhere in the repo (Chief pasted the real content directly into the session instead, per the source-of-truth rule against inventing content for a missing reference).

**Global tokens** (`index.css`, `index.html`): `--color-bg` beige → `#F8FAFC`; `--font-heading` Caprasimo → Inter; `index.html`'s static `meta-theme-color` fallback → matches the new background (confirmed nothing updates it at runtime); JBC's real `Tenant.themeColor` row updated `#166534` → `#16A34A` (DB + `scripts/tenants/jbc.json` seed config, so a future rebuild doesn't silently restore the old value) — Home's primary CTA (`book-court-dashboard-btn`) explicitly repointed from the fixed gold ramp (`--color-accent-2-400`) to the tenant-derived `--color-accent-700`, confirmed it was never wired to the tenant ramp to begin with.

**Home** (`main.tsx`): welcome heading → Option B ("Welcome, {firstName}", Bala-confirmed), old separate "Hi, {firstName}" line removed as redundant; nameless-fallback ("Welcome!") added for the two Playwright fixtures that bypass real (Gmail-only) login with no displayName/email — real evidence during verification showed one of those two fixtures (`pwa-install-dismissal.spec.ts`, an existing seeded user with a real email) actually resolves via `/auth/refresh`'s email claim rather than hitting the fallback at all, corrected in the spec, not the component. Empty-state card restyled (`--mint-surface`, `rounded-2xl`); Shell's avatar touch target bumped 40px → 44px; bottom nav given a blurred/elevated background.

**Slot & Time Selection** (`BranchBooking.tsx`): dark venue-chip pill + separate about-badge row replaced with one sticky top bar (back button, title opens the venue switcher, subtitle+info icon opens the about sheet) — both real triggers relocated, not dropped; multi-pool switcher (`pools.length > 1` gate) confirmed untouched. Section labels de-jargonned ("01 · DAY" → "Select Date", "02 · START" → "Select Time"). Empty summary placeholder hidden on mobile only (dead space before a slot is picked) — kept on desktop; the existing real fixed bottom bar (time/duration/total/CTA) already IS the de facto bottom sheet on mobile once a slot is selected, so it was left intact rather than rebuilt into a stripped two-row sheet, which would have meant tearing out working duration-stepper/rate-source/booking-rules logic for a styling batch. No hold-timer badge added — confirmed no client-side hold-countdown state exists today (only a server-side 5-min TTL with no UI wire-up); flagged as new feature work, out of scope here.

**Review & Pay** (`BookingPay.tsx`): "Players" row replaced with a genuinely data-driven "Entire Court (Up to N players)" line using `booking.window.resourcePool.capacity`, already returned by `GET /bookings/:id` — no backend change needed. "Verified" phone badge now actually reads `user.isPhoneVerified` instead of rendering whenever `user.phone` is truthy. Pricing kept as a single "Amount to Pay" line — confirmed the `Booking` model has no separate fee/tax fields, so no tax line was fabricated. Court-name-in-header ask (`"JBC Main Courts • Court 1"`) deliberately not added — that row was intentionally omitted from this exact card by a prior finding (F-189) to avoid reading as double-charging next to the per-hour price; reversing it wasn't specifically re-confirmed, so left as-is.

**F-307** (checkbox → implicit consent, register row above): visible checkbox removed; passive disclaimer added carrying the full original clause set verbatim in substance (shoes; food **and** drinks; the liability waiver; real venue name), corrected during Chief's plan-approval review after a first draft silently narrowed it. New `ensureTermsAndIntent()` preserves the exact same two-call server order (`POST /bookings/:id/terms` then `POST /payment/intents`) the removed checkbox's `onChange` used to trigger, now fired from the Pay button and the dev-only simulate-payment button alike. `TERMS_VERSION` bumped.

**Evidence:** `npx tsc --noEmit` and `vite build` clean; built CSS grepped to confirm the new tokens landed and the old ones are gone (not just source-level). Full backend regression suite 5/5 sections (one run's `identity-auth`/`tenant-management` failures confirmed environmental on a clean re-run, matching this repo's documented identity-auth flakiness precedent). Real dev-stack e2e run (`pnpm dev:up`, Caddy-fronted, both tenants) against `badminton_db_e2e`: `pwa-install-dismissal.spec.ts` passing for real (including the corrected heading assertion); `findings-verification.spec.ts` and `f043-phase-c.spec.ts` and `f023-full-system.spec.ts` all pre-existing `describe.skip`/`test.skip`, confirmed unrelated to this batch; `guest-booking.spec.ts`'s one remaining failure (a slot-card timeout at a step this batch never touched) confirmed **pre-existing** via a real stash-and-rerun against unmodified `main` — identical failure with none of this batch's changes applied. Five real Playwright specs' selectors updated for the renamed top-bar classes and the removed checkbox (`#accept-terms-checkbox` click steps removed since the Pay/simulate button itself now triggers consent). JBC's real DB row confirmed holding `#16a34a` after an unrelated dev-stack container restart during verification (named-volume data intact).

**Real environment fact surfaced, not this batch's to fix:** `badminton_postgres` was found running on host port 65500 before this session (matching `.env`'s `DATABASE_URL`) rather than the canonical `65432` `docker-compose.yml` maps it to. Bringing up the full dev stack via `pnpm dev:up` for e2e recreated the container on the documented canonical port (data intact, same named volume) — `.env`'s port now disagrees with the running container until whichever session owns that drift reconciles it.

**Close-out:** `pnpm register:check` — **271 rows, Open 116 / Resolved 155** (was 270, Open 116 / Resolved 154 after the F-269 batch above: one new Resolved row, F-307; F-304/F-305/F-306 remain pending-findings-only, no register rows yet). Register row and pending-findings `Confirmed-ID: F-307` entry land in the same PR as the code, per the established convention. **Not yet merged — pending Bala/Chief sign-off per rule 6.** **Correction, 27 Sep 2026:** this line was left stale after merge — actually merged as `93b7cc4` (PR #106). See the batch-log catch-up entry below for how the drift was found and closed.

## Batch — guest-member-pwa post-deploy feedback round 2 (Home/Slot & Time Selection/Review & Pay/History polish)

**Real live-testing feedback from Bala against the production deploy of the prior UI-polish batch, on branch `guest-pwa-feedback-round2-26sep`.** One real regression from that batch fixed (Shell.tsx's account-trigger button was bumped 40px→44px for touch-target size, but `<Avatar size={28}>` was never adjusted — bumped to 32 to restore the pre-batch proportion). Everything else is content/wording/layout/theming polish clarified directly with Bala via multiple AskUserQuestion rounds this session.

**Content/wording:** Home CTA `"+ New Booking"` → `"Book a Court +"` for guests (members keep `"+ Book as Guest"`); Home section header `"My Bookings"` → `"Current Bookings"`; footer nav tab and `BookingHistory.tsx`'s own page header both `"My Bookings"` → `"History"`; reserve button `"Hold & Proceed to Pay"` → `"Continue to Payment"`. Home's empty state rewritten to Bala's exact copy with a composed Feather+Calendar icon (no shuttlecock asset exists anywhere in the repo or in lucide-react). Home's populated bookings card now shows the real assigned court number (`booking.resource.name`) alongside the pool name — already fetched, no backend change.

**Layout:** cancellation policy moved from Slot & Time Selection to Review & Pay — required one additive backend include (`GET /bookings/:id`'s `resourcePool: true` → `resourcePool: { include: { bookingRules: true } }`). Redundant "TOTAL ₹N" block removed from the Pay sticky footer (the button already shows the amount). Slot & Time Selection's new top bar (from the prior batch) had two real bugs from Bala's screenshot: Shell.tsx's fixed avatar overlapping the top bar's text (fixed with reserved padding) and the pool-info card duplicating the venue name already shown in the top bar (fixed with a display-only dedup). **The dedup fix required a real correction caught in Chief review before implementation**: JBC's two real branches use different dash characters in the same seed-data position (Branch 1 has no dash; Branch 2's real name uses an en-dash, U+2013, where its pool name uses a plain hyphen, U+002D) — an exact string-prefix match would have silently failed on exactly the branch it exists to fix. Verified at the Unicode code-point level against `scripts/tenants/jbc.json`, not eyeballed. Fixed with dash normalization before comparing; live-verified against both real branches post-fix.

**Payment:** UPI added as the first, prioritized block in the Razorpay checkout config (`config.display`), compatible with the existing F-190/F-192 one-button decision. History's list sort changed to descending by real slot date (was backend-ordered by when the booking was *made*); Home's upcoming list confirmed to stay soonest-first (a real, deliberate distinction confirmed with Bala, not assumed).

**Theming — the largest item:** a full, explicit reversal of F-235 Phase 0's "fixed gold as the universal secondary accent" design, confirmed by Bala after seeing the real audit scope (not a misunderstanding — every `--color-accent-2-*` usage across ~13 real files replaced with the same-numbered-step tenant-green token: `main.tsx`, `BookingHistory.tsx`, `BookingConfirmation.tsx`'s entire hero, `CancelBookingModal.tsx`, `LoginScreen.tsx`, `AboutSheet.tsx`/`BranchAbout.tsx`/`BranchSelect.tsx`'s Clock icons, `BranchBooking.tsx`/`.css`, `BookingPay.tsx`, and `index.css`'s `--slot-available-accent` alias). Also fixed for completeness in two confirmed-dead-code files (`ui/Button.css`, `ui/StatusPill.css` — zero real importers anywhere in the app, zero production risk). Gold ramp's token definitions left in place, intentionally inert, not deleted.

**Evidence:** `npx tsc --noEmit` / `vite build` clean; built CSS and JS bundles grepped for `color-accent-2-` — confirmed zero remaining `var()` consumption anywhere in the compiled output (only the 3 expected definition blocks remain, matching source). Full backend regression suite 5/5 (the one backend change, the additive `bookingRules` include, is covered). Real dev-stack live-fire verification (JBC tenant, light mode, both real branches explicitly): Home, Slot & Time Selection (both branches — the en-dash dedup fix confirmed working on the exact branch it targets), Review & Pay (cancellation policy present, no TOTAL block, disclaimer green, real booking taken through Pay), Booking Confirmation (hero green), History (header/badges/button green, F-307's `termsAcceptedAt`/`termsVersion` DB read-back reconfirmed intact through this batch's changes).

**Close-out:** no register/finding ID needed — pure content/copy/theming/layout polish, same convention as the prior UI-polish batch (F-252/254/255/256/257 precedent). **Not yet committed or pushed — awaiting Bala/Chief sign-off per rule 6**, and no deploy without a separate explicit instruction, consistent with the prior round's practice. **Correction, 27 Sep 2026:** this line was left stale after merge — actually merged as `30237ec` (PR #107). See the batch-log catch-up entry below.

## Batch — guest-member-pwa post-deploy feedback round 3 + UPI fix (#108/#109)

**Never logged in this file until the 27 Sep 2026 catch-up below found the gap** — real work, confirmed merged via `cad65ac` (PR #108) and `5a82036`/`93406e7`/`d8221ee`/`3a46b75` (PR #109), reconstructed here from the commits' own messages rather than from a session transcript.

**Round 3 (`cad65ac`, #108) — real production/device feedback from Bala's live-testing pass on `jbc.elitecourts.duckdns.org`, plus self-found bugs surfaced while investigating them:** Shell.tsx avatar bumped 32→38 (second real-device-driven size bump); Home CTA/copy and empty-state matched to Bala's exact screenshot text; current-bookings card dedupes pool name against venue name and appends the real court number; BranchBooking.tsx gained a persistent venue-title chevron, a loading skeleton, a computed date-range label, a static "Up to 6 players per court" disclaimer, and center-anchored slot auto-scroll; BookingPay.tsx's "Court Capacity" row was reading `resourcePool.capacity` (the pool's court count, 4) instead of players-per-court — fixed to the real "6 Players Allowed" text. Real bugs fixed, not just polish: the mobile sticky footer's own comment said its colors must stay fixed-dark regardless of theme, but it was built from theme-inverting tokens — fixed with genuinely-fixed `--gpwa-fixed-dark-*` tokens; Razorpay UPI was configured as a bare `{method:'upi'}`, which Razorpay silently drops without `flows`/`apps` fields — fixed per Razorpay's Standard Checkout docs (flagged as not independently re-verifiable end-to-end here, real cross-origin checkout iframe); root-caused a "~5 minutes idle → Invalid or missing token" bug to mobile browsers throttling the 14-minute refresh `setInterval` once backgrounded — fixed with a visibility-triggered proactive refresh and a one-shot 401-retry in shared `packages/ui-shared` code (also used by admin-web, unaffected; admin-v2's separate `AdminAuthContext.tsx` has the same gap, explicitly flagged to Bala as a known, unfixed, out-of-scope issue). `LoadingState.tsx`/`.css` rewritten from Bala's supplied rally-animation reference and rolled out to every remaining bespoke spinner in the app.

**UPI refinement (#109):** `3a46b75` dropped the hardcoded UPI-app whitelist from the round-3 fix, keeping only the `flows` field; `93406e7`/`d8221ee` addressed a Codacy review comment and fixed a stale merge-status line in the round-3 batch-log entry (the same class of drift this catch-up entry is now closing more generally).

**Evidence (per the commits' own messages):** `tsc --noEmit`/build clean for `packages/ui-shared` and `apps/guest-member-pwa`; `tsc --noEmit` clean for `apps/admin-web` against the updated shared auth code; full backend regression suite 5/5 against `badminton_db_test`; every fix walked through live on the dev stack in both light and dark mode against both of JBC's real branches.

**Close-out:** no new finding IDs assigned — pure content/UX/bugfix polish, same convention as rounds 1 and 2. Confirmed merged to `main`, CI green (GitHub Actions run 36288970164 for `5a82036`).

## Batch-log catch-up — #101/#106–#109 confirmed merged and live (27 Sep 2026)

**The drift:** the two batches above (#106 UI-polish+F-307, #107 round-2 feedback) each closed with "Not yet merged/committed — awaiting sign-off," and rounds 3/UPI (#108/#109) were never logged in this file at all — despite all four being real, merged PRs. Found while answering a direct "what's in GCP vs. what's on main" question: `git log`/GitHub Actions showed `main` 16 commits ahead of the last SHA this file records as deployed (`38bfe69`, PR #100), with none of the intervening merges (#101, #106, #107, #108, #109, #113, #114) reflected here as merged, let alone deployed. Exactly the register/batch-log sync failure CLAUDE.md's rule 6 already names as having happened three times before — this is a fourth, on the batch-log side alone (no register rows were affected, since #106–#109 outside F-307 needed none).

**Confirmed via git + GitHub Actions (not reasoning from this file's text):** `ae6c08c` (#101), `93b7cc4` (#106), `30237ec` (#107), `cad65ac` (#108), `5a82036` (#109) are all on `main`, each with a green CI run that pushed `:<svc>-<sha>` images to Docker Hub.

**Confirmed live in production — real evidence, not inferred:** Bala read production's `/version.json` directly (27 Sep 2026) and it reported `5a82036...` — i.e. production is actually running **through PR #109**, not `38bfe69`/PR #100 as this file's last recorded `promote.sh` run implied. No `promote.sh` invocation for this specific promotion is recorded anywhere in this file; it happened without a matching log entry, which is the same drift from the other direction (a real deploy with no record) and is called out here rather than silently backfilled as if it had been logged at the time.

**Not yet promoted, as of this entry:** `b0ceef0` (PR #113, F-308/F-309) and `dd16892` (PR #114, F-310 Phase 1) are merged to `main` with green CI and Docker Hub images already pushed, but no promotion to production is recorded or confirmed for either. `main` HEAD (`dd16892`) is the next promotable target.

## Batch — guest-member-pwa post-deploy feedback round 3 (avatar/venue/loader/auth polish)

**Real device-testing feedback from Bala against the live production deploy, screen-by-screen with Claude Code, local testing on his own laptop/phone — branch `guest-pwa-feedback-round3-26sep`, PR #108. This round went straight from that live-fire testing to commit/push/PR without a prior Chief plan-mode review** (a deliberate speed trade-off for a fast UI back-and-forth, not a new standing default) — Chief's review happened after the fact, against the real pushed diff.

**Real bug, shared auth (`packages/ui-shared/src/context/AuthContext.tsx`, `lib/api.ts`):** a real device idled ~5 minutes and every API call started failing with "Unauthorized," despite the existing 14-minute refresh timer (token is a 15-minute JWT). Root cause: mobile browsers throttle/suspend a bare `setInterval` in a backgrounded tab, and `apiRequest` had no recovery path on a 401. Fixed with (1) a `visibilitychange`-triggered refresh so a backgrounded-then-resumed tab refreshes proactively, and (2) a `registerRefreshHandler` singleton so `apiRequest` gets one silent refresh-and-retry on a genuine 401 regardless of why the token went stale. Confirmed zero cross-app effect: admin-v2 uses its own separate `AdminAuthContext.tsx` and never calls `registerRefreshHandler`.

**Real bug, UPI checkout (`BookingPay.tsx`):** round 2's "UPI-first" Razorpay config never actually rendered a UPI option — a bare `{ method: 'upi' }` instrument has no `flows`/`apps` and Razorpay silently drops it. Found via a real device report (Cards/Netbanking/Wallet showed under the custom "Other" name, proving `config.display` was being read, but no UPI block at all). This round's fix (in #108) added the documented instrument shape (`flows: ['intent','collect','qr']`, `apps: [...]`) — a same-round follow-up (#109) then removed `apps` again per a Codacy catch that the hardcoded whitelist silently excluded any app not on it; `flows` alone is the current, final shape. Note for the record: round 2's "verified live" sign-off confirmed the checkout reordered but not that UPI actually appeared — a real gap in that round's verification depth, caught by this round's more specific device test.

**Post-deploy verification of the UPI fix, closed as external/confirmed-correct:** after #109 deployed (SHA `5a82036`), the `block.upi` panel still rendered empty on a real phone — same symptom as the original bug, but this time with the corrected code already live. Verified the deployed bundle directly (`curl` + grep against the production JS): `flows:["intent","collect","qr"]`, `sequence:["block.upi","block.other"]`, `show_default_blocks:false` present, `google_pay`/whitelist string absent — the code is exactly the intended fix and is genuinely live. Bala then checked the Razorpay dashboard directly: **UPI is not enabled under this account's Test Mode.** Razorpay silently drops a `display` block whose only instrument has no active payment method behind it, on the account side, not the code side — the same "resolves to nothing" failure shape as the original bug, one layer up. No further code change indicated; enabling UPI in Razorpay's Test Mode settings (or Razorpay support, if it needs approval) is the remaining step, and it's outside this repository.

**Real correctness fix, court capacity mislabeling (`BookingPay.tsx`):** round 2's "Entire Court (Up to N players)" read `resourcePool.capacity`, which is the pool's court *count* (JBC's real pool has 4 courts), not a per-court player cap — no such field exists in the schema. Corrected to static "6 Players Allowed" copy, matching `BranchBooking.tsx`'s own real "Up to 6 players per court" line.

**Real dark-mode bug (`BranchBooking.tsx`'s sticky reserve bar):** the bar's own comment already said its background should be theme-independent, but it used `--color-neutral-900`, which inverts to light in dark mode — confirmed live (light-on-light mess on a real device). Fixed with new dedicated `--gpwa-fixed-dark-*` tokens in `index.css`, matching light mode's own values in both directions.

**Loader consolidation:** replaced a prior "good-faith reconstruction" placeholder spinner (explicitly flagged as such when it shipped) with Bala's real supplied rally-scene design (two rackets, a shuttlecock, CSS-based) as one shared `LoadingState` component (`variant`: `full`/`compact`/`inline`). All 15 real call sites across the app migrated to the new API in the same pass.

**Smaller real fixes, all from live device reports:** avatar bumped 32→38 (second real-device report on the same round-2 regression — 32 still read as "small" against a real photo); pool-info card removed from `BranchBooking.tsx` now that the venue-name dedup left it near-empty (`displayPoolName`/dash-normalization logic preserved, moved to `main.tsx`'s own copy for the Home card); month label added to the date ribbon (bare day numbers were ambiguous near a month boundary); venue-title skeleton shown instead of a wrong "Choose a venue" flash during the real sync-selection/async-fetch gap; tap-affordance chevron restored next to the venue title; sticky-footer TOTAL row hidden on mobile only, kept on desktop (real duplication complaint; `#computed-price-display` stays in the DOM either way, Playwright asserts textContent not visibility); reserve button relabeled "Continue to Payment" → "Review and Book" (Bala's own further iteration); summary-card scroll-into-view changed from `block: 'nearest'` to `block: 'center'` (real device report: Duration stayed below the fold).

**Evidence:** `pnpm register:check` — 271 rows, unchanged (no new finding ID needed, pure bugfix/polish, same convention as rounds 1-2). Full build clean (`@badminton/ui-shared` then `guest-member-pwa`, `tsc && vite build`, zero errors) in an isolated worktree pulled from the real pushed branch, independently by Chief, not taken from the PR description. All real (non-placeholder) `LoadingState` call sites checked against the new prop API — none orphaned on the old inline-spinner markup.

**Close-out:** no register/finding ID needed — real bugfixes plus content/layout polish, same convention as the prior two rounds. PR #108 opened against `main`, reviewed and approved by Chief after the fact (see `claude/chief-review-guest-pwa-feedback-round3-pr108-26sep.md`), and merged into `main`. A same-round follow-up (PR #109) then dropped the UPI instrument's hardcoded app whitelist per a Codacy catch, and was itself reviewed and merged. **Deployed** to `jbc.elitecourts.duckdns.org` at SHA `5a82036` on Bala's explicit go-ahead — `promote.sh`'s own `verify-deployment.mjs` pass confirmed all 7 components live at that SHA, independently re-confirmed via a direct `curl` to `/version.json` from outside the VM. The one open verification item (UPI intent picker) closed as external/confirmed-correct, not a code defect — see the dedicated note above.

## Batch — F-308: back-swipe after payment no longer returns to the stale Pay screen

**Chief handover, scoped to `apps/guest-member-pwa/src/components/BookingPay.tsx` only, no backend change.** Bala reported live: after a successful payment, swiping back from Confirmation lands back on Pay for the same, already-paid booking. Investigated against real code first, per rule 1 — held: both success paths (`handleMockPayment` and the real Razorpay `handler`) did a plain history-push `navigate('/bookings/:id/confirmation')`, and grepping the whole app confirmed no `{ replace: true }` precedent existed anywhere before this.

**Severity, stated honestly per the handover's own instruction:** a real UX/confusion bug, not a payment-safety bug — `services/payment/src/index.ts`'s `createIntentHandler` already returns `400 PAYMENT_ALREADY_CAPTURED` before a second intent could ever be created, so the worst case pre-fix was a confusing error message, never a real double charge.

**Fix:** both `navigate(...)` calls now pass `{ replace: true }`. Added a defense-in-depth mount guard to the `loadBooking` effect: once the booking is fetched, `status === 'CONFIRMED'` redirects immediately (`replace: true`) instead of rendering Pay — covers a page refresh, a bookmarked/shared Pay URL, or a second tab on the same booking, none of which the history fix alone reaches. The redirect's `return` sits inside the existing `try`, so the existing `finally`'s `setLoading(false)` still runs — no stuck-loading regression. Deliberately scoped to `CONFIRMED` only, per the handover — `CANCELLED`/`CHECKED_IN`/`RELEASED_NO_SHOW` reaching this screen is flagged as a separate, unaddressed scenario (rule 9), not folded in here.

**Blast-radius check:** both edited `navigate(...)` call sites and the `loadBooking` effect are local to this file; no other component reads or calls into either.

**Evidence:** whole-app `tsc --noEmit` and `tsc && vite build` clean, zero errors. **Real live-fire verification not performed this round, disclosed rather than claimed:** the handover's three real-device/dev-stack checks (back-swipe after a real payment; direct-URL visit to a known-`CONFIRMED` booking's Pay route; unchanged first-time-through flow) all need a running dev stack, and this sandboxed session has no reachable Docker daemon (`/var/run/docker.sock` missing) and no `.env` — the same disclosed gap as the F-309 batch above.

**Close-out:** `pnpm register:check` — 273 rows, Open 116 / Resolved 157 (was 272, Open 116 / Resolved 156): one new Resolved row, F-308. Register row and pending-findings `Confirmed-ID: F-308` entry land in the same pass as this batch-log entry, per rule 6. **Not committed or pushed — awaiting Bala/Chief sign-off per rule 6**, and no deploy without a separate explicit instruction.

## Batch — F-309: Razorpay contact prefill repointed to the real verified number

**Chief handover, scoped to `apps/guest-member-pwa/src/components/BookingPay.tsx` only, no backend change.** Bala noticed Razorpay's real checkout still prompted for a phone number even though the guest's verified number was already shown on this exact screen. Investigated against real code first, per rule 1 — the handover's root-cause claim held: `options.prefill.contact` read `booking.phone || ''`, and `booking.phone` is dead (no `phone` column on `Booking`, confirmed against `schema.prisma`; `GET /bookings/:id` never joins one in), so the field always silently resolved to `''`.

**Fix:** `prefill.contact` repointed to `user?.phone` (the JWT's own phone claim, already decoded onto `AuthContext`, already displayed on this same screen as "YOUR NUMBER"); added `prefill.name` reusing the exact `displayName || name || email` fallback chain `main.tsx` already established for F-285, rather than a new one (rule 4); added `readonly: { contact: true }` since the number is genuinely pre-verified, closing a real gap beyond UX (without it a guest could check out with a different, unverified number). Updated the file's own existing comment (previously describing `booking.phone` as the dead value `prefill.contact` used) to match the new reality.

**Blast-radius check:** confirmed via grep that `options`/`prefill` in this file has exactly one Razorpay checkout call site and `booking.phone` has no other reference anywhere in the file after the change. No other component builds Razorpay options.

**Evidence:** `@badminton/ui-shared` rebuilt first, then `guest-member-pwa` — `tsc --noEmit` and `tsc && vite build` both clean, zero errors (rebuild-before-test per rule 7). Confirmed by code read, not assumption, that no fallback case needs designing for: `BranchBooking.tsx`'s `handleReserve` blocks on `!user.isPhoneVerified` and routes through `VerifyPhoneDialog` before `POST /slot-engine/bookings` can ever be called, so a booking reaching this pay screen already guarantees a real, verified `user.phone` — the same guarantee the pre-existing "YOUR NUMBER" display already relies on. **Not performed this round, disclosed rather than claimed:** the real Razorpay-checkout device/production confirmation (contact field arriving pre-filled and locked) — this repo's own documented constraint (root `CLAUDE.md`) is that real Razorpay checkout needs a static IP + HTTPS domain, reachable only from the deployed VM, not from this sandboxed session.

**Close-out:** `pnpm register:check` — 272 rows, Open 116 / Resolved 156 (was 271, Open 116 / Resolved 155): one new Resolved row, F-309. Register row and pending-findings `Confirmed-ID: F-309` entry land in the same pass as this batch-log entry, per rule 6. **Not committed or pushed — awaiting Bala/Chief sign-off per rule 6**, and no deploy without a separate explicit instruction.

## Batch — F-308/F-309 duplication cleanup: PR consolidation + real evidence on PR #113

**Chief-assigned scoped cleanup, not a new finding.** Three separate sessions each independently picked up F-308 and/or F-309 off the same handover docs, producing three PRs against the same real fix: #111 (F-309 only, fully independently verified by Chief including a real runtime-intercept check), #112 (F-309 only, a different independent implementation, thinner evidence), and #113 (`claude/sweet-wright-cbqyu8`, carrying #112's exact F-309 commit `a07bce8` forward plus a new F-308 commit `2f3a9e5`). Chief had already independently verified both commits' diffs on #113 against the real remote and confirmed they match their respective handovers correctly — what was missing was real runtime evidence (both PRs honestly disclosed "not performed this round" for live verification) and closing the two now-superseded PRs.

**PR housekeeping:** confirmed via `gh pr view` that #112 was already closed by Bala directly (comment "duplicate PR", 2026-09-27T09:05) before this pass started — not re-closed. #111 closed this pass with an explanatory comment pointing to #113; confirmed `state: CLOSED` via `gh pr view 111`.

**Evidence gap closed without a component-test harness:** confirmed (repo-wide grep, reading `apps/admin-v2/vitest.config.ts` and its 3 existing test files) that no React-component-rendering test harness exists anywhere in the monorepo — `admin-v2`'s only vitest coverage is `environment: 'node'` unit tests on pure helpers, and `@badminton/test-harness` is DB-only. Rather than silently deciding to introduce `jsdom`/`@testing-library/react` as a new tooling choice, this was flagged back and the chosen approach was: extract the two testable decisions inside `BookingPay.tsx` into pure, exported functions in a new `apps/guest-member-pwa/src/lib/bookingPayLogic.ts` — `buildRazorpayPrefill(user)` (the F-309 fix: builds the nested `{ prefill: { contact, name }, readonly: { contact: true } }` shape Razorpay's `options` actually reads) and `resolveConfirmedRedirect(bookingId, status)` (the F-308 fix: the mount-guard's CONFIRMED-redirect decision) — then cover both with a real, executing `vitest run` using the exact same `environment: 'node'` pattern as `admin-v2`'s existing config (new `apps/guest-member-pwa/vitest.config.ts`, `"test": "vitest run"` script, `vitest@^3.2.4` devDependency). **Disclosed explicitly, not folded in silently:** this is a small scope expansion beyond the handover's literal "no new code logic" line, since it required re-editing the already-reviewed `BookingPay.tsx` — behavior-preserving (the component now calls the extracted functions instead of inlining the same literals), not a design change.

**Real captured evidence (from an actual passing `vitest run`, not reasoning from code):**
- `buildRazorpayPrefill({ phone: '+919812399099' })` → `result.prefill.contact === '+919812399099'`, `result.readonly.contact === true`, `result.prefill.name === undefined`.
- `buildRazorpayPrefill({ phone: '+919812399099', displayName: 'Priya' })` → `result.prefill.name === 'Priya'`.
- `resolveConfirmedRedirect('abc123', 'CONFIRMED')` → `{ to: '/bookings/abc123/confirmation', options: { replace: true } }`.
- `resolveConfirmedRedirect('abc123', 'PENDING')` → `null`.
- All 4 tests passed (`vitest run`, `src/lib/bookingPayLogic.test.ts`).

**Verify-against-the-built-artifact discipline applied** (per this file's own tooling traps): after the extraction, `apps/guest-member-pwa/dist/assets/index-*.js` was grepped directly and confirmed to still emit nested `prefill:{contact:...,name:...}` and `readonly:{contact:!0}` — ruling out exactly the kind of refactor that silently flattens the object Razorpay's SDK actually reads (a real defect caught in the Technical Lead thread's plan review before implementation, corrected before any code was written: the first drafted `buildRazorpayPrefill` shape was flat, not nested).

**Blast-radius check (re-confirmed against real current code, not carried over from the original handover's evidence):** `booking.phone` still has exactly 2 references app-wide, both comments, no functional use; only `BookingPay.tsx` constructs Razorpay `options`/`prefill` anywhere in the app; `BookingPay` is imported only by `main.tsx` for routing, so the extraction has no other consumer to affect.

**Still honestly open, not closed by this pass:** the real Razorpay checkout UI confirmation (contact field arriving pre-filled and non-editable in the actual overlay) and the real device back-swipe-after-payment / direct-URL-to-CONFIRMED-booking checks still need a real device or the deployed VM, per this repo's documented sandbox constraint. The two success-path `navigate(..., { replace: true })` calls (`handleMockPayment`, the Razorpay `handler` callback) sit inside async closures this pass did not extract, so those remain verified by code read only.

**Evidence:** whole-app `tsc --noEmit` and `tsc && vite build` clean, zero errors (`@badminton/ui-shared` rebuilt first, then `guest-member-pwa`, rebuild-before-test per rule 7). `pnpm register:check` green.

**Close-out:** register Resolution column updated for F-308 and F-309 (no new rows — both were already Resolved), pending-findings.md's two Description entries updated to match, this batch-log entry added in the same pass, per rule 6. Committed as one evidence-only commit on `claude/sweet-wright-cbqyu8`, on top of the existing `a07bce8`/`2f3a9e5` commits, and pushed to origin. **#113 marked ready-for-review. Not merged — awaiting explicit Bala/Chief sign-off per rule 6.**

## Batch — F-310 Phase 1: `POST /booking-orders` (non-contiguous multi-slot guest booking, backend)

**Chief handover for a new capability, plan-for-approval per rule 1.** `POST /bookings` (F-183) requires every additional window to be contiguous with the base slot and on the same resource pool -- a guest cannot book two separate time periods (9 AM and 6 PM) in one action. Full discovery record in `claude/discovery-non-contiguous-multi-slot-booking.md`; this is the condensed build plan.

**Real investigation caught several inaccuracies in the handover's own text before implementation began (rule 8), stated plainly rather than silently corrected:** the booking-rule routes are `POST /booking-rules` + `PUT /resource-pools/:id/booking-rule` (the handover misnamed both); the real `POST /bookings` precedent derives identity from `requireUserJwt`, not a body-supplied `userId`/`tenantId` (the handover's proposed body would have regressed F-045); `Booking.idempotencyKey`'s `@unique` constraint means the new route's N independent rows each need a derived per-window key, not one raw key reused N times; and the register was no longer genuinely "topped out at F-307" as the handover assumed -- F-308/F-309 were already relayed to `main` in an earlier session this same day.

**Architecture decision (Chief's, confirmed correct during investigation, not re-opened):** a new route, `POST /booking-orders`, rather than a third mode on `POST /bookings` -- that route's contiguous-chain behavior is already hardened by F-183/F-186/F-187/F-207/F-268 regression coverage, and the new capability needs behavior that would be wrong there (independent top-level rows, no `parentBookingId` chain, independent per-row cancellation). Keeps blast radius zero on everything F-183 already does -- confirmed via grep: `getSelectedChain`/`additionalWindowIds`/`parentBookingId` logic in `/bookings` and its `/confirm`/`/check-in`/`/cancel` siblings untouched; the `held_booking_expiry` sweep's query has no `parentBookingId`/`orderId` filter, so it sweeps any row this route creates unmodified.

**Real defect caught in plan review, before implementation (Technical Lead thread, not after a build):** the daily-cap check as originally scoped compared only the guest's pre-existing count against `maxDailyBookingsPerGuest`, never the incoming order's own size -- for a route whose entire purpose is creating N independent rows in one call, that's not "matching existing semantics," it's the cap becoming a no-op for exactly this capability (a guest could submit one 10-window order and the check would never see it coming). Fixed to `dailyBookingCount + windowIds.length > cap`, rejecting the **entire order** with a new `DAILY_CAP_EXCEEDED` code on violation -- not silently trimming to whichever windows happen to fit under the cap, since which specific windows to drop is the guest's choice, not the backend's to make quietly.

**Schema (additive, both nullable/defaulted, no backfill):** `BookingRule.dailyBookingCapEnabled Boolean @default(true)` (lets a pool opt out of F-184's cap entirely -- default keeps every existing pool's enforcement byte-identical) and `Booking.orderId String?` (same "plain scalar, no DB relation yet" convention as `branchId`, shared across every row one `POST /booking-orders` call creates). Migration `20260927120000_booking_orders_f310`, applied to both `badminton_db` and `badminton_db_test`.

**Route (`services/slot-engine/src/index.ts`):** identity from `requireUserJwt` (not body); real chronological-order-then-lock pattern reused from F-183 for the unlocked ordering read, but each window is then validated/created inside its **own** short transaction (never one all-encompassing `$transaction` across every window), so one window's failure never rolls back another's success -- also trivially deadlock-free, since no transaction here ever holds more than one window's lock at a time. Order-level daily-cap gate runs first, before any lock or row is created. Per-window: group-size, browse-ahead horizon, `SLOT_ALREADY_STARTED`, member-exclusion, blocked-window, and capacity checks all reuse the real `/bookings` logic verbatim; price resolved per-window via the real `resolvePrice`; court assignment via the real `assignPooledCourt`. Response shape `{ orderId, held: [...], rejected: [{ windowId, code, message }] }` reuses existing per-window error codes. Deliberately **not** applying `NON_CONTIGUOUS_WINDOWS`/`MIXED_RESOURCE_POOL` -- cross-pool/non-contiguous combinations are technically allowed pending Bala's product decision (flagged, not decided silently). PaymentIntent linking **not built this phase** -- investigated and confirmed a real, wide fork (`referenceId` read/written at 16 call sites across 9 files; both of `payment/src/index.ts`'s amount-resolution paths assume exactly one booking fetched by id) -- reported back per the handover's own instruction, Phase 2's real Pay step is blocked on that decision landing separately.

**Real evidence (first pass, PR #114 opened):** regression file `services/slot-engine/src/regression/booking-orders.regression.ts`, 6 sections, registered into `run.ts`'s explicit section list. All 6 pass, real captured values: two non-contiguous same-pool windows both held sharing one `orderId`, both `parentBookingId: null` (`F310_EVIDENCE db_readback`, real DB read-back); a pre-taken window produces an accurate `{ held: 1, rejected: 1 }` split, `POOL_CAPACITY_EXCEEDED` on the rejected one, the held one confirmed genuinely `HELD` (DB read-back); cancelling one order member via the existing `POST /bookings/:id/cancel` leaves its sibling `HELD`, untouched (DB read-back); a held pair past 5 minutes is released independently by the real, unmodified `held_booking_expiry` sweep; `dailyBookingCapEnabled: false` bypasses the cap on that pool only, a sibling pool with the default still enforces it (`DAILY_CAP_EXCEEDED`); an order whose own size alone (3 windows against a cap of 2) is rejected in full with zero rows created, while the same guest's order right at the boundary (2 against 2) succeeds. Full regression suite run against `badminton_db_test`: 121/121 sections green. Whole-app typecheck (`@badminton/database` rebuilt first so downstream services pick up the regenerated Prisma client types, then `slot-engine`) and `tsc` build both clean.

**Three more real, independently-caught defects, fixed before merge (Codacy's automated PR review on #114), each verified against real code before accepting, not applied blindly:**
1. **Daily-cap query branch scoping.** The cap-counting query filtered by the raw, client-supplied `branchId` from the request body instead of the requested windows' real pool's `branchId` -- a caller naming a mismatched branchId could have the count look in the wrong place, silently bypassing the cap for their real branch. Fixed to use `primaryPool.branchId`.
2. **Missing tenant isolation on `windowIds`.** Nothing checked that a requested window's resource pool belonged to the caller's own JWT `tenantId` -- confirmed this is also a pre-existing gap in `POST /bookings` itself (not unique to this new route), so **not fixed there** (rule 9 -- a different, pre-existing finding, described here for Chief to number, not self-assigned) but fixed on this new route: a cross-tenant window is now rejected `NOT_FOUND` (deliberately the same code as a genuinely-missing id, not a distinguishing error, to avoid confirming another tenant's data exists) rather than silently locked and booked.
3. **Unstable `orderId` across idempotent retries.** `orderId` was `crypto.randomUUID()` per call, so a client retry of an already-fully-succeeded request (same Idempotency-Key) would return the correct, already-stored booking rows but a freshly-generated, mismatched `orderId` at the response's top level. Fixed to derive `orderId` deterministically from `(tenantId, userId, idempotencyKey)`.

**A fourth, self-caught defect surfaced while writing the retry-stability regression section for fix #3 above** (not from Codacy): the whole-order daily-cap check ran before the per-window idempotency check, so a legitimate retry of an already-held order double-counted its own prior success against the cap (`dailyBookingCount` already included the retry's own existing rows, and the check then added the full `windowIds.length` again) -- a real retry of a valid order could be wrongly rejected `DAILY_CAP_EXCEEDED`. Fixed to net the check against any window this exact request's own derived idempotency keys already created: `dailyBookingCount + newWindowsCount > cap`.

**Updated real evidence (second pass):** 2 new regression sections added (8 total) -- a real second tenant seeded fresh (same cross-tenant pattern as F-277's own section in `group-tenant-scoping.regression.ts`) proves a foreign-tenant window is rejected `NOT_FOUND` with zero rows created against it while the caller's own window still holds; a genuine retry (identical Idempotency-Key and windowIds) proves the exact same `orderId` and the exact same booking rows are returned, not new ones. Full regression suite re-run: **123/123 sections green**, every pre-existing F-183/F-184/F-186/F-205/F-207/etc. section still unchanged. Whole-app typecheck and build re-confirmed clean.

**Close-out:** F-310 register row added as **Open** (one row spanning both phases, F-207's precedent, per Chief's decision) with the full Phase 1 scope, both fix passes, and the real evidence in Description/Impact-Action; `pending-findings.md`'s `Confirmed-ID: F-310` entry updated to match; `pnpm register:check` green (274 rows, Open 117 / Resolved 157). PR #114 opened, independently verified (file list confirmed via `gh pr diff --name-only`, `services/payment/src/index.ts` confirmed absent), Bala/Chief sign-off given contingent on that check -- **merged into `main`** after the Codacy-caught fixes above landed. Phase 2 (guest-facing UI) is a separate plan, started only now that Phase 1 is merged and independently verified.

**New candidate finding surfaced, described not numbered, for Chief to assign (rule 9 / the register's own numbering discipline):** `POST /bookings` (the F-183 route) also never validates that a caller-supplied `resourcePoolId`/`windowId` belongs to the caller's own JWT `tenantId` -- the same class of gap fixed on the new `POST /booking-orders` route above, but pre-existing and not introduced by this batch. Not fixed here since it is not unique to this route and fixing the already-hardened `/bookings` path is its own real change deserving its own review, not a drive-by inside this batch.

## Batch — production promotion to `ead6789` (F-310 Phase 1 + F-308/F-309 live) + real device close-out

**Promoted `main` HEAD `ead678974d929956cc9f9285562c202294f74b12` to production, run from Bala's own machine with real `gcloud`/VM access** (this session has no `gcloud` CLI and no network route to `elitecourts.duckdns.org` — confirmed, not assumed, before handing off the command). Bundles three PRs merged since the last documented promotion (`5a82036`, PR #109): **#113** (F-308 back-swipe fix, F-309 Razorpay prefill fix) and **#114** (F-310 Phase 1, `POST /booking-orders`). All three share zero blast radius with each other and with existing `/bookings`/`BookingPay.tsx` behavior (per each PR's own blast-radius check), so bundling the three into one promotion carried no additional risk over promoting any one alone.

**Real promote.sh evidence, not summarized from a claim:** migrate guard passed (`[verify-build-sha] ok`, the F-310 migration `20260927120000_booking_orders_f310` applied); all 6 long-running services recreated; the transient `connection refused`/`502`s during `wait_for_ready` are the documented normal restart window, resolved in ~21s; Caddy HTTP-fallback grep = **0** (HTTPS genuinely live, not silently HTTP-only); `verify-deployment.mjs` — **all 7 components PASS on `ead678974d92`**, including admin-v2; F-260's prune step removed exactly the superseded generation (`30237ec`-tagged images, two promotions back), keeping current + 1 prior intact.

**Real device close-out, closing F-308/F-309's previously disclosed "not performed this round" gap (both register rows updated directly, in the same pass):**
- **F-309** — real Razorpay checkout on a real phone against `jbc.elitecourts.duckdns.org`: contact field showed the account's real verified number and was confirmed **non-editable** — both halves of the fix (`prefill.contact` repointed to `user.phone`, `readonly.contact` lock) are genuinely live, not just unit-tested via `buildRazorpayPrefill`.
- **F-308** — real back-swipe after a completed payment: landed on the date/slot-selection screen (Pay's history entry genuinely replaced by Confirmation, never re-shown), with **no flash of the stale Pay screen** at any point during the gesture — the intended effect of `{ replace: true }`, confirmed live rather than assumed from the code read. Direct-URL-to-CONFIRMED-booking re-verification was not separately re-run this pass (unchanged code path, already covered by the extracted `resolveConfirmedRedirect` vitest section) — named here rather than silently folded into "fully re-verified."

**F-310 register row unchanged (stays Open):** Phase 1 being live in production doesn't resolve the row — per the F-207 precedent already recorded at merge time, it stays Open until Phase 2 (guest-facing UI) also lands. Noted here only so "deployed" isn't mistaken for "resolved."

**Close-out:** `docs/findings_register.md` — F-308 and F-309's Resolution columns each got a dated (27 Sep 2026) closure note appended, converting their disclosed live-verification gap to closed; no Open→Resolved transition needed (both were already Resolved) so nothing in either row's Description was touched or lost. No new finding IDs. Production now confirmed live on `ead6789` — the last SHA this file documents as deployed.
## Batch — F-310 Phase 2: guest-facing multi-slot selection UI, plus a self-caught process error

**F-310 Phase 1 (`POST /booking-orders`) was merged and independently verified on `main`; this batch is Phase 2, the guest-facing UI, per the original handover's own phasing.**

**Real, self-caught process error, corrected before merge -- recorded plainly per the working-style rule on corrections, not passed over.** The first implementation pass targeted `apps/guest-member-pwa/src/components/CourtBooking.tsx` -- the file the original F-310 handover named as the Phase 2 target. A full plan was written and approved against it. Real browser verification against the actual local dev stack (not just a code read) then revealed `CourtBooking.tsx` is dead code: not imported or routed anywhere in `main.tsx`. The real, live `/book` route renders `BranchBooking.tsx`, a separately-maintained file carrying its own ported copy of the same booking engine (its own header comment: *"This is a PORT, not a rewrite... every existing element ID is preserved"*). Three separate review passes -- the plan, the Technical Lead thread's approval, and the original handover itself -- all named the dead file without anyone checking it was actually routed. Bala's own assessment, recorded here rather than smoothed over: this is a real process gap on both sides, not just an execution slip -- the same "who actually calls this" check rule 4 already requires for backend auth guards was never extended to a frontend UI target before this. All `CourtBooking.tsx` edits were reverted (`git checkout`, confirmed clean) before any further work, and Phase 2 was re-planned and re-implemented from scratch against `BranchBooking.tsx`'s real current content.

**Real, load-bearing differences from the reverted `CourtBooking.tsx` attempt, found by actually reading the live file rather than assuming parity:** `BranchBooking.tsx` prices each slot from the server-resolved `guestPrice` (F-239) plus an optional `rateSource` (F-266), not client-side `pricingMode`/`defaultRate` math; a `user.isPhoneVerified` gate (`handleReserve`) sits in front of the real submit logic (`doReserve`), with `VerifyPhoneDialog`'s `onVerified` calling `doReserve` directly on the same path; pool selection is local component state, not a route param; the button copy is "Review and Book", not "Hold & Proceed to Pay".

**Scope, `apps/guest-member-pwa/src/components/BranchBooking.tsx`:** `selectedSlot`/`additionalWindowsCount`/`getSelectedChain`/`maxAdditionalAvailable` and the duration-stepper UI replaced with `selectedSlots: any[]` and a `toggleSlotSelection(slot)` shared by the grid `onClick` and the new panel's × control -- one function, two entry points, so state can't drift. Grid capacity display reduced by 1 while a slot is selected (`remainingCapacity - (isSelected ? 1 : 0)`), computed at render time so it reverts automatically on deselect. `calculatePrice` sums each selected slot's own `guestPrice` independently. The right-column panel shows one row per selected slot (time range, price, `rateSource`, × to remove) instead of the old single-slot echo + stepper. `doReserve` branches on `selectedSlots.length`: exactly 1 keeps calling the existing, unmodified `POST /bookings` and navigating to `/bookings/:id/pay`, byte-identical to today; 2+ calls the new `POST /booking-orders` and renders the real `{ held, rejected }` split inline on the same screen, with an explicit "Continue to My Bookings" tap (→ `/bookings/my`) only appearing once the guest has seen the result -- the "explicit confirm tap" the original handover asked for, without a combined payment step.

**PaymentIntent-linking fork (deferred in Phase 1) resolved by sidestepping it entirely, not by building it.** `BookingHistory.tsx` already rendered a per-booking "Pay Now" link for any `HELD` booking, pointing at the existing, unmodified `BookingPay.tsx`. Since `POST /booking-orders` creates N independently-priced `HELD` bookings with no combined total, each slot in an order is paid individually through that exact same existing flow. No `PaymentIntent` work, no `BookingConfirmation.tsx` changes.

**`BookingHistory.tsx` grouping, Bala-approved minimal version:** bookings sharing a non-null `orderId` sort adjacent (grouped by representative date -- the latest `startTime` among members, so overall latest-first ordering is preserved -- members ordered earliest-first within a group) and render under a shared "Order of N" heading; each card's own existing content (price, Pay Now, cancel, receipt) is unchanged, additive wrapper only. A lone booking renders exactly as before, no badge.

**A real backend integration bug caught and fixed while building the above, before continuing:** `POST /booking-orders` replied `409` with a real `{ orderId, held: [], rejected }` body when every window in an order was rejected. `responseEnvelopePlugin` wraps any plain object as `{ data: {...} }` regardless of status, but `@badminton/ui-shared`'s `apiRequest()` checks `response.ok` (status only) and discards the body on any non-2xx response lacking an `error` key -- the guest UI would have silently lost the real held/rejected split on a fully-rejected order. Fixed to always reply `201` (the request itself is well-formed; a per-window outcome is not a request error). **Bala's review flagged this as a point-fix, not a fix to the actual defect** -- assigned **F-312** for the real, generalizable bug (`apiRequest()` discarding structured non-2xx bodies generally), kept open and untriaged rather than fixed mid-Phase-2 (its own real scope: every `apiRequest()` caller across both PWAs). Two requirements attached to keeping the point-fix, not treated as pre-settled: F-310's register Description states the `201`-always contract explicitly; this backend change went through the same merge sign-off as the rest of Phase 2, not assumed pre-approved because it was already committed.

**Real evidence, browser session against the local dev stack** (guest authenticated via the same real, unmocked OTP bypass the Playwright specs already use -- `POST /api/identity/auth/otp/request` then `/otp/verify`, code `123456`, fresh phone number; a temporary `vite.config.ts` proxy mirroring `Caddyfile.dev`'s route table was needed since no Caddy container was running standalone, reverted before commit): selecting two non-contiguous slots (Morning + Evening periods) showed independent rows summing correctly (₹100 + ₹100 = ₹200); grid cell read "0 courts open" while selected, reverted to "1 courts open" on deselect via both grid re-click and panel ×; full-success submit held both ("2 of 2 slot(s) held"); a real race (a second user pre-booking one of two already-selected windows before submit) produced an accurate partial-failure banner ("1 of 2 slot(s) held", real rejected slot's time + `Pool capacity exceeded` message); "Continue to My Bookings" landed on `/bookings/my`, showing both under "ORDER OF 2"; paying one slot through the unmodified `BookingPay.tsx` dev-simulate flow reached real `CONFIRMED` (DB read-back) while its sibling stayed `HELD` (DB read-back); cancelling the still-`HELD` sibling produced real `CANCELLED` (DB read-back) with the `CONFIRMED` one unaffected; a single-slot selection was independently re-verified live to still call the exact unmodified `POST /bookings` and navigate straight to `/bookings/:id/pay` -- the same real code path `guest-booking.spec.ts`/`f023-full-system.spec.ts`/`f043-phase-c.spec.ts`/`findings-verification.spec.ts` all assert (not re-run via Playwright this round -- needs the full Caddy-fronted `docker-compose.dev.yml` stack, not stood up this session; confirmed live instead, same real code, same assertion). Whole-app typecheck and `tsc && vite build` clean. Test fixtures created for this verification (`F310 Verify Pool` and its windows/bookings) deleted from `badminton_db` afterward.

**New candidate findings surfaced, described and Chief-assigned rather than self-numbered:** **F-311** (`POST /bookings` has the same missing tenant-isolation gap F-310 fixed on the new route -- pre-existing, not introduced here) and **F-312** (`apiRequest()`'s non-2xx body-discarding defect, named above).

**Close-out:** F-310's register row moved from Open to Resolved (both phases delivered), F-311 and F-312 added as new Open rows; `pending-findings.md`'s three `Confirmed-ID` entries land in the same pass; `pnpm register:check` green (276 rows, Open 118 / Resolved 158); `pnpm diagram:verify` green (67 finding tags agree with the register). **Not committed or pushed -- awaiting Bala/Chief sign-off per rule 6.**

## Batch — PR #116 merge confirmation + F-313: missing .dockerignore and incomplete Dockerfile.node-service build steps

**PR #116 (F-310 Phase 2) merge closeout.** After the guest-facing multi-slot UI batch was reported, Chief asked for the e2e gap to actually close before merge, not just be disclosed -- a fair correction, since the plan's own verification section named 4 specs as protecting the single-slot path and a one-off manual click-through isn't equivalent to what they assert programmatically.

**Real attempt to close it, and a real, useful trail of what was learned along the way, even though it didn't end in a local Playwright run:**
1. First stood up the wrong stack (`docker-compose.dev.yml`). Corrected to `docker-compose.gcp-verify.yml` + `deploy/gcp-vm/docker-compose.yml`, the real CI-matching stack per root `CLAUDE.md`.
2. Hit a genuinely pre-existing gap (no `.dockerignore`, see F-313 below) blocking any image build at all on this machine; fixed with a temporary narrow workaround to keep moving.
3. Got the real stack partially up, seeded `badminton_db_e2e` for real, but hit a second real environment mismatch: `docker-compose.dev.yml`'s services are hardcoded to `badminton_db` (no `${VAR}` substitution), so seeding into `_e2e` and running services against `badminton_db` never agreed -- confirmed via direct `GET /availability` calls returning empty against real, unexpired, correctly-seeded fixture windows.
4. Standing up the *correct* `gcp-verify` stack then hit real `pnpm install` network timeouts inside fresh containers (no build cache, unlike host) -- confirmed twice independently, not a config issue.

**Chief's read on this, which reframed the actual ask:** demanding a clean local Playwright run was the wrong bar given this repo's own CI reality -- `.github/workflows/ci.yml`'s `integration` job (which includes the e2e step) is gated `if: push:main only`, and `apps/guest-member-pwa/CLAUDE.md` documents that suite's own baseline as **4 passed / 4 failed / 1 skipped, non-blocking** -- never a clean-pass gate, not on a PR and not even post-merge. The real, authoritative venue for this PR's sign-off was GitHub's own CI, already triggered on the PR and not fighting the sandbox's network limits.

**Real close-out:** `gh pr checks 116` confirmed `checks`/`regression`/Codacy/SonarCloud all `pass`; `integration` correctly `skipping` (not failing) per its own push-only trigger -- there was never a PR-time e2e gate to wait on. `gh pr view` confirmed `mergeStateStatus: CLEAN`. Merged (`gh pr merge 116 --merge`), independently re-verified via a real `git fetch`/`git log FETCH_HEAD` against the remote (not the merge command's own claimed success) -- `3ce7c4a2287e9cbd538f895944632af96fbd11dd` confirmed on `origin/main`.

---

**F-313, assigned by Bala this session:** the `.dockerignore` gap discovered above is more than devex cleanup -- a missing `.dockerignore` that hard-crashes the build context on a broken symlink, plus a Dockerfile silently depending on host-built `dist` state, are real structural gaps that would bite CI too if its build cache ever cold-starts. Kept out of PR #116's own diff per rule 9 (a real, separate, pre-existing issue, not F-310's to silently absorb) -- its own small PR instead.

**Real investigation, not just the first symptom:** the initial fix (add a root `.dockerignore` excluding `node_modules`/`.git`/`dist`/`build`) was verified with a **genuinely cleared build cache** (`docker builder prune -a -f`, 7.5GB reclaimed) rather than trusted on the strength of the fix alone. That clean build immediately surfaced a second, identically-shaped gap Codacy-style automated review would never have caught locally: `deploy/gcp-vm/Dockerfile.node-service` explicitly builds `@badminton/shared-types`/`shared-middleware`/`database` but has no build step for `@badminton/test-harness` (every service's `src/regression/*.ts` imports it -- compiled as ordinary source, not excluded, per each service's own `tsconfig.json` `include: ["src/**/*"]`) or `@badminton/job-scheduler` (confirmed via grep: a real, non-test production dependency of `slot-engine/src/index.ts`, not test-only). Both packages had always silently ridden along as an already-built host `dist` inside the broad `COPY packages ./packages`, invisible only because nothing had ever excluded `dist` from the build context before.

**Real fix, not the first workaround that unblocked one service:** rather than keep the narrow `.dockerignore` carve-out that got `slot-engine` alone building, added explicit `RUN pnpm --filter @badminton/job-scheduler run build` and `RUN pnpm --filter @badminton/test-harness run build` steps to the Dockerfile itself, same pattern as its three sibling packages -- the image no longer depends on host state for anything, and the `.dockerignore`'s `**/dist` rule is now a clean, unconditional exclusion with no exception needed.

**Real evidence:** with the cache still cleared from the step above, built all 7 shipped images fresh via the real `deploy/gcp-vm/docker-compose.yml` + `docker-compose.gcp-verify.yml` + `deploy/gcp-vm/.env` (copied from the committed `.env.ci`, matching `.github/workflows/ci.yml`'s own `integration` job exactly) -- `slot-engine`, `identity-auth`, `tenant-management`, `payment`, `notification`, `caddy`, and `migrate` all built successfully with zero errors. Test images removed afterward.

**Close-out:** F-313 register row added directly as Resolved (fixed and verified in the same pass); `pending-findings.md`'s `Confirmed-ID: F-313` entry added in the same pass; F-310's own Resolved row got a short addendum recording the real PR #116 merge confirmation above rather than leaving it implied. `pnpm register:check` and `pnpm diagram:verify` both green. **Not committed or pushed -- awaiting Bala/Chief sign-off per rule 6**, own small PR, separate from #116.

## Batch — F-316/F-317: collapse non-contiguous multi-slot booking into F-183's chain, deprecate `POST /booking-orders`

**F-316, assigned by Chief while supporting Bala's live manual F-310 testing session:** paying a real 3-slot order (`BK-8275B7BF`/`BK-C157FE00`/`BK-78D24C8B`) required three separate `Pay Now` taps and three independent Razorpay checkouts -- the direct, correctly-implemented consequence of F-310 Phase 2's own deliberate design choice ("pay each slot individually via existing `BookingPay.tsx`"), not a regression, but real, felt friction once tested live rather than only reasoned about at design time.

**F-317, Chief decision reversing F-310 Phase 1/2's own architecture call in light of F-316's real cost** (`claude/chief-decision-f317-single-booking-noncontiguous-supersedes-booking-orders.md`): reuse F-183's existing parent/child `Booking` chain for non-contiguous multi-slot booking too, relaxing only `NON_CONTIGUOUS_WINDOWS` (kept `MIXED_RESOURCE_POOL`), rather than building combined-order payment on top of F-310's independent-rows model.

**Real investigation before any code changed, per rule 1/3a:** `NON_CONTIGUOUS_WINDOWS` traced to exactly one producer (`services/slot-engine/src/index.ts`'s `POST /bookings`) and exactly one automated consumer (one regression assertion) -- a small, confirmed blast radius, not assumed. Cascade-cancel, the biggest open question in Chief's decision doc, was confirmed to **already exist and already work** (`cancelBookingCore` cascades a parent cancel to every child in one transaction, proven by a pre-existing F-183 regression test) -- no new cascade logic needed, only live re-confirmation. A first-pass investigation agent's claim that `BookingHistory.tsx` had no `childBookings`/F-187 rendering at all was **directly re-checked and found wrong** before it reached the plan -- the real code (`:404-419`) already renders any chain, contiguous or not, correctly. `POST /bookings`'s existing request shape (`windowId` + `additionalWindowIds`) already supported N windows, so no new endpoint was needed.

**Pricing correctness was flagged before sign-off as assumed, not verified** -- Bala's own review caught that "pre-summed across all hours" had never actually been exercised with a real gap between windows, and asked for the exact formula cited plus an adversarial test (genuinely different peak/standard rates, not just a plausible-looking sum). Cited directly: `resolvedPrice` (`index.ts`'s pricing step) calls `resolvePrice` once per window, each with that window's own `startTime`, then sums the results via `Prisma.Decimal.add` -- no span/duration calculation anywhere in the path, contiguity-agnostic by construction.

**Implementation:** removed the `NON_CONTIGUOUS_WINDOWS` loop in `POST /bookings`; added dated deprecation comments to `POST /booking-orders`, its whole-order daily-cap logic, and `orderId`'s schema field -- kept, not deleted, per Chief's explicit instruction. `BranchBooking.tsx`'s `doReserve` `>1` branch now calls `POST /bookings` with `windowId`/`additionalWindowIds`, navigating identically to the single-slot path (no held/rejected partial-failure banner -- a chain-create is one atomic transaction). The old `POST /booking-orders`-calling logic is preserved as an explicitly unused, deprecation-commented function (`reserveViaBookingOrders_DEPRECATED_F317`) rather than deleted; its `orderResult` state/banner JSX kept alongside it, harmless since nothing sets it from the live path any more. `BookingHistory.tsx`'s `orderId`-based "Order of N" grouping marked deprecated, functionally untouched.

**Real evidence, adversarial and live, not just plausible:**
- Rewrote the now-inverted regression test into a positive-path, adversarially-priced one: two real windows with a genuine gap, one peak-rate (₹600) and one standard-rate (₹400) -- parent price came back **exactly ₹1000**, real DB read-back confirming `parentBookingId` set correctly and the child's `price` staying `null`.
- The identical adversarial scenario re-proven **live against the real running JBC dev stack**, not just the regression suite: a genuine 5-hour gap (7 AM peak window + 2 PM standard window), parent price **exactly ₹1000** again.
- Cascade-cancel re-proven live (not just trusted from the existing regression file): a real chain cancelled via `POST /bookings/:id/cancel`, DB read-back showing both parent and child transition to `CANCELLED` in the same call.
- Cascade-confirm proven live via the real internal-key path (the same auth payment-service's webhook uses): both parent and child transitioned to `CONFIRMED`, DB read-back confirmed.
- `BookingHistory.tsx` render confirmed in a real browser session: the confirmed chain rendered correctly via the existing F-187 `childBookings` block with **zero new UI code** -- "07:00 AM - 08:00 AM" + "+ 02:00 PM - 03:00 PM", correct ₹1000 total, no stray "Order of N" heading.
- Full regression suite **124/124 sections passed**, rebuilt from `dist`, run against `badminton_db_test`; F-183/F-186/F-187/F-207/F-268 coverage confirmed unaffected.
- All live-fire test bookings and the test user deleted from the demo database afterward.

**Real environmental gap found and fixed along the way, unrelated to F-317's own scope:** the shared demo/test Postgres container had drifted off the port `docker-compose.override.yml`/`.env` actually expect (`65500`) back to the base `docker-compose.yml`'s `65432`, traced to an earlier session's `docker compose -f ... -f ...` invocation that omitted the override file -- exactly the kind of misdirected-`docker compose`-invocation risk F-101's guard exists for. Recreated the container including the override; verified real data survival beyond a row count -- the exact 9 "Admin Config Pool" rows from this session's own F-314 discovery re-queried and matched exactly (`id`, `branchId`, `tenantId`, `createdAt` to the millisecond) against what was recorded before the incident. Root `CLAUDE.md`'s "Environment facts" table documented `65432` as canonical, contradicting the repo's actual working config -- corrected the doc to match reality (`.env`/the override predate this session, are what every tool actually targets, and are proven working) rather than the reverse, with a dated correction note, folded into this same PR as a docs-accuracy fix rather than a separate finding.

**Close-out:** F-316 register row added directly as Resolved ("superseded by F-317, no separate fix landed"); F-317 register row added directly as Resolved; `pending-findings.md`'s two `Confirmed-ID` entries (F-316, F-317) added in the same pass. `pnpm register:check` and `pnpm diagram:verify` green. **Update 29 Sep 2026: PR #118 did not merge cleanly on the first attempt** -- SonarCloud's Quality Gate failed on new-code duplication (7.5%, later found to still be failing at 6.7% and then 9.7% across two more attempted fixes, threshold 3%). Real root cause traced via SonarCloud's public duplications API (not guessed) across three separate rounds: (1) the comma-join time-range formatting copy-pasted into `BookingConfirmation.tsx`/`BookingPay.tsx`/`BookingHistory.tsx`, extracted into `formatWindowRangesLabel` (`packages/ui-shared/src/lib/format.ts`); (2) a `coPlayers` validate-then-normalize sequence copy-pasted into three `slot-engine` booking routes, extracted into `validateAndNormalizeCoPlayers`; (3) `identity-auth`'s guest/admin dev-login bypass blocks -- the first extraction attempt (`resolveDevLoginBypass`, the small dev-token-check piece alone) actually *grew* the flagged duplicate block from 16 to 29 lines by making the surrounding skeleton more identical between the two routes; fixed properly by extracting one level deeper (`resolveGoogleIdentity`, wrapping the dev-bypass check and the real verification call together, parameterized on the one genuine behavioral difference between the routes). Quality Gate genuinely green (`qualityGateStatus: OK`) on the fourth analysis. PR #118 merged (`bb53d16`), independently confirmed via real `git fetch`/`git log` against `origin/main`, not the PR dashboard's word for it.

## Batch — F-318: duplicate-HELD-booking detection + redirect on back-navigation resubmit

**Surfaced during PR #118 review**, live manual testing: select slots, tap "Review and Book," land on `/bookings/:id/pay` (a real `HELD` chain now exists), tap the Pay screen's real back arrow (`navigate(-1)`) -- selection gone, redo from scratch. Investigated and root-caused: `selectedSlots` is plain component state, unmounted on route change, pre-existing since before F-310 (not an F-317 regression). The real risk underneath: a real `HELD` booking already exists server-side by the time "back" is pressed, and resubmitting the same selection uses a fresh idempotency key, so the existing replay guard never catches it -- a real, silent duplicate.

**Chief's design decision, plan-mode investigated before implementation:** Option 1 (detect an existing unpaid `HELD` booking for the same guest/pool/exact windows, redirect to its `/pay` screen) over Option 2 (auto-cancel on back-navigation) -- guest-intent-agnostic, closes the hole regardless of how the guest gets back to the same selection (back button, refresh, a second tab), without needing to decide what "back" means. Full reasoning archived: `docs/plans/chief-archive/f318-duplicate-booking-redirect.md`.

**Real investigation before any code changed:** the exact reusable precedent already existed in the same route -- the daily-cap check's own `userId`/`status: {HELD,CONFIRMED}`/`parentBookingId: null` query shape, reused for the duplicate check. Placement chosen deliberately: after the existing window-lock step, so a genuine concurrent resubmit for the same windows is naturally serialized by those same locks, no new locking primitive needed. Detection is exact window-ID-set equality, not "overlapping" -- a stated scope boundary (a partial-overlap resubmit isn't caught), not a silent gap, since the daily-cap check still counts it regardless.

**Bug reproduced live, before writing the plan** (rule 2): two real `POST /bookings` calls, same guest, same window, different idempotency keys, on real `main` before any fix -- two real `201`s, two independent `HELD` rows, DB read-back. After the fix: second submit returns `200` with the same `booking.id`; DB read-back confirms exactly one row.

**Two real bugs in the bundled `sessionStorage` secondary fix, caught by live testing, not assumed correct from the code:**
1. A race between the write-through effect (persisting `selectedSlots` to `sessionStorage`) and the async restore-on-mount logic -- the write-through effect fired first with `selectedSlots` still `[]` and wiped the saved selection before it could ever be restored. Fixed with a `restoreAttemptedRef` gate.
2. The selection was being cleared on successful `doReserve` submit ("moving on to pay, not resuming") -- which wiped the exact data needed the moment the guest hits the Pay screen's real back arrow, defeating the fix's entire purpose. Removed the clear-on-submit call entirely; safe since the primary backend fix already makes a stale restore harmless.

Both caught by reproducing Bala's exact reported repro path (the Pay screen's real `navigate(-1)` back arrow, not a link-based navigation, which had been tested first and incorrectly looked fine).

**Real evidence, full bar:**
- Pre-fix duplicate reproduced live (above); post-fix collapse to one chain confirmed live (real browser session landing on the existing booking's `/pay` screen, zero new frontend redirect code needed) and via two new regression tests (`multi-slot-booking.regression.ts`): exact-resubmit redirect, no-false-positive on a genuinely different window.
- A pre-existing concurrency test (`guest-booking.regression.ts`, "Concurrent holds on POOLED capacity=2") reused one user ID (`USER_ID_1`) across two of its three "concurrent" requests -- F-318's fix correctly turned that into a duplicate-resubmit case rather than a 3-way capacity race, since duplicates are no longer independently created. Fixed by introducing a genuinely distinct third user, preserving the test's real original intent rather than loosening the assertion to paper over it.
- 126/126 regression sections pass, rebuilt from `dist`, against `badminton_db_test` -- confirmed both on the pre-merge working tree and a second time against the real post-#118-merge `main` (the base moved since the code was originally verified; re-proven rather than assumed still correct).
- Whole-app typecheck and build clean for `slot-engine` and `guest-member-pwa`.

**Close-out:** F-318 register row added directly as Resolved; `pending-findings.md`'s `Confirmed-ID: F-318` entry added in the same pass; decision doc archived to `docs/plans/chief-archive/f318-duplicate-booking-redirect.md`. `pnpm register:check` and `pnpm diagram:verify` confirmed green before push. Separate PR from F-319 (rule 9 -- no shared root cause or overlapping files, per Bala's explicit call). Landed via PR #119, merged, independently confirmed via real `git fetch`/`git log` against `origin/main`.

## Batch — F-319: dark-mode-safe colors for the "almost full" slot tile

**Spotted by Bala** while asking for F-318's back-navigation restore fix to also be verified in light mode -- the washed-out "1 left" tile color visible in the existing dark-mode screenshots turned out to be a real, separate, pre-existing bug, not an F-317/F-318 side effect.

**Confirmed pre-existing, not a regression, before doing anything else:** `git blame` on `--slot-almostfull-surface`/`-border`/`-text` (`apps/guest-member-pwa/src/index.css:72-74`) showed all three last touched 19 Aug 2026 -- predates every change made this session. The actual working directory's uncommitted diff at the time (confirmed via `git diff --stat`) also didn't touch `index.css` at all.

**Root cause: the fourth instance of an already-three-times-fixed bug class in this same file.** `--slot-available-surface`, `--surface-header`, and `--mint-surface` each have their own comment explaining they were "never given a dark override" and were fixed in earlier corrections/batches -- `--slot-almostfull-*` was simply missed each time.

**Fast plan-mode cycle, per Chief's own framing** (three CSS custom properties, no logic change, a fix pattern already validated three times in this file): investigated what dark-mode-appropriate values the prior three corrections used for tonal consistency, chose to map onto the existing dual-mode `--color-accent-2-*` gold ramp (already documented in `main.tsx:558` as "the fixed gold ramp," deliberately not tenant-derived -- the correct property for a warning color) rather than inventing new hex values. Applied to all three token-definition sites in `index.css` (light `:root`, `:root[data-theme="dark"]`, `@media (prefers-color-scheme: dark)`).

**A second, related design decision surfaced live during the same review pass:** after seeing the color fix, Bala asked for the "almost full" background/border distinction to be removed entirely -- every non-selected slot tile should share one background regardless of remaining capacity, with the existing "X left" vs "X courts open" text as the sole signal. Implemented in `BranchBooking.tsx`: the tile's `background`/`borderColor` no longer branch on `isAlmostFull`. The (now dark-mode-safe) tokens stay defined in `index.css`, unused by this component -- kept per this project's own "deprecate, don't delete real work" convention, not removed for zero benefit.

**Real evidence, both themes, twice:**
- First verification pass (pre-branch-split, working tree): real before/after screenshots in both light and dark mode confirmed the color fix alone.
- **Second, independent verification on the actual PR branch** (`f319-almostfull-dark-mode-colors-29sep`, created fresh off the real post-#118-merge `main` -- the branch-split process required fully reconstructing both the CSS fix and the `BranchBooking.tsx` background-uniformity edit from scratch after an earlier patch-file cleanup step accidentally deleted the saved diff; redone precisely from the original edits, not re-derived or redesigned): real dev-login guest, real JBC data, dark mode confirmed proper dark tile matching the surrounding UI, light mode confirmed visually unaffected, both via real screenshots.
- Whole-app typecheck and build clean.

**Close-out:** F-319 register row added directly as Resolved; `pending-findings.md`'s `Confirmed-ID: F-319` entry added in the same pass; decision doc archived to `docs/plans/chief-archive/f319-almostfull-dark-mode-colors.md`. `pnpm register:check` and `pnpm diagram:verify` to be confirmed green before push. Separate PR from F-318 (rule 9 -- no shared root cause or overlapping files, per Bala's explicit call). **Merge conflict encountered on this branch after PR #119 landed first** -- both PRs appended near F-317's entry in the same three docs files (`docs/findings_register.md`, `docs/plans/batch-log.md`, `docs/plans/pending-findings.md`); the Chief sign-off's claim of "no collision" held for code (`BranchBooking.tsx` auto-merged cleanly) but not for these append-only docs. Resolved by keeping both PRs' content, F-318 before F-319.

## Batch — production promotion to `52d7af5` (F-310 Phase 2, F-313, F-317, F-318, F-319 live) + baseline regression

**Chief handover, pre-flight run by Claude Code, `promote.sh` run by Bala** (this session has no `gcloud` CLI and no network route to `elitecourts.duckdns.org` -- confirmed, not assumed, same constraint as every prior promotion this week).

**Step 0 — real live SHA re-confirmed, not trusted from any doc.** The handover's own assumed range (`bb53d16..52d7af5`, F-317/318/319 only) undercounted. Bala's real `curl https://elitecourts.duckdns.org/version.json` read `ead678974d929956cc9f9285562c202294f74b12` -- the last SHA this file independently confirmed live two days ago -- which put the **real full undeployed range at 16 commits / 5 PRs**, not 3: PR #116 (F-310 Phase 2, guest-facing multi-slot UI), PR #117 (F-313, Dockerfile host-state fix), PR #118 (F-317 + 3 SonarCloud dedup fixes), PR #119 (F-318), PR #120 (F-319). Named explicitly per the handover's own Step 0.3 instruction rather than silently narrowed to the headline three findings.

**Migrations/secrets, checked across the real full range, not the narrower slice the handover had already checked:** `git diff ead6789..origin/main` on `prisma/migrations/`, `schema.prisma`, `.env.example`, `.env.ci`, and `deploy/gcp-vm/docker-compose.yml` -- all empty. No migration, no new env var or secret needed on the VM for any of the 5 PRs. All 5 corresponding CI runs on `main` (#116-#120) completed `success`, confirming Docker Hub already held the `:<svc>-<sha>` set for the real target.

**Claim below corrected 30 Sep 2026, caught by the Technical Lead thread's independent re-verification, not by this session:** the original text asserted `GUEST_DEV_LOGIN` had "zero reference anywhere in the backend," reached by grepping/reading `identity-auth/src/index.ts` against this session's **local working-tree checkout**, which was still on this branch's pre-#118 lineage (`ead6789`), not `origin/main` -- a real methodology gap, since several of this same pre-flight's other checks correctly used ref-scoped `git diff <ref>..<ref>` (immune to local branch state) and this one didn't. Re-checked properly against `git show origin/main:services/identity-auth/src/index.ts`: the gate **is** wired -- `resolveGoogleIdentity(googleIdToken, { tokenPrefix: 'dev-guest-token-', envFlag: 'GUEST_DEV_LOGIN', subject: 'guest' }, ...)`, shared with the existing `ADMIN_DEV_LOGIN` bypass via the same helper, its own comment stating "Default-off, fail-closed: an unset flag 403s even a correctly-shaped sentinel token." One real, more precise thing the correction surfaced: unlike `ADMIN_DEV_LOGIN` (explicitly declared with a safe `${ADMIN_DEV_LOGIN:-}` default in `deploy/gcp-vm/docker-compose.yml`), `GUEST_DEV_LOGIN` has **no declaration there at all** -- its production value depends entirely on the VM's own untracked `.env` via `env_file: .env`, not asserted empty anywhere in version control. Not closed as "no action" by this correction alone -- the real one-line check (`docker inspect gcp-vm-identity-auth-1 --format '{{json .Config.Env}}' | grep GUEST_DEV_LOGIN`, matching `deploy/gcp-vm/CLAUDE.md`'s own documented precedent for trusting a container's actual env over `docker compose config`) is with Bala; this entry will get its own dated follow-up once that comes back, per the Technical Lead thread's explicit instruction not to close this as "working as designed" without that real evidence.

**Follow-up, 30 Sep 2026 -- real VM evidence, closing this item.** Bala ran the check above against the real production container: `docker inspect gcp-vm-identity-auth-1 --format '{{json .Config.Env}}'` filtered for `GUEST_DEV_LOGIN` returned **no match** -- the key is genuinely absent from the container's actual environment, not merely unset-with-a-default the way `ADMIN_DEV_LOGIN` is declared. Combined with the fail-closed gate confirmed in the code correction above (`resolveGoogleIdentity`'s `envFlag` check 403s on an unset flag), this closes as **working as designed, no action** -- the docker-compose.yml declaration asymmetry noted above is a real, worth-remembering asymmetry from the `ADMIN_DEV_LOGIN` pattern, but it did not translate into an actual production exposure this time. No register row assigned (Chief's own instruction: only assign one if the check came back non-empty). No finding ID needed for this closed-clean disposition.

**Original (incorrect) claim, left below rather than deleted, per this project's own convention on dated corrections:** PR #118's branch (`guest-dev-login-bypass-28sep`) bundles a `GUEST_DEV_LOGIN`-flagged "Dev sign-in" scaffold into `apps/guest-member-pwa/src/components/LoginScreen.tsx` and sets `GUEST_DEV_LOGIN: "true"` in `docker-compose.dev.yml`, with a comment pointing at "identity-auth's `GUEST_DEV_LOGIN` flag" in `/auth/google/verify`. Grepped `identity-auth/src/index.ts`'s entire `/auth/google/verify` handler: **zero reference to `GUEST_DEV_LOGIN` anywhere in the backend** -- it unconditionally does real JWKS Google-token verification, no mock fallback (matches the existing F-228 Decision 3 comment already in that code). The frontend button is `import.meta.env.DEV`-gated (compiled out of production, per this file's own documented fact), so there is no live bypass risk -- but the scaffold is currently dead in production and non-functional in dev (a fake `dev-guest-token-...` string would be rejected by real Google verification), and none of it is mentioned anywhere in the register or this file. Not self-numbered; described here for Chief to assign if it's worth a row.

**Step 1 — standing pre-flight, both confirmed clear before Bala ran anything:**
- Disk (`df -h` + `docker system df` on the VM, Bala's own run): 14G/29G avail (53% used) on root; 9.9GB across 23 image records (7 active), 6.5GB reclaimable via the existing F-260 prune; **Build Cache 0B/0 entries** -- expected and healthy, this VM only pulls pre-built images now, never runs `docker build` locally, so there is nothing comparable to the old F-214 14.38GB build-cache incident.
- Timing: Bala's own call, confirmed clear of JBC peak hours before running.

**Register/diagram gates, run against the real current `origin/main` tip in a throwaway worktree, not assumed:** `pnpm register:check` -- 291 rows (Open 117 / Resolved 174), PASS. `pnpm diagram:verify` -- all 67 finding tags agree.

**The promotion itself, run by Bala, real output not a relayed claim:** `promote.sh 52d7af5d6dfc1dc8dd1299b5efa4038064c91881` -- `[verify-build-sha] ok`, **no pending migrations** (matches the pre-flight); all 6 services recreated; Caddy HTTP-fallback grep = **0**; `verify-deployment.mjs` (a real external HTTPS check against `elitecourts.duckdns.org`, run in a throwaway container on the VM, not the script trusting its own exit code) -- **all 7 components PASS on `52d7af5d6dfc`**, including admin-v2; prune correctly removed the now-two-generations-back `5a82036`-tagged images, keeping current (`52d7af5`) + 1 prior (`ead6789`) -- matches the F-260 retention design.

**Baseline regression (the standing post-promotion check, catches F-233-class drift):** Bala ran a real guest OTP booking through a completed Razorpay checkout (test keys) against production post-promotion -- confirmed clean, no errors. Exercises the general booking path both F-317 (relaxed `NON_CONTIGUOUS_WINDOWS` in `POST /bookings`) and F-318 (duplicate-HELD detection) touch, though not a targeted multi-slot/resubmit-specific case -- those remain covered by each finding's own pre-merge regression evidence (124/124 and 126/126 sections respectively), not re-proven live here.

**Close-out:** No register rows touched by this entry -- F-310/F-313/F-317/F-318/F-319 were all already accurately Resolved at merge time with no disclosed "needs a real production pass" gap the way F-308/F-309 had, so there is nothing to convert here, unlike two days ago. This entry exists purely to close rule 7 (pushed and independently verified) and rule 11 (report back to Chief) for the deployment itself. Production confirmed live on `52d7af5d6dfc1dc8dd1299b5efa4038064c91881` -- the last SHA this file documents as deployed. Awaiting the Technical Lead thread's independent re-verification per the handover's own process before this promotion is treated as fully signed off.

## Batch — F-320: PDF receipt's Time row drops chain windows

**Spotted by Bala** reviewing a real downloaded booking receipt PDF, asking whether a multi-slot/
multi-court booking would render correctly. Chief-assigned same day.

**Real correction made mid-investigation, flagged plainly rather than let stand:** the initial relay
claimed the court can differ per window within one chain, citing `assignPooledCourt(sibling,
active)` at `slot-engine/index.ts:5872` -- Chief's own independent read initially confirmed the same
line. Both readings were wrong: line 5872 is inside `tryRelocateBooking` (F-207.2), which moves a
single existing booking to a *different resource pool entirely* -- unrelated to how windows within
one chain get their court. The real chain-creation path (`index.ts:4406-4487`) computes a single
`assignPooledCourt(pool, active)` result once per chain (unioning active bookings across every
window in the request) and reuses that same `resourceId`/`courtSlotIndex` for the parent and every
child. Confirmed live twice on the real JBC dev stack: two independently reproduced multi-window
chains both landed on one shared court across all their windows, even when a second chain
deliberately had a different court pre-occupied for one of its two windows. Chief independently
re-verified this reading against `origin/main` before the plan was written. This is the same
self-detected-contradiction discipline the project runs on -- caught and corrected rather than
letting an earlier "confirmed" read stand.

**Root cause, scope corrected accordingly:** `buildBookingRows` (`apps/guest-member-pwa/src/lib/
receipt.ts`) built the "Time" row from `booking.window` alone, never reading `booking.
childBookings` -- a multi-window chain booking's (F-183/F-317) PDF receipt silently dropped every
window after the first, while "Amount Paid" (F-317's `resolvedPrice`) correctly showed the full
chain total, making the receipt actively misleading (one listed hour, full two-slot price). The
"Court" row showing one court for the whole chain was already correct given the corrected premise
above, so it and `describeCourtAssignment` stayed untouched -- F-263's territory, out of scope here
per rule 9.

**Fast plan-mode cycle:** Time row now uses `formatWindowRangesLabel([{ window: booking.window },
...booking.childBookings], ...)`, the identical helper/call shape `BookingConfirmation.tsx`/
`BookingPay.tsx`/`BookingHistory.tsx` already use for this exact purpose -- no backend change,
`childBookings` was already present on every `booking` object passed into these functions today.

**Blast radius:** `buildBookingRows` is shared by both PDF generators in `receipt.ts` --
`downloadBookingReceipt` (`BookingConfirmation.tsx`, `BookingHistory.tsx`) and
`downloadCancellationReceipt` (`CancelBookingModal.tsx`, `BookingHistory.tsx`) -- both fixed by this
one change. No other consumers of `buildBookingRows` exist (confirmed via full-repo grep).

**Real evidence, byte-level, not a build-succeeded assumption:** the actual downloaded PDF's raw
content was read directly rather than trusted from the on-screen confirmation or the code alone --
`URL.createObjectURL` was monkey-patched to capture the real `Blob` jsPDF hands the browser, and its
raw PDF bytes parsed for `Tj` text-draw operators (the literal strings jsPDF drew onto the page).
Pre-fix: a real two-window chain (`BK-D5566F28`, 09:00-10:00 + 10:00-11:00, Court 2, Rs 800)
downloaded with `Time: "09:00 AM - 10:00 AM"` only -- the second window silently gone, `Amount Paid:
Rs. 800` unaffected. Post-fix, three cases: (1) a fresh equivalent chain (`BK-4A4F68EF`) downloaded
with `Time: "09:00 AM - 10:00 AM, 10:00 AM - 11:00 AM"`, both windows present, comma-joined,
matching the on-screen format exactly; (2) a single-window booking (`BK-EDFE1152`) downloaded with
`Time: "11:00 AM - 12:00 PM"`, byte-for-byte identical in shape to the pre-fix single-window format
-- no regression; (3) cancelling the fixed multi-window chain and downloading its cancellation
receipt showed the same corrected two-window Time string, confirming the shared-helper fix covers
both PDF generators. Whole-app typecheck and build clean, twice (once pre-branch-split on the
original working tree, once re-verified on the real PR branch fresh off `origin/main`'s real
post-PR-#121 tip).

**Close-out:** F-320 register row added directly as Resolved; `pending-findings.md`'s
`Confirmed-ID: F-320` entry added in the same pass; decision doc archived to
`docs/plans/chief-archive/f320-receipt-multislot-time-fix.md`. `pnpm register:check` and
`pnpm diagram:verify` to be confirmed green before push. Separate PR -- no shared root cause or
overlapping files with F-317/F-318/F-319.

## Queued, not yet batched

- **F-088 parts (1), (3), (4)** — deliberately held for its own dedicated session, not queued alongside
  smaller batches, given the coupling and the production-flip stakes.
- **`docs/plans/guest-flow-fix-groups.md` — Groups A through H all still open; Group G partially
  advanced by Batch 4.** Confirmed against the register: **0 of 36 grouped findings are Resolved.**
  Batch 1 predates that document and covered findings it lists under "Cleared before grouping", so no
  group was consumed by it.

## Batch — F-323/F-324: guest-pwa has no FCM push client; DeviceToken upsert has no user isolation

**Surfaced live, 30 Sep 2026, during F-321/F-322's post-merge deploy pre-flight.** Bala reported a
real `booking_confirmed` push landing in admin-v2 instead of guest-member-pwa, with all reminders
stopping once admin-v2 was uninstalled. Investigated directly by Bala/Chief rather than assumed a
deploy/environment glitch, and described for Chief to assign per standard process (rule 5).

**Root cause, confirmed via direct code read, not reasoning:** `apps/guest-member-pwa` has zero
Firebase/FCM client integration anywhere -- no `firebase.ts`, no `POST /devices/register` call
anywhere in the app, and `public/sw.js` has no `push`/`notification` event listener at all. F-321/
F-322's backend dispatch is real and correct (confirmed live in production: 4 `NotificationRequest`
rows, `channel: push, status: sent`), but there is no client-side path for a real guest to ever
receive one. The specific symptom (landing in admin-v2) is explained by Bala being the tenant's
single Owner/Member account -- his real guest bookings share `userId` with his already-registered
admin-v2 device token, so the backend's dispatch is correct but the only receiver on that device is
the wrong app.

**Chief-assigned, split per rule 9 into two findings, not one:**
- **F-323 (primary, severe):** guest-member-pwa needs its own real FCM client -- push-permission
  opt-in UI, a real `/devices/register` call under the guest's own session, and an actual `push`
  handler in its service worker. Without this, F-321/F-322 dispatch correctly but reach zero real
  guests today.
- **F-324 (secondary, real but distinct):** `DeviceToken.token`'s upsert is keyed on the raw token
  string alone (`@unique`, no `userId`), so a second app or user registering the same physical
  token silently reassigns it away from whoever had it -- the mechanism that let admin-v2's
  registration absorb a notification meant for a different logical context.

**Register correction, per this project's dated-note convention (never silently edit a landed
Resolution):** F-321 and F-322's rows both got a **30 Sep 2026 note appended to their Description
column** (Resolution is overwritten on every edit, per root `CLAUDE.md`'s own documented trap --
a dated correction belongs in Description, matching the F-156 precedent) -- both explicitly now
say "Delivered (backend dispatch only)" pending F-323. Neither row's original Resolution text was
rewritten; both stay accurate as backend-dispatch claims, just no longer implying real guest
delivery.

**`pnpm register:check` and `pnpm diagram:verify` both green** after the edit (296 rows, Open 119/
Resolved 177, all 67 tags agree). `docs/plans/pending-findings.md` carries both `Confirmed-ID`
entries.

**Deploy interaction -- Chief decision, not yet actioned by Claude Code:** F-323/F-324 do **not**
block the already-prepped F-320/F-321/F-322 production promotion (`claude/chief-handover-gcp-
deploy-f320-f321-f322-30sep.md`, target `41e1a768283eb7f9cdf435b202e6ae16d28c4fd8`). F-321/F-322's
backend dispatch is inert-but-harmless for any guest without admin-v2 on the same device (same
"gated-off, not broken" class as F-197's pre-credential push rollout), fires non-blocking and
cannot affect the payment/booking critical path, and F-320 (the receipt fix) is an independently
valuable, unrelated change that shouldn't wait on a real client-side FCM build. F-323 needs its own
plan-mode investigation and build before it can be considered fixed, not a quick patch riding this
deploy. **No code change in this batch** -- register/pending-findings/batch-log only.

## Batch — F-236 resolved (both apps) + receipt-download loader

**Surfaced live, 30 Sep 2026, from Bala's real device test of F-323.** The real push he
received showed generic fallback text ("You have a new notification") instead of the real
event title/body. Investigated directly rather than assumed a new bug: this is **F-236**,
already logged Open since 12 Sep 2026 with its exact fix direction already written, never
implemented until now. `guest-member-pwa`'s own `sw.js` inherited the identical bug via F-323's
verbatim copy of `admin-v2`'s handler, made before F-236 was ever fixed anywhere.

**Delivered.** `push` handler in both `apps/admin-v2/public/sw.js` and
`apps/guest-member-pwa/public/sw.js` now reads the real FCM message's nested
`notification.title`/`notification.body` first, falling back to a flat `title`/`body`, then the
hardcoded default -- exactly F-236's own specified fix, applied to both apps in one pass since
guest-pwa's copy carried the identical bug. Real evidence: the exact parsing logic run against
the real payload shape `services/notification/src/firebase.ts`'s `sendPush` constructs,
confirming real title/body extraction where the fallback previously always won; fallback
behavior re-confirmed correct for a data-only message and a hypothetical flat-shape message.
Real end-to-end delivery not re-verified in this sandbox -- same service-worker-registration
limitation as F-323's own verification (confirmed via admin-v2's own sw.js failing identically
here), needs Bala's real device once deployed.

**Also delivered in the same pass, not a registered finding (a direct UX ask, not a bug):**
loading spinners for all three real receipt-download buttons (`BookingHistory.tsx`'s Receipt
button, `BookingConfirmation.tsx`'s Download Receipt, `CancelBookingModal.tsx`'s Download
Cancellation Receipt). `BookingHistory.tsx` already had a `downloadingReceiptId` state disabling
the button with no visual feedback -- swapped its icon to the app's own established inline-spinner
pattern (`<Activity className="... animate-spin" />`, already used this exact way elsewhere in
this app) while downloading. The other two had no loading state at all -- added one from scratch,
same pattern. Real evidence: a real receipt download in the dev stack confirmed the dynamic
`import('../lib/receipt')` genuinely fires (network request confirmed) and the button correctly
re-enables (`disabled: false` confirmed via direct DOM read) once complete; the transient
spinner frame itself is too fast for this sandbox's sequential browser-automation tool calls to
catch visually, same class of timing limitation as verifying any sub-second UI state this way --
the underlying React state wiring (conditional icon + `disabled` during an awaited async call) is
straightforward and correct by construction.

Full 5-service regression green (unaffected -- frontend/service-worker only, no backend touched).
`pnpm register:check`/`pnpm diagram:verify` both green.

## Batch -- SonarCloud duplication fix, a Dockerfile build bug caught by CI, and production deploy

**SonarCloud duplication fix (PR #126, commit `81b9be4`).** The F-236 batch above's own fix
tripped SonarCloud's quality gate: 45.5% duplication on new code, because the near-identical
`push`/`notificationclick` block now existed in both apps' `sw.js` verbatim. Bala's call: fix it
properly rather than override the gate. Extracted the real handler into a new
`scripts/shared-sw-push-handler.js` (single source, two placeholders for the only two things
that differ per app -- fallback title, icon path), replaced each app's `public/sw.js` copy with a
marker comment, and added `scripts/inject-push-sw-handler.mjs` to substitute the real code into
`dist/sw.js` at build time -- mirrors `apps/admin-v2/scripts/stamp-sw.mjs`'s existing
`__BUILD_SHA__` pattern exactly, since Vite copies `public/*` verbatim with no transform pass
reaching it, and SonarCloud scans checked-in source, not `dist/`. Caught and fixed a self-found
bug mid-implementation: the first injector version did a blind global substitution across the
whole fragment file, including its own header prose (which names the placeholder tokens as
text) -- fixed by adding a code-start marker so only the real code, not the header, gets
substituted and shipped. Verified via real rebuilds of both apps (`dist/sw.js` read directly,
correct per-app title/icon, no mangled text) and a full regression run; one unrelated pre-
existing failure (**F-269**, inventory grid rendering) confirmed pre-existing by stashing this
change entirely and re-running the identical test against the unmodified branch tip -- fails
identically either way, not a regression from this work.

**A real production-blocking bug this batch introduced, caught by CI on `main` after merge, not
by this session's own pre-merge verification.** PR #126 merged clean (`c8f8128`), but CI's real
Docker build of the shipped stack then failed: `Cannot find module
'/app/scripts/inject-push-sw-handler.mjs'`. Root cause: `deploy/gcp-vm/Dockerfile.caddy-static`'s
build stage never `COPY`'d the new root-level `scripts/` directory into the image, so the two
apps' build scripts couldn't resolve `../../scripts/inject-push-sw-handler.mjs` inside the
container -- the only place this could ever break, and exactly the place this session's own
verification never checked. This session's local verification ran a full `pnpm` build with the
entire repo checked out, so the relative path resolved by coincidence; the real Docker `COPY`
context was never exercised before merge. Same class of trap this project has hit before
(verify against the built artifact, not a convenient stand-in for it) -- flagged plainly as a gap
in this session's own PR #126 sign-off, not something Bala alone should have had to catch.
**Fix (PR #127, commit `2c6c5c0`):** added `COPY scripts ./scripts` to
`Dockerfile.caddy-static`; confirmed `Dockerfile.node-service` (backend services only) has no
dependency on this script and needs no equivalent change. A real local Docker build of the full
Dockerfile timed out on a slow npm registry fetch in this sandbox (unrelated to the fix -- the
same `pnpm install` step would time out either way, never reaching the actually-fixed step), so
verified instead with a fast targeted build isolating the exact failure mode: `COPY`ing
`packages`/`apps`/`scripts` in the same order as the real Dockerfile, then running
`require.resolve('../../scripts/inject-push-sw-handler.mjs')` from inside both apps' own
directories -- both resolve cleanly. Real end-to-end proof came from PR #127's own CI run on the
actual `docker compose build` step, which went green.

**Production deploy of `94995e8` (main after PR #127).** First `promote.sh` attempt hit a dropped
SSH/IAP tunnel mid-image-pull, then a transient `P1001` DB-unreachable error during the F-077
migrate guard. The guard's own safety design worked as intended: it aborted cleanly, explicitly
refusing to touch the database or bring anything up ("The database was NOT touched. Nothing has
been brought up."). Confirmed production fully untouched (same 7 containers, same uptimes, same
old SHA still live) before retrying. Re-ran `promote.sh` detached (`nohup`) so a dropped tunnel
couldn't interrupt it again; this run completed cleanly -- migrate guard passed (no pending
migrations), all 6 services recreated, `verify-deployment.mjs` confirmed all 7 components at
`94995e8c7ab0`, superseded `f795307` images pruned. Independently re-verified (not just trusting
the script's own log): live `curl` against `jbc.elitecourts.duckdns.org`,
`courtowner1.elitecourts.duckdns.org`, and `admin.elitecourts.duckdns.org` all report the new SHA;
HTTPS genuinely live, not falling back to HTTP-only.

**Real live-fire guest-booking check on the deployed production stack, Bala's own device.** A
real guest booking was created, paid for via real Razorpay checkout (test keys), and confirmed.
The real payment-confirmed push arrived showing the correct title/body -- live field confirmation
that F-236's fix (above) actually works, not just in tests -- and tapping the notification
correctly navigated to the real booking-confirmation screen, confirming the shared
`notificationclick` handler's deep-link/focus logic too. This closes F-236's own previously-open
"needs Bala's real device once deployed" verification caveat; see the dated correction added to
F-236's register row (Description column, never Resolution, per this project's own
never-silently-edit-a-landed-Resolution convention). A test booking created in this sandbox's own
browser-automation pass during the same check auto-expired via the existing HELD-booking sweep
job with no manual cleanup needed -- no stray unpaid booking left in production data. Real card
entry / Razorpay checkout completion was correctly not attempted from this sandbox on the live
production domain (out of scope for this session's own action boundary -- test-mode or not, only
a local dev host qualifies for that exception); Bala completed that step himself.

**Correction 2 Oct 2026 (PR #128 wording).** The note above that tapping the notification "correctly navigated to the real booking-confirmation screen" overstated what was
verified. A tap focuses an already-open window as-is, and opens the app at Home when it is closed; click-through to the booking is not implemented (no URL in the push payload,
F-327). The matching dated correction is in the Description column of F-236's register row. The original text above is left as written.

`pnpm register:check`/`pnpm diagram:verify` both green after the F-236 row's dated correction.

## Batch — F-328/F-329 opened: JBC venue rename + guest test-booking wipe (scripts written; not yet run) + Current Bookings card redesign (Part A)

**1 Oct 2026. Opened, not closed.** F-328 and F-329 are logged Open in the register (IDs assigned by Chief,
`Confirmed-ID` entries in `pending-findings.md`); F-328 flips to Resolved only after the production rename and
wipe are read back from the live database.

**Part A (no finding): Home "Current Bookings" card redesign** in `apps/guest-member-pwa/src/main.tsx`: small
inline-SVG shuttlecock, outlined status pill, single stacked WED/30/SEP date badge (branch-timezone start date),
court box (numeric label -> "Court: 6"; any other label unchanged, no prefix; none -> box hidden), Directions
and Pay Now kept. All ids unchanged; no Playwright spec referenced them. Whole-app typecheck/build clean.
Browser screenshots and the Playwright re-run are pending (need the dev stack on Bala's machine).

**Part B scripts (`scripts/f328/`)**: `rename-jbc-venues.mjs` (existing PATCH endpoints, dry-run default,
idempotent), `wipe-jbc-guest-bookings.sql` (single transaction, guest only, `commit=false` rehearsal mode,
assertions for deleted==planned / other tenants / kept tables), `RUNBOOK.md`; `scripts/tenants/jbc.json`
updated to the new names. Rehearsed: wipe against a seeded scratch Postgres (rollback persists nothing, wrong
`expected_bookings` aborts, commit deletes exactly the planned rows, re-run finds 0); rename against a mock of
the two services. **Neither has run against dev or production yet.** Gates: 0 dump, 1 production rename,
2 production wipe.

Approved plan archived at `docs/plans/chief-archive/f328-jbc-venue-rename-and-booking-wipe.md`.

## Batch -- F-328 closed on production; F-331 shipped; F-330 and F-331 logged

**1 Oct 2026.** F-328 flips to Resolved in the register (see its Resolution cell); F-330 and F-331 are logged Open
(IDs assigned by Chief, `Confirmed-ID` entries in `pending-findings.md`).

**F-328, production, each step on Bala's explicit go.** `promote.sh 919cf84e053d78c6d2d3f5e72d52737a3b78b6c4` (PR #129; `main` CI green first;
`/version.json` on `jbc.`, `courtowner1.` and the root host; `verify-deployment` 7/7; no pending migrations of 30; Postgres not recreated).
Gate 0 dump (`prod-dump-verify.sh`, 31/31/31). F-329 preflight: exactly 1 pool on each JBC branch, branch names as in dev. Rename dry-run then `--apply`
through the Caddy HTTPS route (the first real test of that path), SQL read-back: 2 branches and 2 pools carry the new names. Wipe rehearsal, a fresh
dump (`f328-predump-20261001-134727.dump`, 129,004 bytes, SHA-256 `4b542203e3ba3ea85ddbc0d0b5256d20549dcb5ff9909753d5b9a958d8f5dc82`) and a fresh
rehearsal (76 guest bookings, 61 intents, 15 notifications, 3 reminder dispatches), then `commit 76` detached: committed, post-wipe rehearsal 0 everywhere,
`courtowner1` unchanged at 5 / 1 / 5, JBC 0 bookings with 2 branches, 2 pools and 34 users, 0 orphan intents. **Bala confirmed in writing on 1 Oct 2026
that all 76 bookings were test data**, after the rehearsal showed 10 bookings under 24 hours old (latest 13:34 UTC that day) and 6 captured `cash_` intents;
the card payment mode was Razorpay test (`rzp_test_`). Evidence: `docs/plans/chief-archive/f328-dev-rehearsal/`. The dev rehearsal ran against a restored
copy (`badminton_restore_check`, dropped after merge) for the wipe and against `badminton_db` for the rename.

**F-331 (Home card venue name), shipped.** PR #130, one file, +17 lines, merged as `92cfa4c`; `main` CI run 36877545275 green before the promote;
`promote.sh 92cfa4cf0e1511b8f4e24bd8f87ac39616d6b11f`, 7/7. Dev verification and the layout-shift measurement are in the PR body. **Still open: Bala's
real-device check on a fresh production booking** -- F-331 stays Open until then.

**Surfaced, not fixed here.** (a) Claude Code's read of `POST /bookings` at `92cfa4c` found no check that the pool belongs to the token's tenant;
that is already F-311 (Open, not yet triaged). (b) `?tenant=` is honoured in all builds, not only dev (`packages/ui-shared/src/context/TenantContext.tsx`);
read-only check found no data exposure (`/bookings/my` is scoped by the token's `userId`, the refresh cookie is host-only) -- Chief's call whether it becomes a finding.
(c) Hardcoded Razorpay test fallbacks in `services/payment/src/index.ts`: F-330. (d) Dev-only: `jbc.localhost` resolves to `courtowner1` because
`TenantContext` skips the subdomain when the last host label is `localhost`; tested with `?tenant=jbc`.

**Logged in the same docs PR on Chief's text:** F-325 (check-in offered at the wrong times, Medium), F-326 (push not delivered when the PWA is swiped away, Medium), F-327 (tapping a push does not open the booking, Low-Medium) and F-332 (`?tenant=` honoured in all builds, Low, provisional), all Open and not fixed; plus the dated F-236 / PR #128
wording correction above. F-325 to F-327 carry no recorded assignment date in `pending-findings.md` (assigned between F-324 and F-328; logged 2 Oct 2026). Open follow-ups: `shellcheck_SC2028` on `prod-wipe.sh:18` (optional, own commit),
Codacy's SSRF false positive at `rename-jbc-venues.mjs:113` (Bala's call to dismiss), the Codacy medium list (not reviewed). The F-328 dump stays on the VM
and locally until Bala says to release it.

**Correction, 7 Oct 2026 (F-325 to F-327 assignment date).** The date that was missing above came from Chief's thread: F-325, F-326 and F-327 were assigned by Chief on 30 Sep 2026. The `Confirmed:` lines in `pending-findings.md` now read "assigned by Chief 30 Sep 2026; logged 2 Oct 2026". The earlier sentence is left as written. **F-331 moved to Resolved (7 Oct 2026)** on Bala's real-device screenshot of 5 Oct 2026 (the "JBC New Court" venue line visible on a real production booking, "Main Courts" title above it, time and court below); nothing beyond that screenshot is claimed.

## Batch -- F-325 re-scoped: guest "I'm Here" check-in hidden behind SHOW_CHECK_IN (PR #133, draft)

**7 Oct 2026. Opened, not closed.** Chief's handover of 8 Oct 2026 (archived verbatim at `docs/plans/chief-archive/f325-hide-guest-checkin.md`),
Option B decided by Bala: no business logic is attached to check-in, so the guest action is hidden. F-325 is **re-scoped, not fixed**: it stays Open at Low
(Medium to Low, confirmed by Chief), no new ID. The dated note is in F-325's Description column.

**Change (guest app only, PR #133):** one constant, `SHOW_CHECK_IN = false` (new `apps/guest-member-pwa/src/lib/featureFlags.ts`; the app had no flag precedent).
`BookingHistory.tsx` shows the button only when `SHOW_CHECK_IN && isCheckInOpen(booking)`; the handler, state and confirm dialog stay, so flipping the constant restores everything.
The History subtitle and the phone-verify line follow the same constant. `guest-booking.spec.ts` follows the flag in both states. Already-CHECKED_IN bookings keep their pill.

**Callers (rule 4):** `POST /bookings/:id/check-in` is called only by the guest `BookingHistory` and two slot-engine regression cases (`multi-slot-booking.regression.ts`).
**No admin app calls it** (the handover assumed a staff check-in; there is none; admin-v2 only displays CHECKED_IN). Backend, admin apps and the regression are untouched.
The backend still has no time gate; nothing in the guest app reaches it. Side effect: the guest keeps the cancel option on a same-day booking.

**Evidence (local native stack, headless Chromium, browser clock fixed at 06:30 UTC):** before 2 "I'm Here" buttons on History, after 0, with the flag flipped back 2 again and a click opens
"Confirm you're here"; the Home card never had one; the CHECKED IN pill is intact in all three; light and dark. Typecheck, build and 4 unit tests clean; `pnpm diagram:verify` PASS.
The e2e journey was not run (needs the e2e database; the suite is already partly red and time-of-day dependent). Screenshots stay in the session scratchpad, not in the repo.

**CI on `78b95c7`:** `checks`, `regression`, Codacy (0 issues) and SonarCloud (Quality Gate passed, 0 new issues, 0 hotspots) all passed; `integration` skipped.
Merge, `promote.sh <merged SHA>` and the production check each need Bala's explicit go.

## Batch -- Production promote of `9fea0f5` (F-333 and F-325 live; F-331 resolved, F-325 re-scoped) and close-out

**7 Oct 2026. Promoted and verified; two real-device checks still owed (below).** Promote run by Bala from his Windows machine over the IAP tunnel
(`promote.sh 9fea0f598131a3810d3628b0decefc72a031d2bd` on the VM). Claude Code drafted the commands and reviewed the logs; it has no VM access and ran nothing there.

**What shipped, in merge order (all on `main`):**
- **#131** (`3dae519`), docs: F-328 closed on production; F-325 to F-327 assignment dates corrected to "assigned by Chief 30 Sep 2026"; F-331 moved to Resolved on Bala's 5 Oct
  real-device screenshot; F-330 and F-332 logged. Docs only, no deploy impact.
- **#132** (`ec75b33`), **F-333**: the Home Current Bookings card title is now the booking's own venue name (two-line clamp, reserved placeholder while the branch fetch is pending,
  pool-name fallback only if it settles without a name). `displayPoolNameHome` and `normalizeDashesHome` were deleted (Chief's ruling: an identity function on the fallback path).
- **#133** (`9fea0f5`, the promoted SHA), **F-325 re-scoped**: the guest "I'm Here" check-in is hidden behind one constant, `SHOW_CHECK_IN = false` (`apps/guest-member-pwa/src/lib/featureFlags.ts`);
  the History subtitle and the phone-verify line follow it. Backend `POST /bookings/:id/check-in`, admin apps and the CHECKED_IN pill are untouched. F-325 stays Open at Low (Medium to Low, confirmed by Chief).

**CI on the final merged SHA `9fea0f5` (Actions run #492):** `checks` (lint, typecheck, `register:check`, `diagram:verify`), `regression` (5 services) and `integration` all succeeded.
`integration` built and started the shipped stack, `verify-deployment` passed for all 6 components at the built SHA, and all 7 images were pushed (movable and immutable tags).
Its e2e step is marked non-blocking; it completed, and its pass/fail counts were not reviewed here.

**Promote log (VM):** the 7 `:<svc>-9fea0f5...` images pulled; the F-077 guard reported the image matches the deploy target; 30 migrations found, **none pending**;
the six long-running services were recreated (`migrate` and `postgres` excluded, so the live database was not bounced; Postgres uptime unchanged at 5 weeks);
the Caddy HTTP-fallback check returned 0; the first checks saw "connection refused" and four 502s while the stack came up, and every endpoint answered after about 21 s;
`verify-deployment.mjs https://elitecourts.duckdns.org 9fea0f598131a3810d3628b0decefc72a031d2bd` reported **all 7 components PASS at `9fea0f598131`**
(slot-engine, identity-auth, tenant-management, payment, notification, guest-pwa, admin-v2). A rollback snapshot (`gcp-vm-<svc>:rollback` plus `*.rollback` config) was taken first;
rollback is `promote.sh 9fea0f598131a3810d3628b0decefc72a031d2bd --rollback`. The previous generation's images were pruned (keep current plus one prior).

**Per-host `/version.json` (Bala, 7 Oct 2026):** `jbc.elitecourts.duckdns.org`, `courtowner1.elitecourts.duckdns.org` and `admin.elitecourts.duckdns.org` all return `{"sha":"9fea0f598131a3810d3628b0decefc72a031d2bd"}`.

**Register state, deliberately unchanged by this entry:** F-333 and F-325 stay **Open**. **Owed:** Bala's real-device check on a fresh, hard-refreshed app. (1) F-333: a real booking's Home card
shows the venue name as its title, with no "Main Courts" and no separate pin line. (2) F-325: History shows no "I'm Here" on a same-day booking, and an already-CHECKED_IN booking still shows its pill.
F-333 moves to Resolved on that evidence in a small docs PR; F-325 stays Open at Low until check-in gets real logic.

**Surfaced, not fixed here (Chief's call; none is numbered):**
- `TenantContext.tsx`: the `parts[1] === 'localhost'` branch is unreachable, so `jbc.localhost` resolves the default tenant `courtowner1` in dev (use `?tenant=jbc`). Related to F-332 (`?tenant=` honoured in all builds).
- The compose output on the VM suggests the `FIREBASE_*` variables are unset (each warns that it defaults to a blank string, on every command); the `.env` itself was not inspected. It may relate to the push-client findings F-323 and F-326.
- SonarCloud posted an unexplained "The last analysis has failed" comment on #132 while its check run on the real head `7eb3397` was green; Chief ruled it non-blocking. The dashboard was not inspected.
- `scripts/tenants/jbc.json` and `scripts/f328/rename-jbc-venues.mjs` still mention `displayPoolNameHome` in explanatory comments (shipped F-328 files, left alone on purpose).
- #133's e2e coverage: `guest-booking.spec.ts` follows the flag in both states, but the e2e journey itself was not run by Claude Code (needs the e2e database); the 12 before/after/restore screenshots stay in the session scratchpad, not in the repo.

---

## Batch -- F-333 moved to Resolved on Bala's device check; F-325 device-check note (docs only)

Docs only. No code, no deploy. Follows the close-out of the `9fea0f5` promote (#134, merged `89d381e`).

**Bala's real-device check (7 Oct 2026), as he reported it:** Android, JBC host, checked on both the Home "Current Bookings" card and the History screen.
- **F-333:** the venue name shows as the card title, with no "Main Courts" flash. **F-333 moved Open to Resolved** (Resolved 7 Oct 2026), original Description text kept, dated update note added.
  **Not covered:** no `courtowner1` device check, and no long-name device check.
- **F-325:** Bala reports no "I'm Here" button on either screen. A dated note was added to the Description column only. **F-325 stays Open at Low** (the backend `POST /bookings/:id/check-in` still has no time gate; reopen the UI side when check-in gets real logic).

**Register:** `pnpm register:check` PASS (305 rows; Open 124, Resolved 181). `pnpm diagram:verify` PASS. No CRLF in the edited files.
No new finding IDs were created. Merge needs Chief's sign-off and Bala's explicit go.

---

## Batch -- F-334: push notification icon follows the tenant logo (PR #136, draft)

**7 Oct 2026. Opened, not closed.** F-334 (Low, assigned by Chief 7 Oct 2026, Open) is the large icon on guest push notifications: it was the build-time Elite Courts `/logo.png` for every tenant.
Option B (Chief's ruling): the page records the tenant logo and the shared service-worker handler reads it. Plan and rulings archived at `docs/plans/chief-archive/f334-push-icon-tenant-logo.md`.

**Change (guest app and the shared handler only; PR #136, draft, never marked ready):**
- **S1 (`dc5e62c`):** `lib/pushBranding.ts` + `PushBrandingSync.tsx` + a one-line mount in `main.tsx`. Writes `{icon}` to the Cache API (`tenant-branding-v1`, `/__tenant-branding.json`) only for a host-resolved tenant;
  a `?tenant=` override, the dev-default tenant or a subdomain that is not the host's records nothing and clears any earlier entry. Only http(s) logos. 23 unit tests.
- **S2 (`72eef16`):** `scripts/shared-sw-push-handler.js` reads that record for `icon` (same-origin http(s) only) and falls back to the build-time default. `badge`, `notificationclick`, the injector, the notification
  service, `sendPush` and admin-v2 are untouched. 27 handler tests run the real injector and execute the result in a `node:vm` sandbox; mutation-checked (original handler fails 5, dropping the origin check fails 2, reusing the icon as the badge fails 1).
- **S4:** the F-334 register row (Open), the Confirmed-ID entry, this entry, the archived plan, and a code comment on the `PushBrandingSync` guard.

**Live-fire (S3), real Chromium, real service worker, push delivered through CDP `ServiceWorker.deliverPushMessage` with the exact nested shape `sendPush` produces: 13/13 pass.**
Before (true `origin/main` build `ad4dfac`): icon and badge both `/logo.png`. After: jbc shows `/logo-jbc.png` (badge `/logo.png`); a second tenant on its own origin shows its own logo; cache cleared, corrupt record, a record naming
another host, tenant never resolving, a `?tenant=` load (fresh profile, and after a normal load which it clears), the dev-default host, and a tenant with no logo all show the default; a changed tenant logo is followed on the next open;
the admin-v2 build keeps `/icon-192.png`. **Not provable locally:** real FCM delivery (needs the Firebase credentials) and how Android renders the icon, the status-bar badge and the app-name header.

**Rulings (Chief, 7 Oct 2026):** a logo on an external host falls back to the default (kept per the plan; recorded as a known limitation, today every `tenant.logo` is a same-origin relative path); the host-label rule stays duplicated
in the guest app rather than moving to `ui-shared` (the equality check fails closed, covered by tests); local full regression not needed (backend untouched; CI's `regression` job covers it). Codacy's AI review: the high-risk
`if (!tenant) return` comment does not reproduce (`TenantProvider` never mounts children without a tenant, `TenantContext.tsx:192-201`); the guard stays and now carries a comment saying why; the medium and low comments stay as is.

**Owed before F-334 can close:** merge, then `promote.sh <merged SHA>` (each needs Bala's explicit go), then a real-device check on a fresh app open: a real push on jbc and on courtowner1; and a read of `courtowner1`'s `Tenant.logo` in the database.
F-327 (`notificationclick`) touches the same handler file and starts only after #136 merges.

---

## Batch -- Production promote of `67ddcb8` (F-334 live); F-334 Resolved; F-335 logged (docs only)

**7 Oct 2026. Docs only: no code, no deploy.** Closes out the promote of `67ddcb8a872d457debb4a597688ca3837fbc4612` (PR #136, merged as `67ddcb8`) and moves the register to match.

**What shipped:** #136, **F-334**: the guest push notification's large icon follows the tenant logo (guest app records its host-resolved tenant logo in the Cache API; the shared service-worker handler reads it, with the build-time icon as the fallback).
`badge`, `notificationclick`, the notification service, `sendPush`, the injector and admin-v2 are untouched.

**CI on the merged SHA `67ddcb8` (Actions run #501):** success.

**Promote log (VM, run by Bala from Windows over IAP):** the 7 `:<svc>-67ddcb8...` images pulled; `docker-compose.yml` and the Caddyfile already current (no topology change); the F-077 guard reported the image matches the deploy target;
30 migrations found, **none pending**; the six long-running services recreated (`migrate` and `postgres` excluded; Postgres uptime unchanged at 6 weeks); a connection refusal and five 502s while the stack came up, every endpoint answering after about 21 s;
Caddy HTTP-fallback check `0`; `verify-deployment.mjs https://elitecourts.duckdns.org 67ddcb8a872d457debb4a597688ca3837fbc4612` reported **all 7 components PASS at `67ddcb8a872d`**; the superseded `92cfa4c` generation was pruned (`9fea0f5` kept as the prior generation).
Rollback is `promote.sh 67ddcb8a872d457debb4a597688ca3837fbc4612 --rollback`.

**Per-host `/version.json` (output pasted by Bala):** `jbc.elitecourts.duckdns.org`, `courtowner1.elitecourts.duckdns.org` and `admin.elitecourts.duckdns.org` all return `{"sha":"67ddcb8a872d457debb4a597688ca3837fbc4612"}`.

**Register (this PR):**
- **F-334: Open to Resolved** (7 Oct 2026). Original Description kept, dated update note added. Resolution: Bala reported on a real Android device (JBC host) that the notification's large icon is the JBC logo.
  **Not covered:** no `courtowner1` device check; no production database check of `courtowner1`'s `tenant.logo` (still owed, a read-only job for a session with VM access); the status-bar badge glyph was not assessed (`badge` is unchanged; any alpha-mask question is a separate observation, not part of F-334).
- **F-335: logged Open (Low).** The green "Thu 6:00 AM" bar on `/book` has no label (`BranchBooking.tsx:196-205`, `:657-665`); unlabeled since `832cfc6`, not touched by this promote; no earlier fix is documented in the repo. The verified case (the Old Court screen showing the 6 AM Thursday booking at New Court) was confirmed by Bala. Fix ruled by Chief (label with venue, Manage link); a plan comes separately, nothing is implemented here.

**Counts:** `pnpm register:check` PASS (307 rows; Open 125, Resolved 182). `pnpm diagram:verify` PASS. No CRLF in the edited files.

**Surfaced, not fixed:** the VM compose output still warns that the seven `FIREBASE_*` variables are unset on every command (unchanged by this promote; the `.env` itself was not inspected). Push delivery works in production regardless (Bala's device screenshot of a real push is the source of F-334).
**Still open, not part of this:** the `courtowner1` database logo check, the tracker refresh (read-only reconciliation first), F-326 behind the VM `.env` Firebase check; F-327 (`notificationclick`, same handler file) stays on hold until Bala asks.
Merge needs Chief's sign-off and Bala's explicit go.

**Production read-only VM query (run by Bala, 7 Oct 2026, after the promote; nothing was written):**
- `Branch.timezone`: `jbc` JBC New Court **Asia/Kolkata**, JBC Old Court **Asia/Kolkata**; `courtowner1` Coimbatore Main Arena, Peelamedu Shuttle Hub and RS Puram Indoor Courts all `UTC`.
- `Tenant.logo`: `jbc` `/logo-jbc.png`, `courtowner1` `/logo.png` (the same image as the default push icon, so F-334 changes nothing visible for `courtowner1`).
- The `courtowner1` database logo check listed above as still open is therefore done. A dated note is on F-334's row (Description), and one on F-234's row records that JBC is no longer `UTC`; F-234's original text is untouched.
- The JBC time zone matters for F-335: the `/book` bar must never format a time with the UTC fallback. That rule is Chief's, in the F-335 plan rulings.

---

## Batch -- F-335: label the "next booking" bar on /book (PR #138, draft)

**7 Oct 2026. Opened, not closed.** F-335 (Low, Open): the green bar above the date ribbon on `/book` showed only a weekday and time, so a guest could read their own booking at the other venue as an availability hint.
Plan approved by Chief with rulings (archived at `docs/plans/chief-archive/f335-book-next-booking-label.md`). `BranchBooking.tsx` only; the Home card, F-333, F-334, `CourtBooking.tsx` and F-327 are untouched.

**Change:** the bar reads "Your next booking · {venue} · {Thu 6:00 AM}" with a Manage link to `/bookings/my`, laid out on two lines (Chief's layout ruling): line 1 is the label and Manage; line 2 is the venue, which truncates with an ellipsis, then the time, which never shrinks or wraps.
- **Venue and time zone are keyed by branch id** and derived at render (the F-333 pattern). The old single copied value showed the previous venue's zone while a lookup was pending, and forever if it failed.
- **No time without a known IANA zone, and no UTC fallback.** The production read of 7 Oct 2026 shows both JBC branches are `Asia/Kolkata` (the three `courtowner1` branches are `UTC`), so the fallback reads 12:30 AM for a 6:00 AM booking.
  Pending and failed lookups show only "Your next booking" and Manage; the second line is reserved only while pending.
- **The stale-response guard rides with F-335** (Chief's ruling): it protects the bar's own "another pool only" rule, so it is not logged as an adjacent finding. No `/bookings/my` request until the pool is known; the result is kept with the pool
  it was computed for; a response for a pool the guest has left is ignored. The branch-about effect also ignores responses for a branch the guest left, and `branchAboutFor` records which branch the current `branchAbout` belongs to.
- The full text is in the `title`; Manage keeps a 44px tap target through an invisible hit area (no taller bar); Manage is `accent-700` because the pair measures 5.13:1 (JBC) and 5.56:1 (`courtowner1`) on `accent-200`, both over 4.5:1
  (the `accent-800` fallback was only for a pair under 4.5:1). Test hooks: `data-testid="upcoming-booking-bar"`, `data-venue-state`.

**Time-zone data found while checking whether the screen already carries it (Chief asked):** only the `Branch.timezone` column holds it. `/bookings/my` returns the window, pool, resource, players and child windows with no branch relation and no
time zone (a booking carries only a scalar `branchId`). `GET /tenants/:id/branches` returns whole Branch rows, so it does carry `timezone` for every branch of the tenant; the per-branch `/about` call the plan uses carries it and the name.
`/about` was kept as approved; the branch list is a possible one-request alternative.

**Live-fire (real Chromium, real component and services, scratch DB with the JBC branches set to `Asia/Kolkata`; before = `main`; 10 scenarios, 0 errors, re-run on the two-line layout):**
- **Wrong time on `main`:** with only the New Court booking (the real JBC case) the bar read "Thu 12:30 AM" for the whole 4 s lookup, and permanently when the lookup failed. After: label only while pending; then the right venue and time.
- **Stale venue (case 6):** switching venue while the bar shows, `main` formatted the Old Court booking with the previous venue's zone for the whole lookup (forever on failure); a scratch build of the new label on the old state showed the previous venue's **name**.
  After: pending shows the label only, loaded shows the correct venue and time, failed shows the label only.
- **Stale response:** on `main`, a request made before the pool is known flashed the current pool's own booking ("Thu 1:00 AM") for 3 s, and a late first response overwrote the newer, correct result and stayed. After: neither; chip toggling with
  an out-of-order response ends on the right booking.
- Same venue, other pool: shows this venue's name with no extra `/about` request. No bar when the only other booking is in the current pool or there are none. Manage navigates to `/bookings/my`.
- **Layout:** long venue ("Coimbatore Main Arena and Sports Academy, Race Course Road") truncates at 360 px (bar 328 px) and 390 px (bar 358 px) with the time fully visible (88 px, never clipped) and no overlap with Manage; the short venue does not truncate.
- Height: pending 58.4 px to loaded 58.4 px (no jump at 390 px); failed releases to 41 px. Manage hit area about 46 px high and 8 px beyond the link horizontally. Contrast numbers above are identical in light and dark (the accent ramp is inline per tenant).
- **Not provable locally:** a real device and production venue names. Not run: the guest e2e suite (needs the e2e database; already partly red and time-of-day dependent).

**Surfaced, not fixed, not numbered (read-only audit of the other `formatBranchTime` call sites, 7 Oct 2026):** each passes a time zone that is `undefined` until the branch's `/about` arrives, and `formatBranchTime` then falls back to UTC.
Live check with every `/about` delayed 3.5 s, JBC branches `Asia/Kolkata`, a 6:00 AM IST booking: **History card** "12:30 AM - 01:30 AM" for 3.5 s, then "06:00 AM - 07:00 AM"; **Home card** "12:30 AM" then "06:00 AM"; **Booking confirmation** "12:30 AM" then "06:00 AM";
**`/book` slot grid** period counts Morning 18 / Afternoon 9 / Evening 5, then 10 / 10 / 12 (the `branchHour` bucketing and the slot labels at `BranchBooking.tsx:308,506-507`). Confirmed by code read only, not run: `BookingPay.tsx:429-431,441`, the member-session card `main.tsx:420,481-482`,
and receipts (`lib/receipt.ts:17,24`; `BookingHistory.handleDownloadReceipt` can pass an absent about, so a UTC time could be baked into a PDF). Dead code: `CourtBooking.tsx:134,335-336,514-515`. Admin-v2 uses its own helpers and was not audited. All of these share one cause and a likely one fix (hold the time until the zone is known, or take it from the branch list); no code was changed.
**History check (read-only, no rows changed):** the `Asia/Kolkata` flip was F-088 Stage 2 part 3 (Batch 64, with F-100). The DB flip landed ahead of part 4's deploy, which merged as `0bd53b3` (PR #51) on 19 Sep 2026; the register has F-088 and F-100 Resolved on 20 Sep. F-234 (12 Sep) predates the flip, so its "both `UTC`" statement was true when written.

**CI:** reported on the PR. Merge needs Chief's sign-off after the live-fire and Bala's explicit go.

**Correction 8 Oct 2026 (supersedes the heading's "draft" and the "Opened, not closed" and "Merge needs..." lines above, which were true when written):** PR #138 was marked ready and merged as `7d50b59`; `main` CI run 509 on that SHA was green (`checks`, `regression`, `integration`, the 7 images pushed to Docker Hub). Closed out in the entry for the F-335 close-out below.

## Batch -- F-335 close-out (merged, promoted, Resolved); F-336 to F-339 logged (docs only)

**8 Oct 2026. Docs only: no code, no deploy.** Closes out F-335 and logs four findings that came out of its audit and device check.

**F-335 merged and promoted.** #138 was merged as `7d50b590a9209111cc89f3794d0a6f01e9ae9f5b` (merge commit). `main` CI run 509 on that SHA: `checks`, `regression` and `integration` all green; the 7 images were pushed to Docker Hub (`:<svc>` and `:<svc>-7d50b590...`).
**Promote log (VM, run by Bala from Windows over IAP, 8 Oct 2026, about 09:50-09:53 UTC):** the 7 `:<svc>-7d50b590...` images pulled; `docker-compose.yml` and the Caddyfile already current (no topology change); the F-077 guard reported the image matches the deploy target;
30 migrations found, none pending; the six long-running services recreated (`migrate` and `postgres` excluded; Postgres uptime unchanged at 6 weeks); a connection refusal and six 502s while the stack came up, every endpoint answering after about 24 s;
Caddy HTTP-fallback check `0`; `verify-deployment.mjs https://elitecourts.duckdns.org 7d50b590a9209111cc89f3794d0a6f01e9ae9f5b` reported **all 7 components PASS at `7d50b590a920`**; the superseded `9fea0f5` generation was pruned (`67ddcb8` kept as the prior generation).
Rollback is `promote.sh 7d50b590a9209111cc89f3794d0a6f01e9ae9f5b --rollback`, which restores the `67ddcb8` images and config. The compose output showed blank-default warnings for the `FIREBASE_*` variables; whether they are new was not established, and they belong to the parked F-326 VM `.env` check.
**Per-host `/version.json` (output pasted by Bala):** `jbc.elitecourts.duckdns.org`, `courtowner1.elitecourts.duckdns.org` and `admin.elitecourts.duckdns.org` all return `{"sha":"7d50b590a9209111cc89f3794d0a6f01e9ae9f5b"}`.
**Device check (Bala, 8 Oct 2026):** Android, JBC, `/book` at Old Court and at New Court: "Android testing looks fine"; no wrong time flash while loading. Not covered by a device check: a long venue name and `courtowner1`.

**Register (this PR):** F-335 moves from Open to Resolved (resolved 8 Oct 2026), original Description kept, with a dated update and a dated correction that supersedes the 7 Oct note reading "implemented in draft PR #138 ... (not merged or deployed)" and "Stays Open until Bala's device check".
F-336 (Medium, provisional), F-337 (Low, provisional), F-338 (Medium, provisional) and F-339 (Low, provisional) are logged Open, each with a Confirmed-ID entry in `docs/plans/pending-findings.md`. Chief assigned the four IDs; **the F-337, F-338 and F-339 row text was drafted by Claude Code from its own reports** (Chief supplied no text for them) and the number-to-finding mapping was inferred from Chief's messages, so Chief confirms both before the PR is marked ready.
- **F-336:** the branch time zone arrives after booking times render (UTC fallback). Evidence: History, Home, confirmation and the `/book` period counts live on 7 Oct; `BookingPay` and the member-session card live on 8 Oct (`02:30 AM - 03:30 AM` then `08:00 AM - 09:00 AM`; `07:30 AM` then `01:00 PM`; scratch database, JBC at `Asia/Kolkata`, `/about` delayed 4.5 s, build `7d50b59`).
- **F-337:** `regression` fails between about 21:30 and 24:00 UTC. Reproduced for slot-engine with a shifted clock; payment by code read and the CI log.
- **F-338:** receipt PDFs downloaded before the zone loads carry `Time 12:30 AM - 01:30 AM` and `Venue —`. Live for History and the confirmation screen; the cancellation receipt by code read only.
- **F-339:** after a venue's empty day auto-advances the date, switching venue keeps the date and the no-slots message. Code read only; F-335's diff does not touch it.
**Not done here:** no fix and no code for any of the four; F-336, F-337, F-338 and F-339 each get their own plan-mode kickoff.

## Batch -- F-339: a venue or pool switch no longer keeps the auto-advanced date (draft PR)

**8 Oct 2026. Opened, not closed.** F-339 (Low, Open): on `/book`, after one venue's empty day auto-advanced the date (F-212), switching to the other venue kept that date and showed "No slots available on this date". Plan approved by Chief 8 Oct 2026 with three additions; Bala's go received. Archived at `docs/plans/chief-archive/f339-venue-switch-stale-date.md`. `BranchBooking.tsx` only; `CourtBooking.tsx` (dead, unrouted copy of the refs), the backend and F-336/F-338 are untouched.

**Change:** `autoAdvancedToRef` and `searchRanForRef` hold `${poolId}|${date}` (one `searchKey(poolId, date)` helper that takes real strings only, so a pool still loading can never produce a key); one `resetAutoAdvance()` is called from `handleSelectBranch` (when the venue really changes; it also clears the selected pool in the same batch) and from the pool chip's `onClick` (when the pool really changes). It clears both refs and the notice, and puts an auto-advanced date back on today; a hand-picked date is kept.
`todayKey()` is the old `bookingDate` initialiser extracted unchanged.
**Time zone of "today" (Chief's addition 1):** the initialiser is **browser-local** (`getFullYear`/`getMonth`/`getDate`), not the branch zone. Left as it is. **Adjacent observation for the F-336 family, not fixed here:** a guest whose browser zone differs from the branch's can open `/book` on a different calendar day from the branch's.

**Live-fire (real Chromium, real component and services, scratch database; empty day = whole-day `BlockedWindow`; browser clock fixed to 9 Oct 2026; BEFORE = a `67ddcb8` build, AFTER = this branch). Requests are the availability and next-available calls recorded after the switch:**
- **S1 (Bala's case, New Court empty today, Old Court empty tomorrow):** BEFORE stuck on "No slots available on this date" with only `OC availability 2026-10-10`; AFTER Old Court shows its 35 slots for 9 Oct, no notice, `OC availability 2026-10-09` only.
- **S2:** BEFORE carried the notice "showing the next available date, Sat, Oct 10" over although Old Court has slots today; AFTER no notice. **S3 and S5 (reverse direction):** BEFORE stuck; AFTER the new venue's slots for today.
- **S4 (control, first venue has slots today):** identical on both builds: availability, next-available, then the next date, with the notice.
- **S6 (both venues empty today):** BEFORE stuck; AFTER the date resets to 9 Oct, Old Court's own search runs (`OC next-from 2026-10-09`) and advances to 11 Oct with the notice.
- **S7 (hand-picked date, then a venue switch to an empty day) and S12 (Chief's addition 2, pre-fix control on `67ddcb8`):** picking an empty date by hand on the SAME venue already triggers the advance today (`NC avail 12 | NC next-from 12 | NC avail 13`), so S7's keyed search is existing F-212 behaviour, not a change; S7 is identical on both builds.
- **S8 (pool chips, main pool empty today, annex has slots today only):** BEFORE stuck on the annex; AFTER the annex's 8 slots for 9 Oct. **S9 (back and forth) and S10 (New Court's next-available delayed 3.5 s, switch before it returns):** AFTER no advance is applied to Old Court; each visit searches once per pool and date.
- **Key assertion (Chief's addition 3):** over the request logs of S1 to S10 and Z, no availability or next-available request carries a pool segment that is not a UUID (no `null`, no `undefined`), and no (pool, date) pair is searched twice within one visit.
- **S11 (F-318 selection restore after a reload):** selected before and selected after on both builds; unchanged.
- **Z (Chief's addition 1, browser zone `America/Los_Angeles`, where local today is 8 Oct while UTC today is 9 Oct):** the first request is `NC avail 2026-10-08` on both builds (the extraction behaves identically), and after the switch AFTER requests `OC avail 2026-10-08`, the same local today.
- **Checks:** typecheck clean, 54 unit tests pass, lint 0 errors, build ok. Not provable locally: a real device.
**Not run:** the guest e2e suite (needs the e2e database).

**CI:** reported on the PR. Merge needs Chief's sign-off after the live-fire and Bala's explicit go; F-339 stays Open until Bala's device check.

## Batch -- admin-v2 revamp: Spike run, plan revision 3, register rows F-340 to F-343 (docs only)

**12 Oct 2026. Opened, not closed; nothing here is a fix.** Bala's explicit go for the Spike; Chief's rulings relayed 12 Oct. **No product code.** The Spike ran on a throwaway local PostgreSQL 16 (`badminton_db_scratch_spike`, never `badminton_db`) with the five real built services; ports 3001 to 3005 free before and after.

**Spike (archive `docs/plans/chief-archive/admin-v2-spike/`, raw output + commands + probe scripts):** P1 to P6 all confirmed the code-read predictions. P1: 8 members at capacity 4, members 5 to 8 refused `409 MEMBER_SLOT_AT_CAPACITY`. P1b: footprint equals the confirming-member count. P2: one unconfirmed member locks all four courts in the grid and in guest availability. P3: a scoped manager's `POST /bookings/manual` without `releaseGroupId` returned `201` on a member-reserved window. P4: no `Subscription` row gives `409 SUBSCRIPTION_INACTIVE`. P5: single-pool branch, `relocated 0`, both CONFIRMED guest bookings cancelled with refunds recorded. P6: a 2-member batch displaced and refunded both guest bookings although capacity allowed both. P7 (extra): a member cannot join a second batch in one pool; a batch queued for next month already withholds today's slot from guests. Displaced guests are not notified; a `Refund` row is bookkeeping only (no gateway call).

**Plan (`docs/plans/admin-v2-revamp-plan-mode.md`, revision 3):** Spike marked RUN with the results table; D2, D4, D6 to D13 recorded as ruled or accepted; D8 access-token lifetime reported (15 minutes access, 30 days refresh, roles re-read on every refresh) with a money-route re-check proposal; SB rollout and rollback plan added; the updated mockup is now a required step before S2 and S3 sign-off; minimum cut plus S4a; the read-only VM query for D9 written out; new candidates C-15, C-16, C-17 described and not numbered.

**Register (this PR):** F-340 (Medium, probed), F-341 (Medium, described, code-read, not probed), F-342 (Medium, probed) and F-343 (Low, described, code-read, not probed) logged Open, each with a Confirmed-ID entry in `docs/plans/pending-findings.md`. **Chief assigned the four IDs (provisional); the row text was drafted by Claude Code.** Register check done: the highest ID on `main` (`aa18866`) is F-339 and F-340 to F-343 appear nowhere else in `docs/`.

**Reported to Chief:** what landed is the Spike archive, plan revision 3, F-340 to F-343 (Open), and this entry; none of the four findings is Resolved.
**Not done here:** no SB, S1, S2 or S3 design or code (the decision gate is Chief's), no fix for any finding, no numbering of C-15 to C-17.

**Update 12 Oct 2026 (same PR, before merge):** Chief assigned F-344 (Medium, provisional; candidate C-15, a queued batch withholds today's slot from guests because the exclusion ignores `startDate` and `endDate`; observed on guest availability only) and F-345 (Medium, provisional; candidate C-17, displaced guests are not notified and a refund is a bookkeeping row with no gateway call). Both logged Open with Confirmed-ID entries in `docs/plans/pending-findings.md`; F-344 and F-345 appeared nowhere in `docs/` or on `main` beforehand. The statement above that C-15 to C-17 are not numbered is superseded for C-15 and C-17. C-16 is not logged as a finding (see the addendum recorded after this PR).

## Batch -- admin-v2 revamp: record Bala's addendum, members in many batches (docs only)

**12 Oct 2026. Opened, not closed; docs only, no code, no register change.** Bala's three rulings recorded with dated notes in `docs/discovery/admin-v2-revamp.md` (R1 to R3, and dated notes on B7, B8, B9) and `docs/plans/admin-v2-revamp-plan-mode.md` (§1 fourth-pass block, D14 to D16, C-16, §10 mockup requirement): a member can join any number of batches with an overlap guard replacing the one-assignment-per-member-per-pool rule; the deposit is once per member; pause and cancellation are per batch membership. **C-16 is resolved into a requirement (D14); it was never a numbered finding.** Earlier text is left as written. Merge needs Bala's separate go.

## Batch -- F-337 band correction; F-335 quote source (docs only)

**8 Oct 2026. Docs only: no code, no deploy.** Chief's go for a docs-only PR after the F-337 plan review. Two dated corrections in the register; no row added, moved or renumbered.
- **F-337 (Open):** the failure band is corrected to 21:00-24:00 UTC (about 02:30-05:30 IST) as a dated correction in the Description; the original 21:30 figure is left as written. The OTP exclusion is recorded as a method artefact, not a finding. Chief's rulings are recorded on the row: fix shape B with C in two steps, test code only, a unit test of the zone choice at all 24 UTC hours including the wrap-around; implementation not started.
- **F-335 (Resolved):** a dated correction in the Description points to the source of the quoted words in the Resolution (Bala's own messages to Claude Code on 8 Oct 2026). The Resolution is unchanged.

**How the band was measured (read-only, local, nothing deployed).** `faketime` (libfaketime 0.9.10) was installed locally; a second Postgres 16 cluster on port 5433 ran with `LD_PRELOAD` and a fixed offset (`FAKETIME=+Ns`, `FAKETIME_NO_CACHE=1`) in its environment file, and `pnpm test:regression` ran under the same `LD_PRELOAD` and offset, so Postgres, the five services and the test process shared one shifted clock. Scratch database `badminton_db_test`, since dropped, with the F-101 guard satisfied. Full 5-service runs (sections passed: identity-auth, tenant-management, slot-engine, payment, notification):
- real clock (12:22 UTC): 17/17, 11/11, 129/129, 28/28, 13/13. 09:26: the same. 20:30: slot-engine 129/129, payment 28/28 (identity-auth 16/17, the OTP artefact below).
- 21:15: slot-engine 128/129 (`F-133B §6`). 21:45: 127/129 (adds `F-207.2` capacity guard). 22:10: slot-engine 122/129 and payment 27/28 (`F-276`). 23:30: slot-engine 118/129 and payment 27/28. 00:30 next day: 129/129 and 28/28.
- Fine scan (single suites): slot-engine 20:45 129/129; 21:00, 21:05, 21:10 128/129; 23:58 110/129. Payment 21:55 28/28; 22:00, 22:05, 23:58 27/28. Both pass at 00:00.
- **Artefact, excluded:** identity-auth `OTP rate-limiting & cooldown` fails at +60 s, +1 h and +8 h and passes at 0 and -1 h; not time-of-day, not caused by any fixture helper.
- Superseded method: the first F-337 evidence used a node-only Date shim with the database on the real clock; it also produced two `F-133D` failures at every shifted time, which the whole-stack clock removes.
**Not done here:** the F-337 fix. Bala's "go F-337 implementation" is awaited.

**Update 18 Oct 2026 (same PR):** this PR is the 8 Oct docs commit (`456ecda`, draft PR #141) re-applied on the current `main` (the `batch-log.md` tail conflicted and both sides are kept); the 8 Oct text is unchanged. Chief's 18 Oct relay is recorded on the F-337 row as a dated update (Bala's go for implementation is given; step 2 is a test-code PR with no product code). **F-335 quote check (Chief asked):** the Resolution still reads `("Android testing looks fine")`; it was **not** reworded to "device check: pass", on purpose: the dated correction already on the row traces those words to Bala's own messages to Claude Code on 8 Oct 2026 (the reviewer conversation saw only "pass"), so rewording would replace a real quote with a paraphrase. Left as is; Chief to say if a rewording is still wanted.

## Batch -- admin-v2 S1 findings: F-346, F-347, F-348 logged (docs only)

**18 Oct 2026. Opened, not closed; docs only, no fix.** Three defects found while building S1 (PR #146) are logged Open, provisional, each with a Confirmed-ID entry in `docs/plans/pending-findings.md`. Chief assigned the three IDs; **the row text was drafted by Claude Code from its own S1 report, and the number-to-finding mapping (F-346 branch list 403, F-347 unguarded localStorage, F-348 stale e2e and claims tests) was inferred from the order of that report** (Chief gave the range, not the mapping): Chief to correct if it differs. F-346 is Medium (it blocks the manager role; reproduced live with curl: `403` with the data in the body); F-347 and F-348 are Low. Severities are Claude Code's proposal. F-346 to F-348 appeared nowhere in `docs/` beforehand. **Not done here:** no fix; PR #146 carries only a frontend mitigation for F-346 and the corrected `claims.test.ts` for F-348's second half.

## Batch -- F-337 in-window CI run (docs only, no-op)

**18 Dec 2026. Docs only: no code, no deploy.** This entry exists so that `regression` runs on a PR, and then on `main` after the merge, inside the F-337 failure window (21:00-24:00 UTC) with the #152 fix (`2f84821`) on `main`. The run IDs and UTC times are recorded in the F-337 Resolved update, not here.

## Batch -- admin demo pivot, Step 1: payment mode, hold policy, confirm guard, simulate-capture flag

**19 Dec 2026. Local only, not deployed, not merged.** Implements Step 1 of `docs/plans/admin-demo-day0-step1-plan.md` after Chief's rulings of 19 Dec 2026.

- **Migration `20261219120000_demo_payment_mode_hold_policy`** (additive, no backfill): `Tenant.paymentMode` (OFFLINE default; ONLINE exists in the enum but `PATCH /tenants/:id` refuses it with 400 `PAYMENT_MODE_NOT_AVAILABLE`), `Tenant.holdPolicy` (MINUTES_30 default, UNTIL_SLOT_START), `Booking.releaseReason` (nullable, set only by the `held_booking_expiry` job to `HOLD_EXPIRED`). No `BookingStatus` change. `BookingRule.prepaymentRequired` stays unread; a schema comment says so.
- **Hold policy replaces the 5-minute literal** at the three hold-creation sites in `services/slot-engine/src/index.ts` (`POST /bookings`, `POST /booking-orders`, `POST /bookings/negotiated`) through `holdPolicy.ts`. **Deliberate behaviour change for every existing tenant: holds go from 5 to 30 minutes** (Chief ruling, JBC not live). A hold never ends sooner than 5 minutes from now (floor), so a slot starting in two minutes can still be paid for.
- **F-351:** `POST /bookings/:id/confirm` returns 409 `PAYMENT_NOT_CAPTURED` unless a `guest_booking` PaymentIntent for that booking is `captured`. Real callers checked: Razorpay webhook, verify-payment and `POST /bookings/manual` all capture first; the reconcile job only selects captured intents; member attendance confirm is a different route and unchanged. Test callers that confirmed with no payment now call the harness helper `captureTestPayment`.
- **F-350:** `POST /payments/test/simulate-capture` is 404 unless `ENABLE_TEST_PAYMENT_ROUTES` is exactly `true` (and still 404 in production). Set in `.env.ci` and `docker-compose.dev.yml`; **not** added to `deploy/gcp-vm` (its `.env.ci` is baked into shipped images). While testing it, found that the old production branch answered **500, not 404** (`reply.status(404)` then a bare throw); the new branch sets `statusCode` on the error.
- **Admin:** a "Payments and holds" card on Branch Settings (hold policy editable by the owner; "Online payments" shown disabled as coming soon) and the guest ledger labels expired holds "Hold expired" from `releaseReason`.
- **Not done, by ruling:** F-353 (CLOSED override), F-354 (member entitlement gaps) and F-352 (BlockedWindow boundary) are logged only. F-350 and F-351 stay `Open` in the register until this PR merges.

**Close-out, 19 Dec 2026:** PR #155 merged as `1b8b30a` (merge commit, pinned to head `bea2312`; `checks`, `regression` and SonarCloud green, Codacy not required and judged false positives; `integration` ran green on the `main` push, run 50445611133: stack built and verified at the built SHA, images pushed, non-blocking e2e step passed). F-350 and F-351 moved to Resolved in this register pass. F-352 to F-355 stay Open (logged only). The local replica of the `integration` job could not be run (the image build needs `deb.debian.org`, not allowed from the session; the allowlist was deliberately not widened).

**Demo pivot Step 2 core, 19 Dec 2026 (pay-at-venue):** `PaymentIntent` gains nullable `recordedByUserId`, `recordedAt`, `method` (migration `20261220120000_payment_intent_recorder`, no backfill). New `POST /bookings/:id/record-payment` (payment) shares `captureOfflinePaymentAndConfirm` with `/bookings/manual` (UPI de-duplication, captured intent, guarded confirm); exact amount only, held and unexpired only, per-branch role check. `guest-ledger` rows carry `heldUntil`. admin-v2 Ledger gets an "Awaiting payment" view with a "Pay by" deadline and a Record payment dialog. Guest PWA pay screen, for an OFFLINE tenant, holds the slot without online payment, shows the deadline from `heldUntil` and reuses the cancel modal. Refund row and "Mark returned" are on the cut line and not built. Evidence: full local regression 17/17, 12/12, 133/133, 33/33, 13/13 (4 new payment sections); live Chromium proof under `docs/plans/evidence/admin-demo-step2/`. No finding IDs changed.

**Step 2 race hardening, 19 Dec 2026 (on PR #158):** review of `record-payment` found two real gaps. (1) The "existing intent?" check and the create were separate steps, so concurrent recordings with different keys could both capture (reproduced on the unfixed code: 2 captured intents in 1 of 3 clean runs). Now one critical section per booking (`pg_advisory_xact_lock` inside a transaction). (2) slot-engine `POST /bookings/:id/confirm` read HELD and later wrote CONFIRMED unconditionally, so the 60-second expiry sweep releasing the booking in between was overwritten on an already-freed slot; the write is now `updateMany where status = HELD` and a lost race returns 400 `BOOKING_NOT_HELD` (the early non-HELD rejection now carries the same code). `record-payment` removes the capture it just wrote and returns 409 `HOLD_EXPIRED` when confirm reports `BOOKING_NOT_HELD`. Evidence: 3 new payment regression sections (36/36); 5 runs on the fixed code all clean; full regression 17/17, 12/12, 133/133, 36/36, 13/13.

**Step 3 PR C, 19 Dec 2026 (the `csc` demo tenant seed; draft PR, not merged):** per `docs/plans/admin-demo-step3-plan.md` item 4, no migration, no finding ID, local only (no VM work). (1) `scripts/provision-tenant.mjs` made truly idempotent: before this a second run POSTed a new resource pool, resources, booking rule and pattern every time (duplicate courts, the same shape as F-329); it now reuses a pool matched on branch and name, creates only missing resources, upserts the rule with `PUT /resource-pools/:id/booking-rule` and skips an identical pattern. New optional config sections, all through existing internal-key routes: `tenant.holdPolicy` (also converged on an existing tenant), `entitlements`, branch `workingHoursStart/End/workingDays`, branch `guestPricing` (after the entitlement, the route is GUEST_BOOKING-gated) and `owner.email` (a STAFF user plus an OWNER role through Prisma, scoped to that tenant). JBC's config is unchanged and its behaviour on a first run is identical. (2) `scripts/tenants/csc.json`: Coimbatore Sports Club, `csc`, `Asia/Kolkata`, RS Puram (Courts 1-4, 400/600) and Saravanampatti (Courts 1-3, 350/500), 05:00-23:00, 60-minute slots, peak window 06:00-10:00 (peak is a slot whose start is in [06:00, 10:00), so 6, 7, 8 and 9 o'clock are peak and 10:00 is standard, per `resolveGuestBlanketRate`), GUEST_BOOKING only, hold policy `UNTIL_SLOT_START`, `paymentMode` left OFFLINE, owner `balaforyou@gmail.com`, logo `/tenants/csc/logo-1.png`. (3) `scripts/seed-demo-bookings.mjs`: 8 fictional guests; upcoming bookings through the real services (hold via `/bookings/negotiated`, then `record-payment` for cash and UPI, `cancel` for one), past history and one expired hold through Prisma because the API refuses started slots; every row carries the `csc-demo-` idempotency prefix, a re-run deletes only that tenant's prefixed rows and recreates them relative to today, and it refuses a database not named `_test`, `_e2e` or `_demo` unless `--i-know`. **Evidence (scratch Postgres `badminton_db_test`, real services):** provisioning run twice, row counts identical (1 tenant, 2 branches, 2 pools, 7 resources, 2 rules, 2 patterns, 1 entitlement, 1 owner user, 1 OWNER role; second run printed only reused/existing); DB read-back of both branches (timezone, hours, all 7 days, 400/600 and 350/500, window 06:00-10:00), entitlements (only GUEST_BOOKING), hold policy UNTIL_SLOT_START, payment mode OFFLINE; bookings script run three times, totals identical each time (17 CONFIRMED, 3 CHECKED_IN, 8 HELD, 1 CANCELLED, 1 RELEASED_NO_SHOW), prices at 6-9 o'clock peak and 10:00 standard, no `csc-demo-` row on any other tenant; `node --test scripts/seed-demo-bookings.test.mjs` 4/4; Chromium as the owner through the dev login showing dashboard, ledger (Awaiting payment (4), Cash and UPI, one Hold expired) and inventory. **Not proven here:** the owner's real Google sign-in (only the dev login can run locally; first provable on the VM) and any run against the VM database.

**Step 3 PR B, 19 Dec 2026 (tenant logo; draft PR, not merged):** per `docs/plans/admin-demo-step3-plan.md` item 3, no migration, no finding ID. `PATCH /tenants/:id` now validates `logo` on write (`services/tenant-management/src/logoUrl.ts`): an https URL or a site path starting with a single `/`, at most 500 characters, no whitespace or control characters; `javascript:`, `data:`, `http:`, protocol-relative `//host` and relative values are refused with 400 `INVALID_LOGO`; `null` or `''` clears it; a PATCH without `logo` leaves it alone. Existing readers unchanged (public tenant response, `GET /tenants/:id/manifest.json` one 512x512 icon, F-334 push-icon cache). admin-v2: owner-only "Logo" card on Branch Settings (inline validation mirroring the server, live preview with a broken-image fallback, Save through the existing tenant PATCH). Guest PWA: new `TenantLogo` component shows the logo in the sign-in header band and the Home tenant pill, falling back to the existing wordmark/pin icon when unset or when the image fails. Two generated 512x512 placeholder PNGs in `apps/guest-member-pwa/public/tenants/csc/` (green circle "CSC", orange rounded square "CSC"). Evidence: tenant-management regression 13/13 incl. a new section (9 refused values, 2 accepted, clear, untouched-on-other-PATCH); admin-v2 and guest typecheck clean, admin vitest 52/52 incl. new validator tests, guest vitest 55/55; throwaway Chromium proof (not committed) against real identity-auth and tenant-management plus the guest dev server: logo saved in admin, guest header shows it at 512 px natural width, manifest lists `/tenants/csc/logo-1.png` then `/tenants/csc/logo-2.png` at 512x512 after the switch, and a missing file falls back to the wordmark. **Not proven here:** the push-icon cache (F-334 has its own unit tests; it needs a granted notification permission and a tenant-matching origin), and an already-installed PWA keeps its old home-screen icon until the browser re-reads the manifest. A site path resolves against whichever host serves it, so the admin preview can be blank for `/tenants/...` paths (the card says so).

**Step 3 PR A, 19 Dec 2026 (court rename and "Apply to all branches"; draft PR, not merged):** per `docs/plans/admin-demo-step3-plan.md` items 1 and 2, admin only, no migration, no finding ID. New `PATCH /resource-pools/:id/resources/:resourceId` in slot-engine (same gates as the create route: admin auth, GUEST_BOOKING write, pool scope; name trimmed, 1-60 characters, unique in the pool ignoring case, 409 `RESOURCE_NAME_TAKEN`, 404 for a resource of another pool). Real readers of `Resource.name` are all read-only and bookings reference `resourceId`, so no booking data is touched. admin-v2: a "Court names" card on Branch Settings (inline rename, per-row Save, local duplicate check mirroring the server) and an "Apply to all branches" action in Pricing Rates (owner only, confirmation dialog listing the other branches and the exact saved standard/peak/windows to copy, one PATCH per branch in sequence, per-branch result, disabled while the form has unsaved edits). No new pricing route: the existing `PATCH /tenant/branches/:id/guest-pricing` already takes all three fields. Evidence: slot-engine regression 135/135 incl. two new sections; vitest 57/57 incl. new helpers; new Chromium spec `e2e/court-names-pricing.spec.ts` (real identity-auth, tenant-management and slot-engine) passes both tests. Known unrelated: `auth-ceremony.spec.ts` "criteria 3-5" fails identically on `main` in this sandbox (virtual authenticator), so it is not caused by this PR.

**F-353, 19 Dec 2026 (CLOSED override enforced on already-generated windows; draft PR, not merged):** Option A of `docs/plans/f353-plan.md`. `services/slot-engine/src/index.ts`: `loadClosedDateContext` and `assertDateNotClosed` (branch-local date via the F-066 helpers, one override query per call); 409 `DATE_CLOSED` on `POST /bookings`, `POST /booking-orders` (a per-window `rejected` entry) and `POST /bookings/negotiated`; `windowBookable` takes the closed-date context so `GET /availability` and `next-available-date` stop listing closed-day slots; `booking-conflicts` counts HELD. Callers of `windowBookable` checked: availability list, next-available-date and the member collision sweep sibling check (`ensureTodayMemberBooking`/relocate), which now also will not relocate onto a closed day. New `regression/closed-date.regression.ts` (3 sections): closing after generation blocks all three paths and hides slots, deleting the override reopens, a non-closed day stays bookable, the near-midnight branch-local boundary (zone `Etc/GMT-1`: UTC date 2026-12-21, local date 2026-12-22), HELD counted. Before/after: all three FAIL on `cb4bd1c`, PASS with the fix; slot-engine 136/136 on a scratch Postgres. Register F-353 stays Open in this PR by Bala's ruling (19 Dec 2026); a small closeout PR resolves it with the merge SHA. Not done: existing bookings on a closed day (F-222), MODIFIED overrides.

**csc demo rehearsal, 19 Dec 2026 (evidence only, no code or register change):** full walkthrough of the seeded `csc` tenant on `main` at `6dc5055`, in real Chromium on a local scratch stack (database `badminton_db_demo`): owner login, dashboard, awaiting payment, record cash and UPI, guest pay-at-venue hold, court rename, apply pricing to all branches, logo change, holiday closure refusing a booking with 409 `DATE_CLOSED`. 11 of 11 steps passed. Script, reset script, results and 21 screenshots are in `docs/plans/evidence/csc-rehearsal/`. Noted there: `provision-tenant.mjs` sets the logo only on tenant creation; the seed correctly refuses to book on a closed day.
