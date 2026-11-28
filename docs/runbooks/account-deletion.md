# Runbook — Momentum account deletion (PDPL), D-082

Audience: the owner (Abdullah) or Claude running in an owner session. The factory NEVER
runs the execute step. Tool: `scripts/delete-user-data.py` (dry-run by default).

## When

A user emails the support address (see /privacy "Data retention and deletion") asking for
deletion, or the owner decides to remove an account.

## Steps (production)

1. **Identify** the account by email (the only key the support mail gives you):
   ```bash
   docker exec momentum-db psql -U supabase_admin -d postgres -tAc \
     "SELECT id, handle, created_at FROM public.users WHERE email='<EMAIL>';"
   ```
2. **Plan first (dry-run, no writes):**
   ```bash
   python3 scripts/delete-user-data.py --email '<EMAIL>'
   ```
   Read the printed plan. Note `owned_projects_WITH_other_active_participants` and
   `tasks_created_in_OTHERS_projects` — shared content. Default keeps it (friends keep
   using it). Use `--purge-shared` only if the user explicitly asked for everything to go
   (removes shared projects/tasks for friends too).
3. **Execute (owner only):**
   ```bash
   python3 scripts/delete-user-data.py --email '<EMAIL>' --execute
   ```
   The script takes a pg_dump safety copy to `~/backups/momentum/pre-delete-<uid>-<ts>.sql.gz`
   BEFORE deleting (abort if the dump fails), then deletes everything in ONE transaction
   (any failure rolls back). It is FK-safe on both schema eras — it never relies on 004's
   cascades (owner-pending on prod).
4. **Verify:**
   ```bash
   docker exec momentum-db psql -U supabase_admin -d postgres -tAc \
     "SELECT count(*) FROM public.users WHERE id=<UID>;"   # expect 0
   ```
   The script prints this check itself.
5. **Tell the user** deletion is done. Their sessions are revoked (sessions table rows
   deleted), so the next app load signs them out. Email address could theoretically be
   re-registered later — that is expected behavior (fresh account).

## What gets deleted / kept (default, no --purge-shared)

DELETED: their account row, stats, sessions, magic links, friend links (both directions),
notifications, AI usage logs, premium interest rows, their project memberships, projects
they own with NO other active participants (and all tasks inside them), and their
task statuses/completion logs everywhere (personal rows).

KEPT: projects they own WITH other active participants (minus their own membership),
and tasks they created inside OTHERS' projects — these are shared content other people
still use. `--purge-shared` removes them (and other participants' rows hanging off that
content — statuses, logs, recurrences, related notifications; the plan prints those counts
before you decide).

## Rehearsal (test the script without prod)

```bash
docker run -d --name momentum-delete-rehearsal -e POSTGRES_PASSWORD=x postgres:15
# load schema + seed a fake user (see scripts/rehearse-004.sh for the 001→004 apply order)
docker exec momentum-delete-rehearsal psql -U postgres -c '<seed>'
CONTAINER=... python3 scripts/delete-user-data.py --container momentum-delete-rehearsal \
  --email fake@example.test --execute
docker rm -f momentum-delete-rehearsal
```

## Rollback

The pre-delete dump is a full database dump. Restore drill procedure lives in the P1
plan; point recovery at the dump timestamp printed by the script.
