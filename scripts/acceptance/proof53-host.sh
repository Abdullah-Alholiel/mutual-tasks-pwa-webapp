#!/bin/bash
# Run-53 proof host: containers for proof53.mjs (member side) + owner-side
# verification via qa-bot is NOT needed (unit tests pin owner access; the
# member-side live proof is the risky half). Host reads ONLY pido's session
# row created for this proof and qa-bot-free.
set -u
REPO="/home/ubuntu/projects/mutual-tasks-pwa-webapp"
PWDIR="$REPO/scripts/acceptance/.pw"
OUTDIR=/tmp/run53-proof
mkdir -p "$OUTDIR/shots"
psql() { docker exec momentum-db psql -U supabase_admin -d postgres -t -A -c "$1"; }

# pido = users.id 6, plain participant of project 9 (owner = 9, Judykhaled21)
MEMBER_TOKEN=$(psql "SELECT token FROM public.sessions WHERE user_id=6 AND token='qa53_pido_member_proof'")
MEMBER_USER_JSON=$(psql "SELECT json_build_object('id',id,'name',name,'handle',handle,'email',email,'avatar',coalesce(avatar,''),'timezone',coalesce(timezone,'UTC'),'createdAt',created_at,'updatedAt',updated_at) FROM public.users WHERE id=6")
[ -n "$MEMBER_TOKEN" ] || { echo "FATAL: no member session"; exit 2; }

CID=$(docker create \
  --ipc=host \
  -v "$REPO/scripts/acceptance/proof53.mjs:/suite/proof.mjs:ro" \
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
