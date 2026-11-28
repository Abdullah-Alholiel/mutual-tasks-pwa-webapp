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

DELETED: their account's personal rows — stats, sessions, magic links, friend links (both
directions), notifications, AI usage logs, premium interest rows, memberships, tasks inside
their SOLO owned projects (with those projects' participants rows), and their task
statuses/completion logs everywhere.

TOMBSTONE vs HARD DELETE: the schema pins tasks.creator_id / projects.owner_id to the user
row. If shared content survives (a project they own still has other active participants, or
tasks they created live in others' projects), the default run performs a TOMBSTONE: the
identity row is anonymized to `deleted-<id>` / `deleted-<id>@deleted.invalid` with empty
name/avatar/preferences — no personal data remains on it, but friends' shared content keeps
working. A follow-up run with `--purge-shared` (removes the shared projects/tasks for
friends too, plus other participants' rows hanging off that content — the plan prints those
counts first) completes the HARD DELETE of the row. With no shared content outstanding,
the default run is already a full hard delete.

KEPT (default): projects they own WITH other active participants (minus their membership),
and tasks they created inside OTHERS' projects — shared content other people still use,
with the identity anonymized.

## Rehearsal (test the script without prod)

```bash
docker run -d --name momentum-delete-rehearsal -e POSTGRES_PASSWORD=x postgres:15
# load schema + seed a fake user (see scripts/rehearse-004.sh for the 001→004 apply order)
docker exec momentum-delete-rehearsal psql -U postgres -c '<seed>'
PSQL_USER=postgres python3 scripts/delete-user-data.py \
  --container momentum-delete-rehearsal --email fake@example.test --execute
docker rm -f momentum-delete-rehearsal
```

## Rollback

The pre-delete dump is a full database dump. Restore drill procedure lives in the P1
plan; point recovery at the dump timestamp printed by the script.
