# RUNBOOK — apply 004 v3+004x+004y (rev 2) and 005 on production (OWNER-ONLY)

Staged 2026-12-18 by Claude (owner-delegated session D-122). **Nothing here has been run on
production.** Prod apply stays owner-only (standing list). Run it with the owner present.

## Evidence this runbook is based on (rehearsed 2026-12-18 ~05:05Z, real-data copy)
`rehearsal-prodcopy-20261218.log`: **33 PASS / 0 FAIL** on a fresh full `pg_dump` of prod
(17 users, 18 projects, 321 tasks) restored into a throwaway DB in `momentum-db`:
apply clean in **122 ms** · owner and member read all 28 tasks of project 9 · rev 2: plain member
**cannot** add a task · owner can · self-promote refused · signed-out reads 0 tasks, 0 emails ·
user sees only own session · 005 clean (RLS on, 0 policies, anon/authenticated no grants,
service_role insert ok) · rollback clean in **87 ms** · policies/RLS/views/FKs **identical** to
pre-apply · re-apply after rollback clean.
**Known rollback residue (harmless, by design):** 4 helper functions stay (`managed_project_ids`,
`member_project_ids`, `session_token`, `visible_project_ids`; unused once policies are back to
Allow-all), and anon does not get back REFERENCES + TRIGGER on 11 tables (`diff-pre-vs-rollback.txt`).
Neither is used by the app. Leaving them off is stricter.

## 0. Preconditions (all must be true)
- [ ] Production serves the promoted app: `curl -s https://social-momentum-8zq.pages.dev/version.json` shows
      `6b3ab5f` or later (it does as of 2026-12-18). Members-cannot-add UI (PR #69) is live.
- [ ] Re-run the rehearsal the same day; it must report 0 FAIL:
      `bash kanban/RUNS/20261218T0500Z-owner-delegated-evidence/rehearse-prodcopy-20261218.sh`
- [ ] The repo files have not changed since this rehearsal:
      `git log --oneline -1 -- database/vps-migration/` (rehearsed at staging 649ceb0)
- [ ] Quiet hour (Riyadh night), owner reachable for the real-app check.

## 1. Backup (2 min)
```bash
B=~/backups/claude-hermes/$(date -u +%Y%m%d-%H%M)-momentum-004-005; mkdir -p $B
docker exec momentum-db pg_dump -U postgres postgres | gzip > $B/pre-apply-full.sql.gz   # WITH owners+grants
docker exec momentum-db psql -U postgres -d postgres -tA -c "SELECT tablename||'|'||policyname FROM pg_policies WHERE schemaname='public' ORDER BY 1" > $B/policies-before.txt
wc -l $B/policies-before.txt     # expect 39
cp database/vps-migration/{APPLY_004v3_004x_004y.sql,004_rollback_rls.sql,005_premium_interest.sql} $B/
sha256sum $B/*.sql > $B/SHA256SUMS
```

## 2. Apply 004 (one transaction, lock_timeout 5 s, nothing changes on error)
```bash
docker exec -i momentum-db psql -U postgres -d postgres -v ON_ERROR_STOP=1 < database/vps-migration/APPLY_004v3_004x_004y.sql
docker exec momentum-db psql -U postgres -d postgres -c "NOTIFY pgrst, 'reload schema';"
```
Expected: exit 0. `SELECT count(*) FROM pg_policies WHERE schemaname='public'` → **44**.

## 3. Probes right after (10 min). Any FAIL → step 6.
```bash
python3 ~/.hermes/profiles/momentum/scripts/momentum-smoke.py          # expect PASS (all sites)
python3 scripts/run-release-smoke.py https://social-momentum-8zq.pages.dev
# signed-out read must be empty (anon key from the live bundle):
#   GET {SUPA}/rest/v1/tasks?select=id&limit=1  -> 200 []
```
Real app (owner, phone + desktop): sign in by email AND by username → Home → Projects → open a
shared project → create a task as owner (works) → as a plain member, New Task is hidden and a
forced insert is refused → complete own task → notifications open.
Acceptance (qa-bot only): `scripts/acceptance/run-acceptance.sh` → 8/8 both engines, cleanup ZERO.

## 4. Apply 005 (separate owner yes; additive, schema-only)
```bash
docker exec -i momentum-db psql -U postgres -d postgres -v ON_ERROR_STOP=1 < database/vps-migration/005_premium_interest.sql
docker exec momentum-db psql -U postgres -d postgres -c "NOTIFY pgrst, 'reload schema';"
```
Expected: table `public.premium_interest`, RLS on, 0 policies, no anon/authenticated grants.
Probe: Premium → "Get Premium" on production records interest (no generic error).

## 5. 24-hour watch (+1 h, +6 h, +24 h)
```bash
docker logs --since 1h momentum-rest 2>&1 | grep -cE '42501|57014'   # permission denied / statement timeout: expect 0
docker logs --since 1h momentum-kong 2>&1 | grep -cE '" (401|403|500) '  # compare with the pre-apply hour
python3 ~/.hermes/profiles/momentum/scripts/momentum-smoke.py --quick
```
Also watch the uptime-probe issues (none should open), the watchdog Telegram, and any user report
of "can't see my project / tasks". The headline risk is defect 3 speed (statement_timeout). The
rehearsal shows set-based helpers, but real load is the proof. Any 57014 → rollback.

## 6. Rollback (under 1 minute; rehearsed)
```bash
# 005 first, if applied:
docker exec momentum-db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c "BEGIN; DROP TABLE public.premium_interest; COMMIT;"
# then 004:
docker exec -i momentum-db psql -U postgres -d postgres -v ON_ERROR_STOP=1 < database/vps-migration/004_rollback_rls.sql
docker exec momentum-db psql -U postgres -d postgres -c "NOTIFY pgrst, 'reload schema';"
python3 ~/.hermes/profiles/momentum/scripts/momentum-smoke.py
```
Expected: 39 policies (diff against `$B/policies-before.txt` is empty), app works as before.
Last resort only (destructive, owner call): restore `$B/pre-apply-full.sql.gz` into a NEW database
and compare, never over `postgres` blind.

## 7. Record
OWNER-QUEUE.md: move the 004 and 005 lines to Resolved with times + probe output. DECISIONS.md:
one row. Life OS ledger: D-20261123-01 done. Factory: KC re-check at +24 h.
