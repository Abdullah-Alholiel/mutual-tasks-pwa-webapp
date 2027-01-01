# OWNER-QUEUE.md — items waiting on Abdullah

One line per item, newest last. Format: `- YYYY-MM-DD · what is needed · where it came from`.
An item leaves this list only by being resolved (owner answer → update STATE.json/DECISIONS.md
and strike the line by moving it to the resolved section below — never delete history).

## Open

- 2026-11-22 · **Apply 004 scoped RLS on prod — NOW UNBLOCKED, needs the owner go** (OWNER-ONLY: RLS on prod). The promote went live 2026-11-22 (PR #30, a639872, Pages production, smoke 12/12), so the D-066 order ("ship the new app version first, then apply 004 right after") is satisfied. **UPDATED run 39 (2026-11-30): 004 rebuilt as v3 (PR #49, squash fa9d9e8; owner brief D-091): set-based RLS helpers (the 0.7–1.8 s task_statuses bulk query now 18.6 ms at prod counts, 37 ms at 10x), own-token session writes (anon SELECT + column-locked UPDATE/DELETE on own sessions rows), INSERT..RETURNING fixed, 004b/c/d folded, D-053 column-locks (owner_id/is_public on projects; role/removed_at on participants). Rehearsed on a disposable postgres:17 from the live prod dump: SQL harness 55 PASS + real-app harness (staging client 7/7, prod client passes sessions/create/delete/directory/completion) — NOTHING applied by the factory. Rollout: promote the run-39 RC (head 9a4c310) → fresh dump → quiet window → apply 004 v3 → live gateway header probe (x-momentum-session) → 24 h watch. Rollback updated to restore the 2026-11-22 live state verbatim; the older rehearsal-004.txt 65/65 + its rollback note are SUPERSEDED by the v3 rehearsal (evidence in the fa9d9e8 commit message). Execute in the owner/Claude session; factory verifies after · run 39 (was run 23)
  **UPDATE run 45 (2026-12-03, D-101 PR #53): the gate fixes are now IN THE REPO** —
  004x_gate_addons.sql + 004y_owner_rulings.sql (DRAFT until Claude's browser gate) + the one-file
  FULL_ROLLBACK (004_rollback_rls.sql, byte-identical to FULL_ROLLBACK_004v3_004x_004y.sql). Factory
  rehearsal 44/44 PASS on a disposable scratch DB (kanban/RUNS/20261203T2232Z-run45-evidence/).
  **APPLY ORDER at go time: APPLY_004v3_004x_004y.sql (one transaction) → 005_premium_interest.sql
  (separate owner yes); rollback = 004_rollback_rls.sql.** Files at go time are the repo's database/vps-migration/
  copies (sha256-verified against Claude's backup folder). Prereqs unchanged: promote first (D-057),
  RC refresh on the current staging head, and Claude's re-gate with the signed-out sign-in flows.
  **UPDATE 2026-12-18 (owner-delegated session D-122): REHEARSED on a full copy of real prod data — 33 PASS / 0 FAIL** (apply 122 ms, rollback 87 ms, policies/RLS/views/FKs identical after rollback; residue = 4 unused helpers + anon REFERENCES/TRIGGER not restored, harmless). Promote precondition MET (6b3ab5f live 2026-12-17). **NOT applied — still owner-only.** One-page runbook: kanban/RUNS/20261218T0500Z-owner-delegated-evidence/RUNBOOK-004-005-prod-apply.md · log: kanban/RUNS/20261218T0500Z-owner-delegated-evidence/rehearsal-prodcopy-20261218.txt
- 2026-11-22 · Netlify retirement: production is Cloudflare Pages since 2026-11-22 17:45 UTC; Netlify stays untouched as fallback for 48 h (until ≈2026-11-24), then retires on a separate owner yes · L4b step 5, run 23 **UPDATE 2026-12-18 (D-122): stays DEFERRED (fallback) per the owner's delegation. Verified 05:1xZ: Netlify prod serves the SAME commit 6b3ab5f as Pages prod against the same DB (version.json); Netlify staging tracks staging head 649ceb0 — nothing stale or user-facing-wrong. No action.**
- 2026-11-29 · **One-day READ link from the Oracle bucket** (owner, 5 min): the offsite link is
  write-only by design; a download-from-bucket restore drill (the remaining L8 half) needs a
  temporary read link from the owner. Upcoming: Claude session walks through it · D-090 follow-up
- 2026-11-16 · iPhone ?diag=1 readout of the L0 sign-in visibility issue (open https://staging.social-momentum-8zq.pages.dev/?diag=1, tap COPY THIS TEXT, paste to chat) · L0 lane item, panel now ships from the repo (D-029); re-raised by the owner 2026-11-22 (D-063). UPDATE run 24 2026-11-22: the fix is on staging (PRs #31/#32 — WebKit cold 1.09s); production gets it at the next promote, so the iPhone readout is most useful AFTER that promote lands
- 2026-12-30 · Riyadh server question (legalContent says data is on our own server in Riyadh) → RESOLVED (owner, D-156, 2026-12-30): Yes, Riyadh — keep the text. No code or docs change; legalContent.ts:32/:56 stay as written · Life OS portal D-20261228-04 · run 97
- standing · lawyer review of privacy and terms (C6) — draft is current as of PR #29; tracked in LAUNCH-LANE.md "Waiting on the owner"
- 2026-11-27 · **semgrep enforce-by 2026-12-11 (default+48h-veto)**: the new advisory gate (PR #43) flips to ENFORCING on 2026-12-11 unless the owner vetoes in chat/board; baseline at flip = 0 findings on 252 files · run 33
- 2026-11-27 · **pr-agent key (L7 remainder)**: the PR-review workflow needs an owner-provided CodiumAI/Qodo key before it can be built; factory cannot self-serve credentials. Spec ready: digest-pinned CLI, zai coding endpoint for the model, covers PRs to staging AND main, job success ≠ reviewed (verify the review BODY) · run 33
- 2026-11-28 · **Apply 005_premium_interest.sql on prod** (OWNER-ONLY: prod DB migration; schema-only, no data change). File: database/vps-migration/005_premium_interest.sql (RLS ON, zero policies, service_role writes only, indexes on user_id + created_at). Needed for the NEW Premium "Get Premium / record interest" button (PR #45): until applied, the button answers a generic error and logs server-side; ALL G3 caps work without it (ai_usage_logs only). Safe to run with/after the 004 window; psql: `\i database/vps-migration/005_premium_interest.sql` after a fresh dump · run 35
  **UPDATE 2026-12-18 (D-122): rehearsed with 004 on the prod copy — clean, RLS on, 0 policies, anon/authenticated no grants, service_role insert ok, rollback = DROP TABLE. NOT applied (owner-only).** Runbook step 4: kanban/RUNS/20261218T0500Z-owner-delegated-evidence/RUNBOOK-004-005-prod-apply.md
- ASK-1 2026-12-04 · kind: **factory** · **Review kanban/GATE.md (PROPOSED merge-gate tier path list) so the gate can take effect** (D-087/D-20261122-03 claude part, built by run 47 per D-110/D-111). The file says PROPOSED at the top; the old merge rules stay in force until Claude reviews the path list and records the verdict in kanban/DECISIONS.md. Options: (1, recommended) review + activate as written; (2) request path-list changes; (3) reject → delete kanban/GATE.md + DELEGATION.md + the skill section (rollback note in the file). Holds up: the tier-gate takes effect; nothing else blocks · run 47 (D-110 brief step 6)
- 2026-12-18 · **Install 4 staged server files (owner or interactive Claude session, ~15 min)** — live heartbeat (URGENT: the live copy still has the wipe bug until installed), nightly backup without --no-owner/--no-privileges (+ scheduler rebuild), factory skill small-asks-first, release skill access-rules-after-promote. Exact commands + rollback: ~/claude-sessions-20261218/staged-install/INSTALL.md. Blocked in the 2026-12-18 delegated session only because the claude-hermes guard asks a human before writes to those protected paths · D-122

## Resolved

- 2026-12-18 · **D-20261210-05 heartbeat wipes factory requests — RESOLVED in repo (owner-delegated YES, D-122)**: root
  cause proven: scripts/heartbeat.sh hard-reset HEAD~1 when `pull --rebase` refused a dirty tree. Fixed in PR #74
  (squash 649ceb0; cross-model review MERGE after 2 fixes; 5 sandbox tests, old script 4/5 red; CI green). Lost
  requests re-sent as COMMITTED rows D-121..D-123 (973d9dc); the factory prestate selection lists all three.
  **REMAINING OWNER STEP: install the live copy** in the momentum Hermes profile (protected path, the session guard
  refused it): ~/claude-sessions-20261218/staged-install/INSTALL.md section 1.
- 2026-12-18 · **D-20261204-08 server fixes — PARTLY DONE (owner-delegated YES, D-122)**: (a) backup flags: scratch
  restore check PROVED problem and fix (flagged dump loses 279 grant/ACL lines; unflagged dump restores grants,
  function ACLs and owners identical; tonight's nightly has 0 GRANT lines). Patched backup-daily.sh/.py STAGED,
  install = INSTALL.md section 2 (protected path + scheduler rebuild). (b) release/smoke URLs: ALREADY DONE (PR #58
  7a7335a: release-verify + run-release-smoke target Pages prod; pre-run smoke probes Pages prod+staging, Netlify legs
  kept as fallback probes). (c) factory skill small-asks-first (D-20261123-13) + release-order text (access rules go
  AFTER the promote): patched skills STAGED, INSTALL.md sections 3-4.
- 2026-12-03 · **D-20261203-08 / D-20261204-01 / KC-17 functions deploy — DONE 2026-12-16 13:35Z** (Claude, owner yes in
  chat; backup 20261216-1328-momentum-functions-d102-d105). RE-VERIFIED 2026-12-18 05:02Z (kanban/RUNS/20261218T0500Z-owner-delegated-evidence/fn-probes-0502.txt):
  request-login {handle} unknown / unknown-2 / malformed → byte-identical neutral 200 (sha 0dddc812, no address in
  body); anon send-email → 403 "restricted to the application server". Real mail proof: magic link 7 (owner account)
  requested 2026-12-17 06:28:11Z, used 06:28:32Z. Not redeployed (nothing to redo). Note: @qa-bot cannot use username
  sign-in (hyphen fails ^@?[a-zA-Z0-9_]{2,29}$; email path fine; only the test bot is affected).
- 2026-12-02 · **Promote D-20261203-07 — DONE 2026-12-17** (owner merged PR #71 06:55Z, main 6b3ab5f; Pages prod
  version.json = 6b3ab5f built 06:57Z; release-verify first-run RED = race false positive, VPS re-run 10/10; run 72
  full smoke 45/45). Original card texts follow for the audit trail.
  (was) 2026-12-02 · **Promote Momentum to production?** (OWNER-ONLY: promote = PR staging→main,
    never push main). **UPDATE run 70 (2026-12-16 23:0x): the RC is REGENERATED on staging head
    177a90f** — PR #70 (squash 177a90f, D-119: ordered OpenRouter fallback list of 3 live
    models + preview-only AI_FORCE_FALLBACK drill) merged on top of the D-117 fix, staging
    deployed pinned-env (9b52076c), full smoke 45/45, spaced acceptance 22:59:05Z + 23:04:11Z
    green (engines 8/8 ×2, cleanup ZERO ×2, aiProof workers-ai PASS ×2, smoke.source=stamp),
    RELEASE-CANDIDATE.md regenerated on **177a90f**. **The promote card D-20261203-07 is SAFE
    TO ANSWER for 177a90f.** Post-promote steps: release-verify first run (KC-13 — DONE run
    71: first-run RED was a mid-deploy race, false positive, VPS re-run 10/10; retry guard
    queued as a lane candidate), PROBE_FULL_PROD=1 (DONE run 72 by REMOVAL — PR #73,
    squash 3cad517: the suppression is deleted, prod legs page unconditionally; the
    un-muted script reaches CI main at the next promote), then 004 v3 + 005 applies
    (owner sessions; 004y is revision 2 in the
    repo — members cannot add tasks), then the D-20261203-08 functions deploy (KC-17).
    Earlier certification history:
    RELEASE-CANDIDATE.md was regenerated on **staging head dd5f935** (run 43):
    the due-today crash fix (PR #51) is live on staging and certified — acceptance green ×3 on
    dd5f935 (18:26:59, 18:28:33, final spaced 22:47 UTC; 8/8 both engines each, cleanup ZERO,
    aiProof workers-ai PASS), full smoke PASS, browser proof NO-error (run-42 evidence folder).
    Production (a639872, promoted 2026-11-22) still CANNOT create a task due today (due time
    zeroed to 00:00, refused before any network call — verified by Claude 2026-12-02 19:10Z) and
    still lacks export-user-data + premium-interest functions. After the promote, the 004 v3
    prod apply (D-057 order) unblocks. Commit range main..staging = the RC's block · brief
    D-20261202-08 (D-099), run 43
    **UPDATE run 44 (2026-12-03): staging has MOVED past dd5f935** — D-102 username sign-in
    (PR #52, eb82f92) merged and deployed (smoke 23/23). The RC is STALE: the factory will
    re-run spaced acceptance on the new head and refresh RELEASE-CANDIDATE.md before this
    card should be answered. The D-102 function change rides the same promote window but is
    deployed separately (see the D-20261203-08 card).
  (was) 2026-12-03 · **Deploy auth-magic-link (D-102 function change) — Claude/owner session, card
    D-20261203-08** (OWNER-side live deploy; factory built it but never deploys functions).
    Merged on staging as PR #52 (eb82f92). What changed: request-login now accepts {handle}
    (server-side service-client resolution; neutral identical 200 for known/unknown/malformed —
    no existence oracle, no email in any response); the {email} request shape is BYTE-UNCHANGED,
    so deploying is safe before the promote (production build a639872 keeps working). After
    deploy, probe on staging: request-login {handle:'@<real-handle>'} → neutral 200 + real
    email delivery; {handle:'@nonexistent_9z'} → byte-identical neutral 200. Deploy command and
    rollback (revert deploy = redeploy the previous function bundle) in the run-44 report.
    **UPDATE run 46 (2026-12-04): RC is FRESH AGAIN — RELEASE-CANDIDATE.md regenerated on
    staging head 24a40d9** (PR #53 merged; spaced acceptance green ×2 on 24a40d9 — 17:48:59 +
    17:50:15 UTC, 8/8 both engines each, cleanup ZERO, aiProof workers-ai PASS; full smoke
    23/23; deploy freshness enforced 24a40d9==staging HEAD). The promote card D-20261203-07 is
    SAFE TO ANSWER for head 24a40d9. Merge-hold after this candidate: D-107 step 3 — nothing
    more merges to staging until the owner answers D-20261203-07 or 2026-12-06 passes
    (the D-105 email lock-down may be built as an OPEN, unmerged PR).
    **UPDATE run 50 (2026-12-06): RC RE-CERTIFIED on current staging head b064d61** —
    RELEASE-CANDIDATE.md regenerated 17:47:52Z (deploy a06d419a = b064d61, enforced by the
    freshness gate; spaced acceptance green 10m05s apart, both engines 8/8 each run, cleanup
    ZERO, aiProof workers-ai PASS; full smoke 23/23). The promote card D-20261203-07 is SAFE
    TO ANSWER for **b064d61**. The merge-hold expires at the end of 2026-12-06 (today) unless
    the owner answers; once it lifts, merge #54 → #55 → #57, redeploy, re-stamp the RC if the
    head moves (one acceptance run + full smoke), THEN promote. Evidence:
    kanban/RUNS/20261206T1731Z-run50-evidence/ · report kanban/RUNS/20261206T1731Z-run50.md.
    **UPDATE run 51 (2026-12-06 22:3x): FACTS RE-VERIFIED + ONE ORDERING CONSTRAINT FOUND.**
    RC re-checked live (ACCEPTANCE.json + evidence folder) — still safe to answer for b064d61.
    NEW: release-verify on BOTH main and staging still targets https://social-momentum.netlify.app
    (retired as production 2026-11-22); its 401-unauth legs landed after the last promote, so
    the promote commit will be release-verify's FIRST run — against Netlify it FAILS 8/10
    (verified live 2026-12-06: PDPL export 200-HTML, premium-interest 404). A red
    release-verify returns the loop to Level A. FIX BEFORE PROMOTE: merge the D-106(3)
    retarget (release checks → https://social-momentum-8zq.pages.dev) in the first
    post-hold batch, before the promote PR. Post-promote the export/premium legs pass on
    Pages production, so the retargeted gate is green. · run 51
    **UPDATE run 56 (2026-12-09 18:0x): RC RE-STAMPED ON 901e490** — spaced acceptance green
    17:40Z + 18:03Z (23m apart; both engines 8/8 each, cleanup ZERO, aiProof workers-ai PASS,
    SMOKE_OK=1), RELEASE-CANDIDATE.md regenerated on **901e490**. **The promote card
    D-20261203-07 is SAFE TO ANSWER for 901e490.** Post-promote steps unchanged (run 52 line
    below). Evidence: kanban/ACCEPTANCE.json (deployedCommit 901e490) · report
    kanban/RUNS/20261209T1730Z-run56.md.
    **UPDATE run 62 (2026-12-12 17:44Z): RC RE-STAMPED — NOW FRESH FOR 927eef3 (CURRENT HEAD).**
    PR #64 merged (squash 927eef3; createMany dedup guard — the last queued code item), staging
    deployed pinned-env, full smoke 45/45; spaced acceptance green 17:41:54Z + 17:44:26Z (both
    engines 8/8 each run, cleanup ZERO, aiProof workers-ai PASS) → RELEASE-CANDIDATE.md
    regenerated on **927eef3** (smoke.source=stamp, commit-checked). **The promote card
    D-20261203-07 is SAFE TO ANSWER for 927eef3.** Post-promote steps unchanged (run 52 line
    below). Evidence: kanban/ACCEPTANCE.json (deployedCommit 927eef3) · report
    kanban/RUNS/20261212T1732Z-run62.md.
    **UPDATE run 59 (2026-12-10 22:52Z): RC RE-STAMPED — NOW FRESH FOR 2481e2d.** Staging
    redeployed pinned-env (2481e2d content), full smoke 12/12; spaced acceptance green
    22:34:58Z + 22:49:52Z (14m57s apart; both engines 8/8 each, cleanup ZERO, aiProof
    workers-ai PASS 169/171 tok) + final 22:52:06Z run with fresh SMOKE_OK=1 →
    RELEASE-CANDIDATE.md regenerated on **2481e2d** (certified HEAD 6694376 = kanban-only
    commits on top; zero app-code difference). **The promote card D-20261203-07 is SAFE TO
    ANSWER for 2481e2d.** Note for the fixer: run-acceptance.sh's SMOKE_OK flag is never
    exported by the deploy script (runner gap, worked around by hand this run).
    **UPDATE run 52 (2026-12-07 18:1x): POST-HOLD BATCH DONE — RC RE-STAMPED ON da76224.
    Merged in order: #54 (5b7a0ce) → #55 (7d0fba3) → #57 (67858d9) → #58 D-106(3) retarget
    (7a7335a; release-verify + run-release-smoke default now Pages production; profile smoke
    SITES probes Pages + Netlify). Staging redeployed pinned-env (63338cfc @ 7a7335a, then
    17:59Z @ da76224), FULL SMOKE 45/45 both times. Acceptance: 17:58 green on 7a7335a,
    18:10 green on da76224 (spaced 12m), final 18:13 SMOKE_OK=1 → RELEASE-CANDIDATE.md
    regenerated on **da76224** (both engines 8/8 each run, cleanup ZERO, aiProof workers-ai
    PASS). **The promote card D-20261203-07 is SAFE TO ANSWER for da76224.** Post-promote
    steps: PROBE_FULL_PROD=1 (SUPERSEDED run 72: flag removed, PR #73 — prod legs page
    unconditionally), KC-9 disposition (DONE run 71), then 004 v3 + 005 applies (owner sessions). · run 52

- 2026-11-22 · **L4b step 4 — switch functions APP_URL to the production address** — RESOLVED
  2026-11-29 (D-089, owner go; DONE by Claude 16:25 UTC): APP_URL + VITE_APP_URL now
  https://social-momentum-8zq.pages.dev, momentum-functions recreated, owner real-test 16:44
  (email → tap → signed in). Side effect: links requested on staging now open production.
  Rollback: ~/backups/claude-hermes/20261129-1625-momentum-app-url-prod/ · run 23 → run 37
- 2026-11-22 · Oracle backup bucket link — RESOLVED 2026-11-29 (D-090, owner go, option A shared
  Oracle link): Claude built ~/momentum-supabase/ops/offsite-backup.sh + momentum-offsite.timer
  (03:20 UTC nightly, gpg AES256, write-only bucket vps-backups); first upload 16:53 UTC proven,
  restore drill into a scratch DB passed (13/13 tables). Factory: do NOT build an upload script
  (D-084 superseded); L8 is now only the download-drill half · run 23 → run 37
- 2026-11-16 · **Promote/production decision** (Netlify prod fails the signed-out-data smoke check; options: promote to Netlify or go straight to the Cloudflare cutover) → DONE 2026-11-22 run 23: owner go D-064 + order D-066; PR #30 merged (a639872); production deployed to Cloudflare Pages (--branch main, deployment 8dc06f40); FULL SMOKE 12/12 PASS on https://social-momentum-8zq.pages.dev INCLUDING "signed-out visitor downloads no user data"; release-verify + security PASS on main. Cloudflare Pages is production · kanban/RUNS/20261122T1735Z-run23.md
- 2026-11-16 · Confirm the Pages project env vars include VITE_ONESIGNAL_APP_ID → RESOLVED: settings were set for preview AND production by Claude with the owner 2026-11-15 (9 each, incl. secrets + AI binding, D-044/L4b UPDATE); every factory deploy pins the id from the live bundle with the D-052 drift guard (fa9620b0-…923d), and the production deploy passed that gate + full smoke 2026-11-22 · run 23
- 2026-11-18 · Realtime under scoped policies (accept short-term vs build the fix) → ANSWERED 2026-11-22 D-065: owner accepts the loss of live updates for now; app works via optimistic updates + refetch-on-focus; build signed live updates AFTER launch · run 23
- 2026-11-18 · Promote staging → main (OWNER go per D-017) → superseded by the 2026-11-22 D-064 go; executed same day as PR #30 (see above) · run 23
- 2026-11-11 · RLS rewrite decision → RESOLVED 2026-11-13: owner approved option (a) scoped-policy design (D-018); built + rehearsed as 004 (PRs #23/#26); apply is the 2026-11-22 open item above
- 2026-11-12 · F22 dual secret header check → RESOLVED 2026-11-13: owner approved keep-both-headers, close without the n8n check (D-019); settled during the Pages functions port (L2, PR #15)

- 2026-11-11 · Promote staging → main (3 security fixes: F1 push auth, P1-6b push-target auth, F19 error strip) → APPROVED D-014 "Promote now"; executed this run as PR #9 (merge 04222f7), post-deploy checks green · kanban/RUNS/20261111T2231Z-run4.md
- 2026-11-11 · completion_logs missing from supabase_realtime publication → DONE 2026-11-13 13:08 UTC: owner decided "do it" (Life OS D-20261112-02); applied on prod by Claude (owner session) with a fresh dump first. Proof: pg_publication_tables now lists 7 tables incl. public.completion_logs. Factory: verify only, no DB action · backup ~/backups/claude-hermes/20261113-1310-momentum-db-pub-003/
- 2026-11-12 · Apply 003_consume_ai_usage_rpc.sql on prod → DONE 2026-11-13 13:08 UTC: owner decided "do it" (Life OS D-20261113-01); applied on prod by Claude (owner session) with a fresh dump first. Proof: public.consume_ai_usage exists, execute = service_role only (anon/authenticated false), two calls in a rolled-back transaction returned 1 then 2, PostgREST schema cache reloaded. Factory: verify only, then the legacy-fallback removal (A8) is a normal staging PR · same backup dir
- 2026-11-13 · P0-2 SOUL approval (card t_0e249925) → ALREADY DONE 2026-11-05 14:57 UTC: owner approved the draft in chat and SOUL.md was replaced then (header says "approved by owner 2026-11-05"; no draft file remains). Factory: close the card · checked by Claude (owner session) 2026-11-13
- 2026-11-13 · P0-1 main protection (card t_ed96c8d0) → owner decided NO branch rules (2026-11-05 and again 2026-11-13: owner checks staging, then AI promotes). Only GitHub push protection remains, owner toggles it in the UI. Factory: drop "main protected" from the P1 preconditions, keep "never push to main" as doctrine · Life OS D-20261110-03
- 2026-11-13 · D-015 worker request (patch the factory loop skill) → DONE by Claude with the owner 2026-11-13 ~14:50 UTC, do NOT patch it again: momentum-factory-loop revised (six-step run, checkpoint-first housekeeping, launch lane, worker requests), new `kanban/LAUNCH-LANE.md`, new `scripts/momentum-smoke.py`, pre-run script extended. Still owed by the factory: the first run report written under the new order · backup ~/backups/claude-hermes/20261113-1500-momentum-loop-prep/

## Historical (superseded sections kept for the audit trail)

### Open now (2026-11-18, run 16 refresh) — all three answered above

- 2026-11-18 · Apply 004 scoped RLS on prod (OWNER-ONLY): PR #23 built+rehearsed; **UPDATED run 17 (PR #26, ec700a8): 004 hardened — 3 self-escalation holes closed (self-join role-locked to participant, users UPDATE column-locked against is_premium flips, ai_usage_logs anon SELECT-only), rehearsal now 65/65 on disposable PG15 (kanban/RUNS/rehearsal-004.txt). Rollback restores pre-tightening grants verbatim.** **ORDER (D-057, run 21): apply 004 ONLY AFTER the promote staging→main is live on production — the new client (sends x-momentum-session on every request, src/lib/supabaseFetch.ts) must be in users' hands first; applying 004 against today's prod client (which sends no session header) locks out every current user.** Rollout = promote first → fresh dump → quiet window → 004 → live gateway header probe → 24h watch. Needs the owner go (promote first, then 004). → SUPERSEDED 2026-11-22: promote went live; moved to Open above
- 2026-11-18 · Realtime under scoped policies (owner decision, run 15 disclosure) → ANSWERED D-065 2026-11-22 (see Resolved)
- 2026-11-18 · Promote staging → main (OWNER go per D-017) → DONE as PR #30 2026-11-22 (see Resolved)

### Open (2026-11-16 batch, pre-run-23)

- 2026-11-16 · Confirm the Pages project env vars include VITE_ONESIGNAL_APP_ID … · run 11 → RESOLVED run 23 (see Resolved)
- 2026-11-16 · iPhone ?diag=1 readout … · run 12 → still open (D-063), moved to Open above
- standing · old cloud data: copy or start fresh · staging database project (A6) · Oracle bucket link (L8) · lawyer review (C6) → old-cloud-data decision overtaken by events (the VPS DB holds the real accounts and IS production since 2026-11-15); Oracle bucket re-raised 2026-11-22 (D-067, now actionable); A6/lawyer still open

- automated close-out 2026-11-24T22:30Z: run 27 died mid-run; report 20261124T1730Z-run27.md had SECTIONS_IN_PROGRESS; informational, no owner decision needed

- run 29 (2026-11-25): OWNER ACTION — AI binding re-attach. The D-075 acceptance AI proof
  (first live run) found /api/ai-generated-description → 204-empty and /api/ai-generate-project
  → 200-empty on BOTH Pages environments: the Workers-AI `AI` binding was not reaching the
  functions (legacy n8n branch answers; n8n returns empty).
  UPDATE run 31 (2026-11-26, DIAGNOSIS SHARPENED — the earlier "one redeploy fixes it" note
  here was DISPROVEN the same day): the binding IS attached at project level on both
  environments (Pages API GET project: ai_bindings {"AI":{}} preview + production;
  OPENROUTER_API_KEY present). Run 31 redeployed staging with the merged D-077 code
  (deployment 4cddc582, smoke 12/12) and probed signed-in as qa-bot: STILL 204-empty, and
  per-deployment configs show ai_bindings null on EVERY deployment including the fresh one.
  Conclusion: project-level ai_bindings does not reach Direct Upload (wrangler) deployments
  of this project — likely also why AI never worked on Pages since the 2026-11-16 attach
  (run 20's check grepped the served bundle, it never made a real signed-in call).
  OWNER/CLAUDE-SESSION RESOLUTION PATHS (pick one, staging first): (a) re-enter the binding
  in the dashboard (Pages > social-momentum > Settings > Bindings > Workers AI) and
  redeploy; (b) decide on a repo wrangler.toml (pages_build_output_dir + ai_bindings) —
  WARNING: run 18's verified rule says toml config becomes source of truth and would
  override/drop the owner-set env vars, so this needs the owner's explicit call and a
  migration of all env vars into the toml or a CF support answer; (c) ask Cloudflare why
  deployment_configs.ai_bindings does not apply to Direct Upload deployments.
  AI generation is broken for Pages users until one of these lands. Blocking: L4d finish
  (acceptance AI proof), forced-fallback drill, launch condition C2. Informational: no data
  loss; usage rows still increment on empty answers.
  RE-CONFIRMED run 30 (2026-11-25): aiProof FAIL http=204 on BOTH acceptance runs vs two FRESH
  deploys (40f52624, d73bdf1b) — the action is still outstanding; the RC auto-writes as soon as
  this lands and two acceptance runs pass.
  UPDATE run 34 (2026-11-27): FACTORY-SIDE FIX SHIPPED — PR #44 (squash 1caf0d1, deployed to
  staging, smoke 12/12) adds the Workers-AI REST path to the provider chain (D-080). AI now
  works on Direct Upload deploys WITHOUT the binding: set TWO Pages secrets, CF_ACCOUNT_ID and
  CF_AI_TOKEN (scoped Workers-AI token), on preview AND production — the factory never sets
  secrets, this is the owner's 5-minute step (set-pages-secrets.sh --add handles env vars).
  Staging AI then works on the NEXT deploy after the secrets land; then L4d's aiProof +
  forced-fallback drill can go green and the RC auto-writes. The three binding paths above
  become optional (the REST path does not need the binding at all).
- run 29 (2026-11-25): run-28 close-out record — run 28 (2026-11-24 22:30Z) built PR #37 +
  twice-green acceptance + wrote RELEASE-CANDIDATE.md but died before its report; this run
  recovered the state, WITHDREW the RC (it certified 5414526 while staging moved on), and the
  D-075 guard now refuses that drift mechanically.

- automated close-out 2026-11-28T17:30Z: run 34 died mid-run; report 20261127T2231Z-run34.md had SECTIONS_IN_PROGRESS, repo signals none; informational, no owner decision needed

- automated close-out 2026-12-01T22:30Z: run 40 died mid-run; report 20261130T2233Z-run40.md had , repo signals STATE_BEHIND_COMMITS(state=40, commits_mention=[41]); informational, no owner decision needed

- automated close-out 2026-12-09T17:30Z: run 55 died mid-run; report 20261208T2235Z-run55.md had SECTIONS_IN_PROGRESS, repo signals none; informational, no owner decision needed

- automated close-out 2026-12-16T23:04Z: run 70 died mid-run; report 20261216T2231Z-run70.md had SECTIONS_IN_PROGRESS, repo signals LOCK_STALE_DEAD(pid=0, age=33m), STATE_BEHIND_COMMITS(state=69, commits_mention=[70]); informational, no owner decision needed

- automated close-out 2026-12-21T17:30Z: run 78 died mid-run; report 20261220T2231Z-run78.md had SECTIONS_IN_PROGRESS, repo signals STATE_BEHIND_COMMITS(state=77, commits_mention=[78]); informational, no owner decision needed

- automated close-out 2026-12-21T22:30Z: run 79 died mid-run; report 20261221T1740Z-run79.md had , repo signals STATE_BEHIND_COMMITS(state=77, commits_mention=[78, 79]); informational, no owner decision needed

- run 81 (2026-12-22): NEW owner ask — gitleaks weekly RED on main is proven benign (6 fingerprints: D-050 red-proof fake secret, YOUR_VPS_IP + example-token placeholders in two history-only docs, and an old committed bundle holding the PUBLIC anon key — no real credential). Pick the fix: (a) .gitleaksignore with the 6 fingerprints + origin comments (factory recommendation, one reversible PR), (b) GitHub data-removal/takedown request for the two history items, or (c) accept the weekly RED as documented noise. Say "go with (a)" (or your pick) and the next run ships it. Detail: kanban/RUNS/20261222T1732Z-run81.md Findings #1/#2.
  **RESOLVED (a) — DONE run 88 (2026-12-25): PR #89 merged (squash 31040ab) adds .gitleaksignore with all 6 fingerprints + origin comments; CI gitleaks (blocking) PASS on the PR. Monday's 12-28 weekly scan on main should go green; if it still shows red, the fingerprint set is re-checked next run.**

- run 88 (2026-12-25): **Promote D-20261203-07 is SAFE TO ANSWER for 31040ab** — RC re-certified on staging head 31040ab (deployed pinned-env, deploy smoke 12/12, full smoke 45/45, spaced acceptance ×2 green 22:52Z + 23:12Z: engines 8/8 ×2, due-today probe, cleanup ZERO ×2, aiProof workers-ai ×2, smoke.source=stamp). Commit range main..31040ab = 140 commits. Staging-ahead WARNING band (>30) — the promote is overdue; production still serves the 2026-12-17 bundle (6b3ab5f). Rider checks at the promote: KC-24 (first production due-today proof), KC-26 (prod users search = handle/name only), KC-30 (release-verify retry guard in the log), KC-29 (prod /privacy renders the updated paragraphs — now including the new Sentry wording from PR #89). Owner-only: PR staging→main.
  **SUPERSEDED run 91 (2026-12-27): the RC is RE-STAMPED on staging head c0dfaad** (PR #91 merged,
  D-148 CSP jsdelivr removal; deployed pinned-env a9574438, deploy smoke 12/12, spaced acceptance
  ×2 green 17:52Z + 17:53Z-window on the same head, CSP console check 0 violations both engines,
  smoke.source=stamp). **The promote card D-20261203-07 is SAFE TO ANSWER for c0dfaad.** Honest
  count (D-149 prestate): 169 total / 68 real (excl. heartbeats). Rider checks at the promote:
  KC-24/26/29/30/31 as listed above. Owner-only: PR staging→main.
  **SUPERSEDED run 93 (2026-12-28): the RC is RE-STAMPED on staging head 58c4c00** (PR #93 merged,
  D-150 shared legal dates + single-sourced SUPPORT_EMAIL; deployed pinned-env, deploy smoke 12/12
  on re-run — first pass hit the documented cold-paint warm-up flake 11/12, spaced acceptance ×2 +
  RC stamp = this run's close-out). **The promote card D-20261203-07 is SAFE TO ANSWER for 58c4c00.**
  Honest count (D-149 prestate): 183 total / 74 real (excl. heartbeats). Not in it yet: **005/004
  not applied on prod**. Rider checks at the promote: KC-24/26/29/30/31/32/33 as listed above.
  One-page owner sitting pack: kanban/OWNER-SITTING.md (D-151). Owner-only: PR staging→main.

- automated close-out 2026-12-24T17:30Z: run 84 died mid-run; report 20261223T2231Z-run84.md had , repo signals STATE_BEHIND_COMMITS(state=83, commits_mention=[84]); informational, no owner decision needed

- automated close-out 2026-12-26T22:31Z: run 89 died mid-run; report 20261226T1731Z-run89.md had SECTIONS_IN_PROGRESS, REPORT_SHORT(<15 lines), repo signals none; informational, no owner decision needed

- automated close-out 2026-12-29T22:30Z: run 95 died mid-run; report 20261229T1732Z-run95.md had SECTIONS_IN_PROGRESS, REPORT_SHORT(<15 lines), repo signals none; informational, no owner decision needed

- run 97 (2026-12-30) · KC-28a escalation — CAUSE CONFIRMED 2026-12-31 (run 99, D-158): BRANCH, NOT SETTINGS. `.github/dependabot.yml` (PR #86) exists on staging, but GitHub reads it only from the DEFAULT branch and main (a639872) predates it, so Dependabot sees no config yet. **No owner Settings click needed — do NOT ask for one.** The config rides the promote; if Dependabot still opens nothing ~1 week AFTER the promote, then check Settings → Code security → Dependency graph + Dependabot alerts/version updates · D-140 (KC-28 leg a), re-check at the promote

- automated close-out 2026-12-31T17:30Z: run 98 died mid-run; report 20261230T2235Z-run98.md had SECTIONS_IN_PROGRESS, repo signals none; informational, no owner decision needed

- run 101 (2027-01-01) · D-159 DONE (docs-only, worker request): default-branch workflow check verified (KC-38 — all 5 workflows incl. uptime-probe live on main, schedule green 2h cadence; F10/L9 met); OWNER-SITTING counts refreshed (105 real / 253 total; stale 3G/1Y/2R line re-labeled as the 2026-11-23 reading); promote-time riders recorded in OWNER-SITTING (005 line-25 "netlify function" comment + missing HSTS in public/_headers — edits deliberately NOT made now, promote-freeze D-157 holds; RC 5699cd6 stays valid). No owner decision created by this work · informational, no owner decision needed
