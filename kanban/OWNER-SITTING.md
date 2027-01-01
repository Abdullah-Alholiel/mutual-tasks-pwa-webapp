# OWNER SITTING PACK — one 45-minute sitting (release milestone, due 2026-12-31)

Drafted 2026-12-28 (Life OS worker request D-151 — factory-drafted, nothing here is executed by
the factory; every step is owner-only). Goal: clear the RLS / backup / error-reporting rows in
ONE sitting, with the promote decision at the center. Print this page or keep it open on a
second screen. Nothing below touches the factory lane; all commands run on the VPS as ubuntu.

## The order (why this order matters)

1. Promote first (D-057: the new app must be live BEFORE 004's scoped policies apply — applying
   004 first would lock out every current prod user because today's prod client predates the
   session header).
2. DB work second (005 additive, then 004 v3/004x/004y after a fresh dump — runbook below).
3. Optional owner-side items (bucket read link, Sentry DSN, lawyer links) can ride anywhere in
   the sitting; they are click-path only.

---

## Step 1 — Approve the promote (~10 min, OWNER-ONLY)

- Check staging on your phone: https://staging.social-momentum-8zq.pages.dev
  Sign in, look at the legal pages (/privacy, /terms — dates now read 2026-12-28), the premium
  screen, a project. If it looks right, say "go" in chat.
- RC certified on staging head **5699cd6** (corrected 2026-12-31 per D-158 — 58c4c00 was a
  stale pointer; RELEASE-CANDIDATE.md is re-stamped after every app-code merge — see the newest
  kanban/RUNS report). Real commits riding the promote: **105 real** (253 total, excl.
  monitoring heartbeats, D-149 count). Not in it yet: **005/004 not applied on prod**.
- Claude reviews the change summary, this profile merges the staging→main PR, deploys Pages
  production with the pinned-env build, runs the full smoke, and reports back. You never push
  main yourself.

What slips if skipped: every promote-gated KC row (KC-24/26/29/30/31/32/33) stays open and the
weekly security.yml on main stays red on gitleaks fingerprints.

## Step 2 — Apply 005 + 004 v3/004x/004y on prod (~20 min, OWNER-ONLY)

One-page runbook (exact commands, probes, rollback, rehearsal evidence 33 PASS / 0 FAIL):
`kanban/RUNS/20261218T0500Z-owner-delegated-evidence/RUNBOOK-004-005-prod-apply.md`

TL;DR of the sequence (the runbook is the authority; use it, not this summary):
1. Re-run the rehearsal the same day: `bash kanban/RUNS/20261218T0500Z-owner-delegated-evidence/rehearse-prodcopy-20261218.sh` → must print 0 FAIL.
2. Fresh full dump (2 min) — command in runbook §1.
3. Apply `APPLY_004v3_004x_004y.sql` (one transaction, lock_timeout 5 s) → `NOTIFY pgrst 'reload schema'` → policy count must read 44.
4. Probes: full smoke + release smoke + signed-out reads empty + your real-phone check (owner AND member).
5. Apply `005_premium_interest.sql` (additive) → reload schema.

Riders (docs-only notes, recorded run 101 per D-159 leg 3 — edit in a LATER PR, not now):
- `database/vps-migration/005_premium_interest.sql` line 25 comment still says "(netlify
  function)" — stale wording only, the function is `functions/api/premium-interest`; harmless
  to the SQL itself, fix in a routine docs PR after the promote freeze lifts.
- `public/_headers` carries NO Strict-Transport-Security line — HSTS can be added as a rider
  to the next src/-allowed PR (freeze holds it out today).

What slips if skipped: the live leave/remove bug (KC-32 — members currently cannot leave a
project on production; fix is already in the code riding the promote), scoped RLS stays
Allow-all (C1/C4 gap), Get Premium keeps answering a generic error (005 absent).

## Step 3 — Staged server files install (~15 min, owner or interactive Claude session)

The 2026-12-18 staged batch (live watchdog heartbeat copy still carries the wipe bug until
installed): `~/claude-sessions-20261218/staged-install/INSTALL.md` — sections 3–4 are the
executed-in-session parts. Exact commands + rollback are in that file (D-122).

What slips if skipped: the heartbeat-stamp wipe bug stays live; nightly backup keeps skipping
owner/table privileges.

## Step 4 — Bucket one-day READ link (~5 min, owner, Cloudflare/Oracle console)

The offsite link is write-only by design; the L8 restore-drill half needs a one-day download
link from the shared Oracle bucket (D-20261123-04 / D-090). Create the link in your Oracle
console (bucket `vps-backups`), paste it in chat; Claude runs the download-restore drill and
reports. The link expires in a day; the factory never stores it.

What slips if skipped: L8 stays half-done; C3 (backup condition) cannot close.

## Step 5 — Sentry DSN into .env.pages (~5 min, owner, only if you want error reporting ON)

Drop the DSN into `.env.pages` (D-20261204-09). Next staging deploy then shows
`pins: sentry dsn=… (.env.pages)` and the bundle carries exactly one ingest host (KC-28 leg b).
IMPORTANT (KC-11): the moment Sentry goes ON, the privacy text must be updated in the SAME
change — the draft currently says error reporting is switched off.

What slips if skipped: nothing breaks; error reporting simply stays off (current honest state).

## Step 6 — Lawyer links (~2 min, owner, C6)

Send the lawyer the Pages-origin review pack links (D-20261114-10 — pages.dev URLs, never the
Netlify ones; Saudi networks cannot reach Netlify). The pack includes gaps 14–17 (run 66).

What slips if skipped: C6 (legal review) stays open; the launch-readiness score stays at its
2026-11-23 reading (3G/1Y/2R; a current re-score happens at the launch-readiness refresh, not
here).

---

## After the sitting (factory-side, next run)

- KC dispositions for every promote-gated row (24/26/29/30/31/32/33 + KC-13 legs) with live
  evidence.
- RC re-stamp only if app code changes; otherwise the promoted SHA is the RC.
- Board + STATE updated; promote card moved to Resolved with the promote SHA (the open card is D-20261222-05; the D-20261203-07 id here is stale — DONE 2026-12-17, run 97/D-154).
