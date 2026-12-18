#!/usr/bin/env bash
# Owner-delegated session 2026-12-18 (D-122): REHEARSAL ONLY on disposable copies.
#  A. Backup-permissions check (D-20261204-08): dump prod WITH and WITHOUT
#     --no-owner --no-privileges, restore each into a scratch DB, compare grants.
#  B. 004 v3+004x+004y (rev 2) + 005 on a copy of REAL production data:
#     apply -> probes -> 005 -> full rollback -> posture diff vs pre -> re-apply.
# The production database "postgres" is only READ (pg_dump). Scratch DBs dropped at the end.
set -uo pipefail
CONT=momentum-db
MIG=/home/ubuntu/projects/mutual-tasks-pwa-webapp/database/vps-migration
EVD=/home/ubuntu/claude-sessions-20261218/rehearsal
FULL=claude_reh_full_20261218
FLAGS=claude_reh_flags_20261218
mkdir -p "$EVD"; chmod 700 "$EVD"
LOG="$EVD/rehearsal.log"; : > "$LOG"
say() { echo "$*" | tee -a "$LOG"; }
PASSN=0; FAILN=0
pass() { PASSN=$((PASSN+1)); say "PASS: $1"; }
fail() { FAILN=$((FAILN+1)); say "FAIL: $1 -- got: ${2:-}"; }
q()  { docker exec "$CONT" psql -U postgres -d "$1" -tA -c "$2" 2>&1; }
qf() { docker exec -i "$CONT" psql -U postgres -d "$1" -v ON_ERROR_STOP=1 -q 2>&1; }
dropdbs() { for d in $FULL $FLAGS; do docker exec "$CONT" psql -U postgres -d postgres -qc "DROP DATABASE IF EXISTS $d" >/dev/null 2>&1; done; }
trap 'dropdbs; exit 130' INT TERM

GRANTS_SQL="SELECT table_name||'|'||grantee||'|'||privilege_type FROM information_schema.role_table_grants WHERE table_schema='public' AND grantee IN ('anon','authenticated','service_role') ORDER BY 1"
OWNERS_SQL="SELECT c.relname||'|'||pg_get_userbyid(c.relowner) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','v','S') ORDER BY 1"
FUNCACL_SQL="SELECT p.proname||'|'||coalesce((SELECT string_agg(a::text, ',' ORDER BY a::text) FROM unnest(p.proacl) a),'default') FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' ORDER BY 1"
POSTURE_SQL="SELECT 'pol|'||tablename||'|'||policyname||'|'||cmd||'|'||array_to_string(roles,',')||'|'||coalesce(qual,'')||'|'||coalesce(with_check,'') FROM pg_policies WHERE schemaname='public'
 UNION ALL SELECT 'rls|'||relname||'|'||relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND relkind='r'
 UNION ALL SELECT 'view|'||viewname FROM pg_views WHERE schemaname='public'
 UNION ALL SELECT 'fk|'||conname||'|'||pg_get_constraintdef(oid) FROM pg_constraint WHERE contype='f' AND connamespace='public'::regnamespace
 ORDER BY 1"
snap() { { q "$1" "$GRANTS_SQL" | sed 's/^/grant|/'; q "$1" "$FUNCACL_SQL" | sed 's/^/facl|/'; q "$1" "$POSTURE_SQL"; } | sort; }

dropdbs
say "== Rehearsal $(date -u +%FT%TZ) on $CONT (prod DB 'postgres' is READ-ONLY here) =="

say "== A1. Dumps of production (read-only pg_dump) =="
docker exec "$CONT" pg_dump -U postgres postgres > "$EVD/prod-full.sql" 2>>"$LOG" && pass "full dump (owners+privileges kept) $(wc -c < "$EVD/prod-full.sql") bytes" || fail "full dump"
docker exec "$CONT" pg_dump -U postgres --no-owner --no-privileges postgres > "$EVD/prod-flags.sql" 2>>"$LOG" && pass "flagged dump (current nightly flags) $(wc -c < "$EVD/prod-flags.sql") bytes" || fail "flagged dump"
chmod 600 "$EVD"/prod-*.sql
sha256sum "$EVD"/prod-*.sql | sed "s#$EVD/##" >> "$LOG"
snap postgres > "$EVD/snap-prod.txt"
say "prod snapshot: $(grep -c '^grant|' "$EVD/snap-prod.txt") table grants, $(grep -c '^pol|' "$EVD/snap-prod.txt") policies"

say "== A2. Restore each dump into a scratch DB =="
for pair in "$FULL:prod-full.sql" "$FLAGS:prod-flags.sql"; do
  db=${pair%%:*}; f=${pair##*:}
  q postgres "CREATE DATABASE $db" >/dev/null
  docker exec -i "$CONT" psql -U postgres -d "$db" -q < "$EVD/$f" > "$EVD/restore-$db.log" 2>&1
  say "restore $f -> $db: $(grep -c ERROR "$EVD/restore-$db.log") ERROR lines (non-public schema noise expected; public compared below)"
done
for t in users projects tasks project_participants sessions; do
  a=$(q postgres "SELECT count(*) FROM public.$t"); b=$(q $FULL "SELECT count(*) FROM public.$t")
  [ "$a" = "$b" ] && pass "row count $t prod=$a copy=$b" || fail "row count $t" "prod=$a copy=$b"
done
snap $FULL  > "$EVD/snap-full-restore.txt"
snap $FLAGS > "$EVD/snap-flags-restore.txt"
if diff <(grep -E '^(grant|facl)\|' "$EVD/snap-prod.txt") <(grep -E '^(grant|facl)\|' "$EVD/snap-full-restore.txt") > "$EVD/diff-perms-full.txt"; then
  pass "WITHOUT the flags: restored grants + function ACLs IDENTICAL to production"
else fail "full-dump restore grants differ" "$(head -5 "$EVD/diff-perms-full.txt" | tr '\n' ' ')"; fi
diff <(grep -E '^(grant|facl)\|' "$EVD/snap-prod.txt") <(grep -E '^(grant|facl)\|' "$EVD/snap-flags-restore.txt") > "$EVD/diff-perms-flags.txt"
say "WITH the flags (today's nightly): $(grep -c '^<' "$EVD/diff-perms-flags.txt") production grant/ACL lines LOST, $(grep -c '^>' "$EVD/diff-perms-flags.txt") different on restore"
fo=$(diff <(q postgres "$OWNERS_SQL") <(q $FULL "$OWNERS_SQL") | grep -c '^[<>]'); [ "$fo" = 0 ] && pass "full-dump restore keeps every public object owner" || fail "owners differ" "$fo lines"
q postgres "DROP DATABASE $FLAGS" >/dev/null

say "== B1. Pre-apply posture of the copy (must equal prod) =="
snap $FULL > "$EVD/snap-pre.txt"
diff -q <(grep -v '^grant|' "$EVD/snap-prod.txt") <(grep -v '^grant|' "$EVD/snap-pre.txt") >/dev/null && pass "copy posture == production posture (policies/rls/views/fks/acl)" || fail "copy posture differs from prod"
say "pre-apply: $(grep -c '^pol|' "$EVD/snap-pre.txt") policies"

# Pick real actors on the COPY: a project with an owner and a plain member, plus an outsider.
PICK=$(q $FULL "SELECT p.id||'|'||o.user_id||'|'||m.user_id||'|'||p.is_public FROM projects p
  JOIN project_participants o ON o.project_id=p.id AND o.role='owner' AND o.removed_at IS NULL
  JOIN project_participants m ON m.project_id=p.id AND m.role='participant' AND m.removed_at IS NULL
  WHERE EXISTS (SELECT 1 FROM tasks t WHERE t.project_id=p.id) ORDER BY p.is_public, p.id LIMIT 1")
IFS='|' read -r PID OWNER MEMBER PUB <<< "$PICK"
OUT=$(q $FULL "SELECT id FROM users u WHERE NOT EXISTS (SELECT 1 FROM project_participants x WHERE x.project_id=$PID AND x.user_id=u.id) ORDER BY id LIMIT 1")
say "actors on the copy: project=$PID (public=$PUB) owner=$OWNER member=$MEMBER outsider=$OUT"
for u in $OWNER $MEMBER $OUT; do q $FULL "INSERT INTO sessions (user_id, token, expires_at, last_accessed_at) VALUES ($u, 'claude-reh-$u', now()+interval '1 day', now())" >/dev/null; done
as() { printf 'BEGIN; SET LOCAL ROLE anon; SET LOCAL statement_timeout=%s; SET LOCAL "request.headers"=%s;\n%s\nROLLBACK;\n' \
   "'3s'" "'{\"x-momentum-session\":\"claude-reh-$1\"}'" "$2" | docker exec -i "$CONT" psql -U postgres -d $FULL -qtA 2>&1 | grep -v '^$' | tr '\n' ' ' | sed 's/ *$//' | cut -c1-200; }
anon() { printf 'BEGIN; SET LOCAL ROLE anon; SET LOCAL statement_timeout=%s;\n%s\nROLLBACK;\n' "'3s'" "$1" | docker exec -i "$CONT" psql -U postgres -d $FULL -qtA 2>&1 | grep -v '^$' | tr '\n' ' ' | sed 's/ *$//' | cut -c1-200; }
TASKS_REAL=$(q $FULL "SELECT count(*) FROM tasks WHERE project_id=$PID")

say "== B2. APPLY_004v3_004x_004y.sql (one transaction, lock_timeout 5s) =="
t0=$(date +%s%N); out=$(qf $FULL < "$MIG/APPLY_004v3_004x_004y.sql"); rc=$?; t1=$(date +%s%N)
echo "$out" >> "$LOG"
[ $rc = 0 ] && pass "apply clean on real-data copy in $(( (t1-t0)/1000000 )) ms" || { fail "apply rc=$rc" "$(echo "$out" | tail -3)"; dropdbs; exit 1; }
say "post-apply: $(q $FULL "SELECT count(*) FROM pg_policies WHERE schemaname='public'") policies"

say "== B3. Probes as real users (each in a rolled-back transaction) =="
r=$(as $OWNER "SELECT count(*) FROM tasks WHERE project_id=$PID;"); [ "$r" = "$TASKS_REAL" ] && pass "owner reads all $TASKS_REAL tasks of own project" || fail "owner task read (want $TASKS_REAL)" "$r"
r=$(as $MEMBER "SELECT count(*) FROM tasks WHERE project_id=$PID;"); [ "$r" = "$TASKS_REAL" ] && pass "member reads all $TASKS_REAL tasks of the project" || fail "member task read (want $TASKS_REAL)" "$r"
r=$(as $MEMBER "SELECT count(*) FROM projects WHERE id=$PID;"); [ "$r" = 1 ] && pass "member sees the project" || fail "member project read" "$r"
if [ "$PUB" = f ]; then r=$(as $OUT "SELECT count(*) FROM tasks WHERE project_id=$PID;"); [ "$r" = 0 ] && pass "outsider sees 0 tasks of a private project" || fail "outsider private read (want 0)" "$r"; fi
r=$(as $MEMBER "INSERT INTO tasks (project_id,creator_id,title,type,due_date) VALUES ($PID,$MEMBER,'reh member task','one_off',now()+interval '1 day') RETURNING 'added';")
echo "$r" | grep -q ERROR && pass "rev 2: plain member CANNOT add a task (refused)" || fail "rev 2 member add must be refused" "$r"
r=$(as $OWNER "INSERT INTO tasks (project_id,creator_id,title,type,due_date) VALUES ($PID,$OWNER,'reh owner task','one_off',now()+interval '1 day') RETURNING 'added';")
echo "$r" | grep -q added && pass "owner adds a task" || fail "owner add" "$r"
r=$(as $MEMBER "UPDATE project_participants SET role='manager' WHERE project_id=$PID AND user_id=$MEMBER RETURNING 'promoted';")
echo "$r" | grep -q promoted && fail "member self-promote must be refused" "$r" || pass "member self-promote refused/0 rows"
r=$(anon "SELECT count(*) FROM tasks;"); [ "$r" = 0 ] && pass "signed-out caller reads 0 tasks" || fail "signed-out tasks (want 0)" "$r"
r=$(anon "SELECT count(*) FROM users WHERE email IS NOT NULL;"); { [ "$r" = 0 ] || echo "$r" | grep -q ERROR; } && pass "signed-out caller reads no user emails" || fail "signed-out emails" "$r"
r=$(as $OWNER "SELECT count(*) FROM sessions;"); [ "$r" -le 2 ] 2>/dev/null && pass "a user sees only own session rows ($r)" || fail "session visibility" "$r"
r=$(as $MEMBER "SELECT count(*) FROM user_profiles;"); [ "${r:-0}" -gt 0 ] 2>/dev/null && pass "user_profiles view readable ($r rows)" || fail "user_profiles" "$r"
r=$(as $OWNER "SELECT count(*) FROM notifications WHERE user_id=$OWNER;"); echo "$r" | grep -qv ERROR && pass "owner reads own notifications ($r)" || fail "notifications" "$r"

say "== B4. 005_premium_interest.sql =="
out=$(qf $FULL < "$MIG/005_premium_interest.sql"); rc=$?; echo "$out" >> "$LOG"
[ $rc = 0 ] && pass "005 applies clean" || fail "005 rc=$rc" "$out"
r=$(q $FULL "SELECT relrowsecurity FROM pg_class WHERE oid='public.premium_interest'::regclass"); [ "$r" = t ] && pass "premium_interest RLS ON" || fail "rls" "$r"
r=$(q $FULL "SELECT count(*) FROM pg_policies WHERE tablename='premium_interest'"); [ "$r" = 0 ] && pass "zero policies" || fail "policies" "$r"
r=$(q $FULL "SELECT count(*) FROM information_schema.role_table_grants WHERE table_name='premium_interest' AND grantee IN ('anon','authenticated')"); [ "$r" = 0 ] && pass "anon/authenticated hold NO privileges" || fail "grants" "$r"
r=$(anon "INSERT INTO premium_interest (user_id) VALUES ($OWNER);"); echo "$r" | grep -q ERROR && pass "anon insert refused" || fail "anon insert" "$r"
r=$(printf "BEGIN; SET LOCAL ROLE service_role; INSERT INTO premium_interest (user_id) VALUES ($OWNER) RETURNING 'ok'; ROLLBACK;\n" | docker exec -i "$CONT" psql -U postgres -d $FULL -qtA 2>&1 | tr '\n' ' ')
echo "$r" | grep -q ok && pass "service_role insert works" || fail "service_role insert" "$r"

say "== B5. ROLLBACK (005 drop, then 004_rollback_rls.sql) and posture diff =="
out=$(echo "BEGIN; DROP TABLE public.premium_interest; COMMIT;" | qf $FULL); [ $? = 0 ] && pass "005 rollback (DROP TABLE premium_interest)" || fail "005 rollback" "$out"
t0=$(date +%s%N); out=$(qf $FULL < "$MIG/004_rollback_rls.sql"); rc=$?; t1=$(date +%s%N); echo "$out" >> "$LOG"
[ $rc = 0 ] && pass "004_rollback_rls.sql clean in $(( (t1-t0)/1000000 )) ms" || fail "rollback rc=$rc" "$out"
q $FULL "DELETE FROM sessions WHERE token LIKE 'claude-reh-%'" >/dev/null
snap $FULL > "$EVD/snap-post-rollback.txt"
if diff "$EVD/snap-pre.txt" "$EVD/snap-post-rollback.txt" > "$EVD/diff-pre-vs-rollback.txt"; then
  pass "post-rollback posture IDENTICAL to pre-apply (grants, function ACLs, policies incl. USING/CHECK, RLS flags, views, FKs)"
else
  say "post-rollback differs in $(grep -c '^[<>]' "$EVD/diff-pre-vs-rollback.txt") lines (full list in diff-pre-vs-rollback.txt):"; grep '^[<>]' "$EVD/diff-pre-vs-rollback.txt" | tee -a "$LOG"
  if grep '^[<>]' "$EVD/diff-pre-vs-rollback.txt" | grep -qE '^. (pol|rls|view|fk)\|'; then fail "user-facing posture (policies/RLS/views/FKs) NOT restored"; else pass "user-facing posture (policies incl. USING/CHECK, RLS flags, views, FKs) IDENTICAL after rollback; residue is grants/ACL only (listed above)"; fi
fi
r=$(anon "SELECT count(*) FROM tasks;"); say "after rollback, signed-out tasks read = $r (pre-004 open posture restored)"

say "== B6. Re-apply after rollback (repeatability) =="
out=$(qf $FULL < "$MIG/APPLY_004v3_004x_004y.sql"); [ $? = 0 ] && pass "re-apply clean after rollback" || fail "re-apply" "$(echo "$out" | tail -3)"

dropdbs
rm -f "$EVD/prod-full.sql" "$EVD/prod-flags.sql"   # PII copies; sha256 kept in the log
q postgres "SELECT count(*) FROM pg_database WHERE datname LIKE 'claude_reh_%'" | grep -qx 0 && pass "scratch DBs dropped; raw dumps deleted (sha256 in log)" || fail "cleanup"
say "== RESULT: $PASSN PASS / $FAILN FAIL =="
