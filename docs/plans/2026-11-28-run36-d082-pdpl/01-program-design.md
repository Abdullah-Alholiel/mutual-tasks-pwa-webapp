# Run 36 — D-082 PDPL: Export my data + account-deletion runbook (Gates 1–3 compact)

## Problem / user story
PDPL (yellow lane row): access/portability right has no path. legalContent.ts:38 promises
deletion via support. As a signed-in user I want to download MY data (own rows only) and the
founders need a safe deletion runbook. (Worker request D-20261128-08 — buildable, reversible.)

## Scope
IN: GET /api/export-user-data (Netlify fn + Pages wrapper, verbatim-module pattern), own-rows
JSON export; Profile.tsx "Your data" card with Export button + deletion-via-support note
(EN+AR, no animation-dependent first paint); scripts/delete-user-data.py (dry-run default,
--execute to apply, --purge-shared for shared content, dump-first on execute, NEVER prod by
factory); docs/runbooks/account-deletion.md; unit tests (only-own-rows).
OUT: self-serve account deletion UI (owner decision territory); legal wording edits (beyond a
minimal consent sentence — NOT touched this run); payments.

## Data flow
DB (service_role read, RLS bypassed server-side) → Netlify function → Pages Function wrapper
→ fetch in Profile.tsx → Blob download. Deletion: psql via docker exec (runbook script).

## Contract (Gate 3 checklist)
- Caller auth: Bearer session token → verifyMagicLinkSession (F1 class). 401 {error} on
  missing/invalid. GET only (405 else). Errors generic (F19); full detail logged server-side.
- CORS: getCorsHeaders(origin) allowlist (F12). No new hosts (CSP untouched).
- Exact 200 JSON shape: { exported_at, account:{id,name,handle,email,timezone,avatar,
  notification_preferences,created_at,is_premium}, user_stats|null, projects_owned[],
  project_memberships[{project_id,role,added_at,removed_at,project:{id,name,icon,color}}],
  tasks_created[], task_statuses[], completion_logs[], notifications[], friends[{
  friend_user:{id,handle,name},status,created_at}], ai_usage[], premium_interest[] }.
  premium_interest may be ABSENT on prod (005 owner-applied pending) → [] (42P01 tolerated).
- Own rows only: every row filtered by user_id = caller (or creator_id for tasks_created).
  friends: rows where user_id=me OR friend_id=me, counterpart reduced to {id,handle,name}
  (public identity any signed-in user can look up by handle — no email leak).
- premium_interest row content included (own), message field.
- Server reads with SERVICE-role key via getSupabaseAdmin(); user_id comes from the SESSION
  (never client body).
- i18n: every new string EN+AR leaf pairs; dir=rtl respected while card visible (Premium
  pattern); no framer-motion opacity on the new card (L0 lesson).
- Download: client-side Blob + a[download]=momentum-export-YYYYMMDD.json.

## Deletion script contract (scripts/delete-user-data.py)
- Defaults: --dry-run. --execute required to delete. --target local(container)|vps
  (vps = momentum-db, supabase_admin — owner/Claude-on-request ONLY, never factory).
- FK-safe order: completion_logs, task_statuses, ai_usage_logs, premium_interest,
  notifications, task_recurrence (of deleted tasks), tasks, project_participants, projects
  (owned), friends (either side), sessions, magic_links, users.
- Shared content (conservative default): owned projects with OTHER participants are SKIPPED
  (listed) unless --purge-shared; tasks this user created in OTHERS' projects are skipped
  unless --purge-shared (legalContent: deleting shared content removes it for everyone).
- --execute always pg_dumps first (~/backups/momentum/pre-delete-<user>-<ts>.sql.gz).
- Prints per-table counts plan; exits non-zero if user not found.

## Risks
- Size: JSON grows with tasks — fine at current scale (321 tasks total), no cap.
- 42P01 on premium_interest pre-005 → [] + server log note.
- Unsigned users: endpoint 401s; Profile card only renders signed-in.
