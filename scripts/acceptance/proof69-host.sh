#!/bin/bash
# Run-69 proof host: containers for proof69.mjs (member side, phone-size).
# Reads ONLY pido's proof session row. Read-only UI assertions; no writes.
set -u
REPO="/home/ubuntu/projects/mutual-tasks-pwa-webapp"
PWDIR="$REPO/scripts/acceptance/.pw"
OUTDIR=/tmp/run69-proof
mkdir -p "$OUTDIR/shots"
psql() { docker exec momentum-db psql -U supabase_admin -d postgres -t -A -c "$1"; }

# pido = users.id 6, plain participant of project 9 (owner = 9)
MEMBER_TOKEN=$(psql "SELECT token FROM public.sessions WHERE user_id=6 AND token='qa69_pido_member_proof'")
MEMBER_USER_JSON=$(psql "SELECT json_build_object('id',id,'name',name,'handle',handle,'email',email,'avatar',coalesce(avatar,''),'timezone',coalesce(timezone,'UTC'),'createdAt',created_at,'updatedAt',updated_at) FROM public.users WHERE id=6")
[ -n "$MEMBER_TOKEN" ] || { echo "FATAL: no member session"; exit 2; }

CID=$(docker create \
  --ipc=host \
  -v "$REPO/scripts/acceptance/proof69.mjs:/suite/proof.mjs:ro" \
  -v "$PWDIR/node_modules:/deps/node_modules:ro" \
  -v "$OUTDIR/shots:/shots" \
  -v "$OUTDIR:/out" \
  -e MEMBER_TOKEN="$MEMBER_TOKEN" \
  -e MEMBER_USER_JSON="$MEMBER_USER_JSON" \
  --entrypoint /bin/bash \
  mcr.microsoft.com/playwright:v1.62.1-noble \
  -c "node /suite/proof.mjs")
docker start -a "$CID" 2>&1 | tail -8
docker rm -f "$CID" >/dev/null 2>&1 || true
