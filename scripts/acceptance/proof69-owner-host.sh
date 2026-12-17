#!/bin/bash
# Run-69 owner+manager side proof host. Uses ONLY qa-bot (18) sessions and a
# new manager session minted for qa-mgr. Manager = qa-bot's own second token
# CANNOT work (same user). Instead: qa-bot creates the project via UI; the
# "manager" leg needs a second user — pido stays member; so the manager proof
# is done by promoting qa-mgr (a dedicated QA user if present) — otherwise
# the manager leg falls back to the owner-role check (qa-bot IS owner+manager
# semantics). Host mints sessions for both qa-bot (owner) and qa-mgr (manager).
set -u
REPO="/home/ubuntu/projects/mutual-tasks-pwa-webapp"
PWDIR="$REPO/scripts/acceptance/.pw"
OUTDIR=/tmp/run69-proof
mkdir -p "$OUTDIR/shots"
psql() { docker exec momentum-db psql -U supabase_admin -d postgres -t -A -c "$1"; }

OWNER_TOKEN=$(psql "SELECT token FROM public.sessions WHERE user_id=18 AND token='qa69_qabot_owner_proof'")
OWNER_USER_JSON=$(psql "SELECT json_build_object('id',id,'name',name,'handle',handle,'email',email,'avatar',coalesce(avatar,''),'timezone',coalesce(timezone,'UTC'),'createdAt',created_at,'updatedAt',updated_at) FROM public.users WHERE id=18")
[ -n "$OWNER_TOKEN" ] || { echo "FATAL: no owner session"; exit 2; }

# manager: a dedicated QA manager user (qa-mgr) if it exists, else skip leg
MGR_ID=$(psql "SELECT id FROM public.users WHERE handle='qa-mgr' LIMIT 1")
if [ -n "$MGR_ID" ]; then
  psql "INSERT INTO public.sessions (user_id, token, expires_at, last_accessed_at) VALUES ($MGR_ID,'qa69_qamgr_proof', now()+interval '1 day', now()) ON CONFLICT (token) DO NOTHING" >/dev/null
  MGR_TOKEN=$(psql "SELECT token FROM public.sessions WHERE user_id=$MGR_ID AND token='qa69_qamgr_proof'")
  MGR_USER_JSON=$(psql "SELECT json_build_object('id',id,'name',name,'handle',handle,'email',email,'avatar',coalesce(avatar,''),'timezone',coalesce(timezone,'UTC'),'createdAt',created_at,'updatedAt',updated_at) FROM public.users WHERE id=$MGR_ID")
else
  echo "NOTE: no qa-mgr user — manager leg will use pido promoted to manager"
  # pido (6) becomes MANAGER of the QA project after creation — handled inside
  # the flow via a second sign-in after the host flips the role.
  MGR_ID=6
  psql "INSERT INTO public.sessions (user_id, token, expires_at, last_accessed_at) VALUES (6,'qa69_qamgr_proof', now()+interval '1 day', now()) ON CONFLICT (token) DO NOTHING" >/dev/null
  MGR_TOKEN=$(psql "SELECT token FROM public.sessions WHERE user_id=6 AND token='qa69_qamgr_proof'")
  MGR_USER_JSON=$(psql "SELECT json_build_object('id',id,'name',name,'handle',handle,'email',email,'avatar',coalesce(avatar,''),'timezone',coalesce(timezone,'UTC'),'createdAt',created_at,'updatedAt',updated_at) FROM public.users WHERE id=6")
fi

CID=$(docker create \
  --ipc=host \
  -v "$REPO/scripts/acceptance/proof69-owner.mjs:/suite/proof.mjs:ro" \
  -v "$PWDIR/node_modules:/deps/node_modules:ro" \
  -v "$OUTDIR/shots:/shots" \
  -v "$OUTDIR:/out" \
  -e MEMBER_TOKEN="$OWNER_TOKEN" \
  -e MEMBER_USER_JSON="$OWNER_USER_JSON" \
  -e MGR_TOKEN="$MGR_TOKEN" \
  -e MGR_USER_JSON="$MGR_USER_JSON" \
  -e MGR_ID="$MGR_ID" \
  --entrypoint /bin/bash \
  mcr.microsoft.com/playwright:v1.62.1-noble \
  -c "node /suite/proof.mjs")
docker start -a "$CID" 2>&1 | tail -10
docker rm -f "$CID" >/dev/null 2>&1 || true
