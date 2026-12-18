#!/usr/bin/env python3
"""
delete-user-data.py — Momentum account-deletion runbook script (D-082, PDPL).

Deletes ONE user's data by their email address, in FK-safe order, after a
pg_dump safety copy. DRY-RUN BY DEFAULT: without --execute nothing is written
or deleted — the script only prints the plan and counts.

WHO RUNS THIS: the owner or Claude (owner session), on the owner's request
(e.g. a deletion email from a user). The factory NEVER runs it with --execute,
and NEVER against the production container. legalContent.ts promises deletion
via the support address; this script is that promise's tooling.

Targets (via --container, default momentum-db):
  momentum-db  = the VPS production Postgres container. This IS production
                 data (real accounts since 2026-11-15). --execute here is an
                 OWNER action, run from an owner session only.
  <rehearsal>  = a throwaway postgres container you started yourself (tests).

Safety rails:
  * --dry-run is the default; --execute must be passed explicitly.
  * --execute ALWAYS pg_dumps first to
    ~/backups/momentum/pre-delete-<uid>-<ts>.sql.gz and aborts if the dump fails.
  * Owned projects that still have OTHER active participants are SKIPPED
    (shared content affects friends — the privacy policy says deleting removes
    it for everyone) unless --purge-shared is passed.
  * Tasks this user CREATED inside OTHERS' projects are skipped unless
    --purge-shared (they appear in friends' apps).
  * All deletes run inside ONE transaction; any failure rolls everything back.
  * Works on BOTH schema eras: 004's ON DELETE CASCADE on task children is
    owner-pending on prod, so the script deletes dependents EXPLICITLY and
    never relies on cascades. Removing a project removes other participants'
    rows that hang off its tasks (their statuses/logs/recurrences and
    notifications about that content) — those rows are meaningless once the
    content is gone; the plan prints their counts first.

Usage (owner session):
  python3 scripts/delete-user-data.py --email user@example.com              # plan
  python3 scripts/delete-user-data.py --email user@example.com --execute    # dump + delete
  python3 scripts/delete-user-data.py --email x@y.z --execute --purge-shared
  CONTAINER override: --container my-rehearsal-db
"""
import argparse
import os
import subprocess
import sys
from datetime import datetime, timezone

PSQL_USER = os.environ.get("PSQL_USER", "supabase_admin")
PSQL_DB = os.environ.get("PSQL_DB", "postgres")
BACKUP_DIR = os.environ.get("DELETE_BACKUP_DIR", "/home/ubuntu/backups/momentum")


def run_psql(container: str, sql: str, tuples: bool = True) -> str:
    cmd = ["docker", "exec", container, "psql", "-U", PSQL_USER, "-d", PSQL_DB,
           "-v", "ON_ERROR_STOP=1", "-q"]
    if tuples:
        cmd += ["-tAc", sql]
    else:
        # -c keeps the whole BEGIN..COMMIT script as ONE statement string; with
        # ON_ERROR_STOP any failure exits non-zero and the open transaction
        # aborts (psql treats a bare positional arg as a DBNAME — silently
        # doing nothing — which a rehearsal caught on 2026-11-28).
        cmd += ["-c", sql]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"psql failed ({res.returncode}): {res.stderr.strip()}")
    return res.stdout.strip()


def pg_dump(container: str, out_path: str) -> None:
    cmd = ["docker", "exec", container, "pg_dump", "-U", PSQL_USER, "-d", PSQL_DB]
    with open(out_path, "wb") as fh:
        res = subprocess.run(cmd, stdout=fh, stderr=subprocess.PIPE)
    if res.returncode != 0:
        raise RuntimeError(f"pg_dump failed: {res.stderr.decode(errors='replace').strip()}")


def main() -> int:
    ap = argparse.ArgumentParser(description="Momentum account-deletion (PDPL) runbook script")
    ap.add_argument("--email", required=True, help="email address of the account to delete")
    ap.add_argument("--execute", action="store_true", help="ACTUALLY delete (default is dry-run)")
    ap.add_argument("--purge-shared", action="store_true",
                    help="also delete owned projects that still have other active participants, "
                         "and tasks this user created in OTHERS' projects")
    ap.add_argument("--container", default="momentum-db",
                    help="docker container running postgres (default momentum-db = PRODUCTION; "
                         "use your rehearsal container name for tests)")
    args = ap.parse_args()

    email = args.email.strip()
    # Owner-only tool, but the owner may paste an email copied from a support
    # message — validate the shape BEFORE it goes anywhere near SQL. Anything
    # outside a plain email (quotes, semicolons, whitespace) is refused.
    import re
    if not re.fullmatch(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", email):
        print(f"ERROR: {email!r} does not look like a plain email address — refusing.", file=sys.stderr)
        return 2
    mode = "EXECUTE" if args.execute else "DRY-RUN"
    print(f"== Momentum account-deletion ({mode}) ==")
    print(f"container: {args.container}  email: {email}")

    def scalar(sql: str) -> int:
        out = run_psql(args.container, sql)
        return int(out) if out else 0

    # --- locate the user -----------------------------------------------------
    row = run_psql(args.container,
                   "SELECT id, handle FROM public.users WHERE email = '" + email.replace("'", "''") + "' LIMIT 1;")
    if not row:
        print(f"ERROR: no user found with email {email!r} — nothing to do.", file=sys.stderr)
        return 2
    uid_s, handle = row.split("|", 1)
    uid = int(uid_s)
    print(f"user: id={uid} handle={handle}")

    owned = f"(SELECT id FROM public.projects WHERE owner_id={uid})"
    owned_tasks = f"(SELECT t.id FROM public.tasks t JOIN public.projects p ON p.id=t.project_id WHERE p.owner_id={uid})"

    counts = {
        "user_rows": 1,
        "completion_logs (user's own)": scalar(f"SELECT count(*) FROM public.completion_logs WHERE user_id={uid}"),
        "task_statuses (user's own)": scalar(f"SELECT count(*) FROM public.task_statuses WHERE user_id={uid}"),
        "ai_usage_logs": scalar(f"SELECT count(*) FROM public.ai_usage_logs WHERE user_id={uid}"),
        "notifications (user's own)": scalar(f"SELECT count(*) FROM public.notifications WHERE user_id={uid}"),
        "sessions": scalar(f"SELECT count(*) FROM public.sessions WHERE user_id={uid}"),
        "magic_links": scalar(f"SELECT count(*) FROM public.magic_links WHERE user_id={uid}"),
        "friend_links (either side)": scalar(f"SELECT count(*) FROM public.friends WHERE user_id={uid} OR friend_id={uid}"),
        "memberships (user's own)": scalar(f"SELECT count(*) FROM public.project_participants WHERE user_id={uid}"),
        "owned_projects_total": scalar(f"SELECT count(*) FROM public.projects WHERE owner_id={uid}"),
        "owned_projects_WITH_other_active_participants": scalar(
            f"SELECT count(*) FROM public.projects p WHERE p.owner_id={uid} AND EXISTS ("
            f"SELECT 1 FROM public.project_participants pp WHERE pp.project_id=p.id "
            f"AND pp.user_id<>{uid} AND pp.removed_at IS NULL)"),
        "tasks_created_in_OTHERS_projects": scalar(
            f"SELECT count(*) FROM public.tasks t JOIN public.projects p ON p.id=t.project_id "
            f"WHERE t.creator_id={uid} AND p.owner_id<>{uid}"),
    }
    if args.purge_shared:
        # blast radius of removing shared content: other users' rows hanging off it
        counts["OTHERS' statuses/logs on owned projects' tasks"] = scalar(
            f"SELECT (SELECT count(*) FROM public.task_statuses s WHERE s.task_id IN {owned_tasks} AND s.user_id<>{uid}) "
            f"+ (SELECT count(*) FROM public.completion_logs l WHERE l.task_id IN {owned_tasks} AND l.user_id<>{uid})")
        counts["OTHERS' notifications on owned projects/tasks"] = scalar(
            f"SELECT count(*) FROM public.notifications n WHERE n.user_id<>{uid} AND "
            f"(n.project_id IN {owned} OR n.task_id IN {owned_tasks})")

    # premium_interest may not exist yet (005 owner-applied) — probe softly.
    has_pi = run_psql(args.container,
                      "SELECT count(*) FROM information_schema.tables "
                      "WHERE table_schema='public' AND table_name='premium_interest';") == "1"
    if has_pi:
        counts["premium_interest"] = scalar(f"SELECT count(*) FROM public.premium_interest WHERE user_id={uid}")

    print("\n-- plan (rows found) --")
    for k, v in counts.items():
        print(f"  {k}: {v}")

    shared_open = counts["owned_projects_WITH_other_active_participants"]
    tasks_in_others = counts["tasks_created_in_OTHERS_projects"]
    if (shared_open or tasks_in_others) and not args.purge_shared:
        print(f"\nSHARED CONTENT KEPT (default): {shared_open} owned project(s) still have other active "
              f"participants; {tasks_in_others} task(s) this user created live in OTHERS' projects.")
        print("They are SKIPPED unless --purge-shared is passed (purging removes them for friends too "
              "— see the privacy policy's 'Shared content' section).")

    if not args.execute:
        print("\nDRY-RUN: nothing deleted. Re-run with --execute to apply "
              "(a pg_dump safety copy is taken first).")
        if shared_open or tasks_in_others:
            print("With shared content kept, --execute performs a TOMBSTONE: all personal rows "
                  "are deleted and the identity row is anonymized (deleted-<id>@deleted.invalid), "
                  "because shared tasks/projects still reference it by FK. Add --purge-shared "
                  "for a full hard delete (removes shared content for friends too).")
        else:
            print("No shared content outstanding: --execute performs a full HARD DELETE.")
        return 0

    # --- safety dump ---------------------------------------------------------
    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    dump_path = f"{BACKUP_DIR}/pre-delete-{uid}-{ts}.sql"
    print(f"\n-- safety dump -> {dump_path}.gz --")
    os.makedirs(BACKUP_DIR, exist_ok=True)
    pg_dump(args.container, dump_path)
    subprocess.run(["gzip", "-f", dump_path], check=True)
    print("dump OK")

    # --- FK reality check (drives the mode) -----------------------------------
    # The schema pins tasks.creator_id and projects.owner_id to the user row.
    # If shared content survives (default mode), a HARD delete of the user row
    # is IMPOSSIBLE without cascading deletes into friends' data — so the
    # default is a TOMBSTONE: erase all personal rows, anonymize the identity
    # row that shared content still references. --purge-shared removes the
    # shared content too, which makes a full hard delete FK-clean.
    hard_delete_possible = (shared_open == 0) and (tasks_in_others == 0)

    # --- delete plan, FK-safe, ONE transaction --------------------------------
    # Order: task-scoped dependents first (EXPLICIT — never rely on 004's
    # cascades; they may not be applied on prod yet), then tasks, then
    # project-scoped rows, then projects, then user-scoped tables, then the
    # identity row. NO 004-dependent ordering.
    stmts: list[str] = []
    stmts.append(f"DELETE FROM public.completion_logs WHERE user_id={uid};")
    if args.purge_shared:
        # others' rows on owned projects' tasks go with the project content
        stmts.append(f"DELETE FROM public.completion_logs WHERE task_id IN {owned_tasks} AND user_id<>{uid};")
    stmts.append(f"DELETE FROM public.task_statuses WHERE user_id={uid};")
    if args.purge_shared:
        stmts.append(f"DELETE FROM public.task_statuses WHERE task_id IN {owned_tasks} AND user_id<>{uid};")
    if has_pi:
        stmts.append(f"DELETE FROM public.premium_interest WHERE user_id={uid};")
    stmts.append(f"DELETE FROM public.ai_usage_logs WHERE user_id={uid};")
    stmts.append(f"DELETE FROM public.notifications WHERE user_id={uid};")
    if args.purge_shared:
        # others' notifications ABOUT the user's projects/tasks (content gone)
        stmts.append(f"DELETE FROM public.notifications WHERE user_id<>{uid} AND "
                     f"(project_id IN {owned} OR task_id IN {owned_tasks});")
    if args.purge_shared:
        # everything the user created, plus all tasks inside owned projects
        tasks_to_delete = f"(SELECT id FROM public.tasks WHERE creator_id={uid} UNION {owned_tasks})"
    else:
        # tasks inside owned SOLO projects only (shared content survives)
        solo_owned = f"(SELECT id FROM public.projects WHERE owner_id={uid} AND NOT EXISTS (SELECT 1 FROM public.project_participants pp WHERE pp.project_id=projects.id AND pp.user_id<>{uid} AND pp.removed_at IS NULL))"
        tasks_to_delete = f"(SELECT t.id FROM public.tasks t WHERE t.project_id IN {solo_owned})"
        # tasks this user created inside OTHERS' projects: content others still
        # use — the ROW stays (friends' apps reference it), but creator identity
        # is anonymized below; and THEIR membership/participant rows on it were
        # the user's, already removed above.
    stmts.append(f"DELETE FROM public.task_recurrence WHERE task_id IN {tasks_to_delete};")
    stmts.append(f"DELETE FROM public.tasks WHERE id IN {tasks_to_delete};")
    if args.purge_shared:
        stmts.append(f"DELETE FROM public.project_participants WHERE project_id IN {owned};")
        stmts.append(f"DELETE FROM public.projects WHERE id IN {owned};")
    stmts.append(f"DELETE FROM public.project_participants WHERE user_id={uid};")
    stmts.append(f"DELETE FROM public.friends WHERE user_id={uid} OR friend_id={uid};")
    stmts.append(f"DELETE FROM public.sessions WHERE user_id={uid};")
    stmts.append(f"DELETE FROM public.magic_links WHERE user_id={uid};")
    # magic_links addressed to the email directly (user_id may be NULL on
    # links created before the column was backfilled; D-20261217-03).
    stmts.append("DELETE FROM public.magic_links WHERE email='" + email.replace("'", "''") + "';")
    # user_stats has no FK to users (004-era standalone table) — without this
    # row the hard delete leaves orphaned stats behind (D-20261217-03).
    stmts.append(f"DELETE FROM public.user_stats WHERE user_id={uid};")

    if args.purge_shared or hard_delete_possible:
        stmts.append(f"DELETE FROM public.users WHERE id={uid};")
        outcome = "HARD DELETE (user row removed)"
    else:
        # TOMBSTONE: shared content still references this user id
        # (tasks.creator_id / projects.owner_id FKs). Anonymize the identity
        # row; it keeps no personal data.
        stmts.append(
            f"UPDATE public.users SET name='Deleted User', handle='deleted-{uid}', "
            f"email='deleted-{uid}@deleted.invalid', avatar='', "
            f"notification_preferences=NULL, timezone='UTC' WHERE id={uid};")
        outcome = "TOMBSTONE (identity anonymized; shared content kept for friends)"

    print(f"\n-- executing ({outcome}; one transaction, rollback on any failure) --")
    for s in stmts:
        print("  " + s)
    run_psql(args.container, "BEGIN;\n" + "\n".join(stmts) + "\nCOMMIT;\n", tuples=False)

    if args.purge_shared or hard_delete_possible:
        left = run_psql(args.container, f"SELECT count(*) FROM public.users WHERE id={uid};")
        print(f"\nDONE. users rows left for id={uid}: {left} (expect 0)")
    else:
        left = run_psql(args.container,
                        f"SELECT name, handle, email FROM public.users WHERE id={uid};")
        print(f"\nDONE. identity row now: {left}")
        print("(a later --purge-shared run completes the hard delete)")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except RuntimeError as e:
        print(f"ERROR: {e}", file=sys.stderr)
        sys.exit(1)
