-- APPLY 004 v3 + 004x + 004y in ONE transaction (generated 2026-12-02; BEGIN/COMMIT lines of the three files removed).
-- Run as postgres: psql -U postgres -v ON_ERROR_STOP=1 -f APPLY_004v3_004x_004y.sql
-- lock_timeout: if a table lock cannot be had within 5 s the whole apply aborts and nothing changes.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- ============================================================================
-- 004_rls_scoped_policies.sql (v3, 2026-11-29) — L5 scoped access rules
-- ============================================================================
-- Factory rebuild per D-091 (owner go in chat 2026-11-29 18:13 UTC; brief:
-- ~/projects/life-os/decisions/2026-11-29-momentum-004-v3-brief.md). Builds on
-- the 2026-11-29 production apply->rollback (17:11->17:14 UTC) whose real-app
-- rehearsal exposed three defects + two gaps in the run-15 version.
--
-- STARTING STATE (verified live 2026-11-29 ~22:35 UTC, read-only pg_policies
-- check): production carries the 39 Allow-all policies (001-era state). The
-- brief's "interim lock" (sessions_own_token_* policies) was NOT applied —
-- pg_policies lists no such names — so v3 starts from plain 001. Rollback
-- residue of the 17:11 apply that remains on prod: the six SECURITY DEFINER
-- helpers still exist (unused), and anon lost REFERENCES on
-- sessions/magic_links (TRUNCATE was re-granted by the rollback). Harmless;
-- v3 keeps REFERENCES revoked and section 16 re-revokes TRUNCATE.
--
-- WHAT CHANGED vs the run-15 004 (each item from the brief, with the defect
-- it fixes):
--
--   (Defect 3 -- SPEED, the headline) The run-15 helpers took the ROW's id and
--   ran per row; task_statuses?task_id=in.(...) measured 0.7-1.8 s vs 2 ms
--   today and repeatedly hit anon's statement_timeout=3s (HTTP 500, 57014).
--   v3 helpers take the CALLER, not the row: the token/user resolution runs
--   ONCE per statement (Postgres evaluates the scalar subexpression
--   `(SELECT fn())` a single time and reuses it as an InitPlan); set-based
--   membership via `project_id IN (SELECT public.visible_project_ids())`.
--   Targets (brief point 3): every app query < 50 ms at today's row counts,
--   nothing over 300 ms at 10x rows. Measured numbers: run-38 report.
--
--   (Defect 2 -- SESSION LIFECYCLE; brief option A chosen: keep the writes
--   client-side) The client writes its own session row (src/db/sessions.ts
--   updateLastAccessed/extendExpiry/delete; src/lib/auth/auth.ts:93/252/277).
--   The run-15 file made sessions SELECT-only for anon -> 401 on every load,
--   sign-out stopped revoking, expiry never extended. v3 grants anon
--   SELECT / UPDATE (expires_at, last_accessed_at only) / DELETE on
--   OWN-TOKEN rows (token = session_token(); index-supported equality).
--   INSERT stays function-only (auth-magic-link, service_role).
--   Still forbidden (the threat model this closes): any caller touching a
--   row whose token differs from the request's token -- e.g. extending the
--   life of a stolen token. Token guessing is impractical (long random);
--   every policy still requires exact token equality.
--
--   (Defect 1 -- INSERT..RETURNING on projects; 004d folded) Postgres checks
--   a RETURNING row against the SELECT policy; the run-15 policy called
--   can_view_project(id) whose helpers looked the row up in `projects`,
--   where the row being inserted is not yet visible -> 42501. The projects
--   SELECT policy now decides from the row's OWN columns first
--   (owner_id / is_public), membership via the set-based helper.
--
--   (Gap 4 -- leftover 001 SECURITY DEFINER functions; 004b folded)
--   delete_task_completely(integer) and create_task_with_statuses(...) had
--   EXECUTE to PUBLIC and bypass every policy (delete ANY task / plant tasks
--   in ANY project as ANY user). No callers in either client. EXECUTE
--   revoked from PUBLIC, anon, authenticated (postgres keeps it as owner).
--
--   (Gap 5 -- public projects were world-readable; 004c folded, owner
--   choice) "public" now = visible to any SIGNED-IN user (the app has no
--   signed-out project screen). visible_project_ids() and
--   can_view_project() require a resolved caller for the is_public branch.
--
--   KEPT from run-15 v1: D-053 hardening (users column-locked UPDATE,
--   participants self-join requires role='participant', ai_usage_logs
--   SELECT-only -- the client increment path is dead code, consume_ai_usage()
--   RPC is the only writer), FK ON DELETE CASCADE on the four task child
--   FKs (run 15 rehearsal finding), TRUNCATE re-revoke, sequence grants,
--   magic_links anon-zero.
--
-- MECHANISM (unchanged): the browser sends x-momentum-session on every REST
-- call (supabaseClient globalHeaders -> supabaseFetch.ts SESSION_HEADER);
-- PostgREST exposes request headers to policies via the request.headers GUC
-- (jsonb, header names lowercased); helpers resolve token->user once.
--
-- SECURITY BOUNDARY: anon policies ARE the access control (the app's custom
-- session model rides the anon key); server functions use service_role which
-- bypasses RLS entirely.
--
-- REALTIME IMPACT (owner accepted, D-065): header-scoped policies stop live
-- postgres_changes delivery (Realtime evaluates policies without request
-- headers). The app stays usable via optimistic updates +
-- refetchOnWindowFocus (wired on tasks/users/notifications hooks).
-- scripts/acceptance/acceptance.mjs step 6 is changed IN THE SAME PR
-- (brief requirement): "second tab shows the task after refocus/refetch".
--
-- ROLLBACK: 004_rollback_rls.sql (v3) restores the CURRENT pre-apply
-- production state verbatim (39 Allow-all policies + 001 grants, with the
-- two known residues: no anon REFERENCES on sessions/magic_links, helpers
-- present). Idempotent from any state.
--
-- APPLY: psql -U postgres -v ON_ERROR_STOP=1 -f 004_rls_scoped_policies.sql
-- (single transaction + NOTIFY). NOTHING IS APPLIED BY THE FACTORY --
-- staging shares the production database. Production apply = OWNER-ONLY,
-- gated on Claude's real-app harness passing BOTH clients (D-091).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 0. Clean slate: drop EVERY policy on the 13 tables (Allow-all from 001, any
--    v1/v2 004 policies, and the interim-lock sessions_own_token_* set should
--    the owner ever apply it). Dynamic + idempotent.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t text;
  pol text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users','user_stats','projects','project_participants','tasks',
    'task_statuses','completion_logs','notifications','task_recurrence',
    'magic_links','sessions','friends','ai_usage_logs'
  ] LOOP
    FOR pol IN
      SELECT policyname FROM pg_policies
      WHERE schemaname = 'public' AND tablename = t
    LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', pol, t);
    END LOOP;
  END LOOP;
END $$;

-- Privilege baseline: revoke everything anon had under 001's full-DML grants;
-- each section below re-grants exactly what the app needs (least privilege,
-- explicit, no reliance on 001's blanket GRANT ALL).
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users','user_stats','projects','project_participants','tasks',
    'task_statuses','completion_logs','notifications','task_recurrence',
    'magic_links','sessions','friends','ai_usage_logs'
  ] LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 1. Helper functions -- caller-parameterized, SECURITY DEFINER, search_path
--    pinned. Policies wrap calls in `(SELECT fn(...))` so Postgres evaluates
--    each ONCE per statement (InitPlan) instead of per row.
-- ----------------------------------------------------------------------------

-- The raw session token from the request header (array-form fallback kept for
-- PostgREST version drift, as in v1). '' when absent. Split from
-- app_current_user_id() so own-token policies can compare the ROW's token
-- directly (cheap, index-supported: sessions_token_key).
CREATE OR REPLACE FUNCTION public.session_token()
RETURNS text
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT coalesce(
    CASE
      WHEN jsonb_typeof(h.val) = 'array' THEN h.val ->> 0
      ELSE h.val #>> '{}'
    END, '')
  FROM (
    SELECT current_setting('request.headers', true)::jsonb -> 'x-momentum-session' AS val
  ) h;
$$;

-- Resolve the token to a user id; NULL when absent/unknown/expired.
-- STABLE: one resolution per statement via the InitPlan; index-supported
-- (sessions_token_key). SECURITY DEFINER not required for the lookup itself
-- (sessions SELECT is anon-permitted under section 2's policy) but kept
-- DEFINER for parity with v1 and so the function works regardless of policy
-- order during migration.
CREATE OR REPLACE FUNCTION public.app_current_user_id()
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.user_id
  FROM public.sessions s
  WHERE s.token = public.session_token()
    AND s.expires_at > now()
  LIMIT 1;
$$;

-- The caller's visible project ids, SET-BASED: own projects + projects the
-- caller participates in + public projects (signed-in only, 004c). Used as
-- `project_id IN (SELECT public.visible_project_ids())` -- the IN-set is
-- materialized once per statement, then matched by index per row.
CREATE OR REPLACE FUNCTION public.visible_project_ids()
RETURNS SETOF integer
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id FROM public.projects p
  WHERE p.owner_id = public.app_current_user_id()
     OR (
          public.app_current_user_id() IS NOT NULL
          AND p.is_public
        )
  UNION
  SELECT pp.project_id FROM public.project_participants pp
  WHERE pp.user_id = public.app_current_user_id()
    AND pp.removed_at IS NULL;
$$;

-- Projects the caller can MANAGE: own + active owner/manager participant.
CREATE OR REPLACE FUNCTION public.managed_project_ids()
RETURNS SETOF integer
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id FROM public.projects p
  WHERE p.owner_id = public.app_current_user_id()
  UNION
  SELECT pp.project_id FROM public.project_participants pp
  WHERE pp.user_id = public.app_current_user_id()
    AND pp.removed_at IS NULL
    AND pp.role IN ('owner','manager');
$$;

-- Projects the caller is a MEMBER of: own + any active participant role.
CREATE OR REPLACE FUNCTION public.member_project_ids()
RETURNS SETOF integer
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id FROM public.projects p
  WHERE p.owner_id = public.app_current_user_id()
  UNION
  SELECT pp.project_id FROM public.project_participants pp
  WHERE pp.user_id = public.app_current_user_id()
    AND pp.removed_at IS NULL;
$$;

-- Scalar forms kept for the projects INSERT-RETURNING path and any scalar
-- checks (wrap in (SELECT ...) at use sites). Semantics match the set forms.
CREATE OR REPLACE FUNCTION public.is_project_manager(p_project_id integer)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_project_id IN (SELECT public.managed_project_ids());
$$;

CREATE OR REPLACE FUNCTION public.is_project_member(p_project_id integer)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_project_id IN (SELECT public.member_project_ids());
$$;

-- Read visibility: member, or public-while-signed-in (004c).
CREATE OR REPLACE FUNCTION public.can_view_project(p_project_id integer)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_project_id IN (SELECT public.visible_project_ids());
$$;

-- ----------------------------------------------------------------------------
-- 2. sessions -- anon may read/update(2 columns)/delete its OWN-TOKEN row
--    (client session lifecycle, brief point 2 option A). INSERT stays
--    function-only. Column-locked UPDATE: the client sets last_accessed_at
--    (updateLastAccessed) and expires_at (extendExpiry) only.
-- ----------------------------------------------------------------------------
CREATE POLICY sessions_select_own ON public.sessions
  FOR SELECT TO anon
  USING (token = public.session_token());

CREATE POLICY sessions_update_own_token ON public.sessions
  FOR UPDATE TO anon
  USING (token = public.session_token())
  WITH CHECK (token = public.session_token());

CREATE POLICY sessions_delete_own_token ON public.sessions
  FOR DELETE TO anon
  USING (token = public.session_token());

GRANT SELECT ON public.sessions TO anon;
GRANT UPDATE (expires_at, last_accessed_at) ON public.sessions TO anon;
GRANT DELETE ON public.sessions TO anon;

-- ----------------------------------------------------------------------------
-- 3. magic_links -- NO anon access at all (verify path = function,
--    service_role). REFERENCES stays revoked (residue, harmless).
-- ----------------------------------------------------------------------------
-- (REVOKE ALL executed in the section-0 loop; no grants, no policies.)

-- ----------------------------------------------------------------------------
-- 4. users -- signed-in directory: profile lookups by handle/email (friend
--    search, member add) need all rows; writes scoped to self. No anon INSERT
--    (sign-up runs in the function with service_role). D-053: UPDATE is
--    column-locked (the profile columns the client writes -- toUserRow in
--    src/db/transformers.ts: name, handle, email, avatar, timezone,
--    notification_preferences + updated_at); anon cannot flip is_premium /
--    premium_since / premium_note.
-- ----------------------------------------------------------------------------
CREATE POLICY users_select_signed_in ON public.users
  FOR SELECT TO anon
  USING ((SELECT public.app_current_user_id()) IS NOT NULL);

CREATE POLICY users_update_self ON public.users
  FOR UPDATE TO anon
  USING (id = (SELECT public.app_current_user_id()))
  WITH CHECK (id = (SELECT public.app_current_user_id()));

CREATE POLICY users_delete_self ON public.users
  FOR DELETE TO anon
  USING (id = (SELECT public.app_current_user_id()));

GRANT SELECT ON public.users TO anon;
GRANT UPDATE (name, handle, email, avatar, timezone, notification_preferences, updated_at)
  ON public.users TO anon;
GRANT DELETE ON public.users TO anon;

-- ----------------------------------------------------------------------------
-- 5. user_stats -- friends' public stat cards read all rows (signed-in);
--    writes scoped to self (the row is created with the account by the
--    function; the client updates its own).
-- ----------------------------------------------------------------------------
CREATE POLICY user_stats_select_signed_in ON public.user_stats
  FOR SELECT TO anon
  USING ((SELECT public.app_current_user_id()) IS NOT NULL);

CREATE POLICY user_stats_insert_self ON public.user_stats
  FOR INSERT TO anon
  WITH CHECK (user_id = (SELECT public.app_current_user_id()));

CREATE POLICY user_stats_update_self ON public.user_stats
  FOR UPDATE TO anon
  USING (user_id = (SELECT public.app_current_user_id()))
  WITH CHECK (user_id = (SELECT public.app_current_user_id()));

CREATE POLICY user_stats_delete_self ON public.user_stats
  FOR DELETE TO anon
  USING (user_id = (SELECT public.app_current_user_id()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_stats TO anon;

-- ----------------------------------------------------------------------------
-- 6. projects -- read: owner / public-while-signed-in / member (004d: row's
--    own columns first so INSERT..RETURNING passes the SELECT-policy check);
--    write: owner only.
-- ----------------------------------------------------------------------------
CREATE POLICY projects_select_member_or_public ON public.projects
  FOR SELECT TO anon
  USING (
    owner_id = (SELECT public.app_current_user_id())
    OR (is_public AND (SELECT public.app_current_user_id()) IS NOT NULL)
    OR id IN (SELECT public.member_project_ids())
  );

CREATE POLICY projects_insert_own ON public.projects
  FOR INSERT TO anon
  WITH CHECK (owner_id = (SELECT public.app_current_user_id()));

CREATE POLICY projects_update_own ON public.projects
  FOR UPDATE TO anon
  USING (id IN (SELECT public.managed_project_ids()))
  WITH CHECK (id IN (SELECT public.managed_project_ids()));

CREATE POLICY projects_delete_own ON public.projects
  FOR DELETE TO anon
  USING (id IN (SELECT public.managed_project_ids()));

GRANT SELECT, INSERT, DELETE ON public.projects TO anon;
-- D-053 column-lock pattern (run-38 review IMPORTANT): owner_id and is_public
-- are NOT anon-updateable — a manager could otherwise reassign ownership of
-- someone else's project (the policies above pin membership, not columns).
-- The client's only projects.update path writes name/description/icon
-- (useProjectSettings → toProjectRow); create() inserts owner_id once, pinned
-- by the INSERT policy to the caller. Any future ownership-transfer flow
-- belongs to service_role.
GRANT UPDATE (name, description, icon, color, total_tasks, updated_at)
  ON public.projects TO anon;

-- ----------------------------------------------------------------------------
-- 7. project_participants -- members (and signed-in public viewers) read
--    roles; INSERT: self-join on a public project (role='participant' ONLY,
--    D-053) or owner/manager adding members; UPDATE (role changes):
--    owner/manager; DELETE: own row (leave) or owner/manager (removal).
-- ----------------------------------------------------------------------------
CREATE POLICY participants_select_viewer ON public.project_participants
  FOR SELECT TO anon
  USING (
    user_id = (SELECT public.app_current_user_id())
    OR project_id IN (SELECT public.visible_project_ids())
  );

CREATE POLICY participants_insert_join_or_manager ON public.project_participants
  FOR INSERT TO anon
  WITH CHECK (
    (
      user_id = (SELECT public.app_current_user_id())
      AND role = 'participant'::project_role
      AND EXISTS (
        SELECT 1 FROM public.projects p
        WHERE p.id = project_id AND p.is_public
          AND (SELECT public.app_current_user_id()) IS NOT NULL
      )
    )
    OR project_id IN (SELECT public.managed_project_ids())
  );

CREATE POLICY participants_update_manager ON public.project_participants
  FOR UPDATE TO anon
  USING (project_id IN (SELECT public.managed_project_ids()))
  WITH CHECK (project_id IN (SELECT public.managed_project_ids()));

CREATE POLICY participants_delete_self_or_manager ON public.project_participants
  FOR DELETE TO anon
  USING (
    user_id = (SELECT public.app_current_user_id())
    OR project_id IN (SELECT public.managed_project_ids())
  );

GRANT SELECT, INSERT, DELETE ON public.project_participants TO anon;
-- D-053 column-lock pattern (run-38 review follow-up): role + removed_at are
-- the only participant columns the client writes (updateParticipantRole writes
-- {role}; removeParticipant soft-deletes {removed_at, role}). user_id and
-- project_id stay anon-read-only: reassigning a participant row to another
-- user/project must never be possible from the client.
GRANT UPDATE (role, removed_at) ON public.project_participants TO anon;

-- ----------------------------------------------------------------------------
-- 8. tasks -- read: project visibility (owner/signed-in-public/member);
--    write: project members (matches the app today; the owner/manager UI
--    gate stays client-side, as in v1 -- tightening is follow-up hardening).
-- ----------------------------------------------------------------------------
CREATE POLICY tasks_select_viewer ON public.tasks
  FOR SELECT TO anon
  USING (project_id IN (SELECT public.visible_project_ids()));

CREATE POLICY tasks_insert_member ON public.tasks
  FOR INSERT TO anon
  WITH CHECK (project_id IN (SELECT public.member_project_ids()));

CREATE POLICY tasks_update_member ON public.tasks
  FOR UPDATE TO anon
  USING (project_id IN (SELECT public.member_project_ids()))
  WITH CHECK (project_id IN (SELECT public.member_project_ids()));

CREATE POLICY tasks_delete_member ON public.tasks
  FOR DELETE TO anon
  USING (project_id IN (SELECT public.member_project_ids()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.tasks TO anon;

-- ----------------------------------------------------------------------------
-- 9. task_statuses -- read: own rows + rows of visible projects (member info,
--    rings); INSERT: own row, or owner/manager creating rows for members
--    (add-member / join flows); UPDATE: strictly own (completions are
--    personal); DELETE: own, or owner/manager clearing a removed member's
--    rows. The per-row EXISTS over tasks is a pkey-lookup class check; the
--    expensive caller/set resolution happens once per statement via the
--    InitPlan inside visible/managed_project_ids().
-- ----------------------------------------------------------------------------
CREATE POLICY statuses_select_viewer ON public.task_statuses
  FOR SELECT TO anon
  USING (
    user_id = (SELECT public.app_current_user_id())
    OR EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id
        AND t.project_id IN (SELECT public.visible_project_ids())
    )
  );

CREATE POLICY statuses_insert_own_or_manager ON public.task_statuses
  FOR INSERT TO anon
  WITH CHECK (
    user_id = (SELECT public.app_current_user_id())
    OR EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id
        AND t.project_id IN (SELECT public.managed_project_ids())
    )
  );

CREATE POLICY statuses_update_own ON public.task_statuses
  FOR UPDATE TO anon
  USING (user_id = (SELECT public.app_current_user_id()))
  WITH CHECK (user_id = (SELECT public.app_current_user_id()));

CREATE POLICY statuses_delete_own_or_manager ON public.task_statuses
  FOR DELETE TO anon
  USING (
    user_id = (SELECT public.app_current_user_id())
    OR EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id
        AND t.project_id IN (SELECT public.managed_project_ids())
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.task_statuses TO anon;

-- ----------------------------------------------------------------------------
-- 10. completion_logs -- strictly own rows (the XP ledger).
-- ----------------------------------------------------------------------------
CREATE POLICY completion_logs_select_own ON public.completion_logs
  FOR SELECT TO anon
  USING (user_id = (SELECT public.app_current_user_id()));

CREATE POLICY completion_logs_insert_own ON public.completion_logs
  FOR INSERT TO anon
  WITH CHECK (user_id = (SELECT public.app_current_user_id()));

CREATE POLICY completion_logs_update_own ON public.completion_logs
  FOR UPDATE TO anon
  USING (user_id = (SELECT public.app_current_user_id()))
  WITH CHECK (user_id = (SELECT public.app_current_user_id()));

CREATE POLICY completion_logs_delete_own ON public.completion_logs
  FOR DELETE TO anon
  USING (user_id = (SELECT public.app_current_user_id()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.completion_logs TO anon;

-- ----------------------------------------------------------------------------
-- 11. notifications -- own rows for read/update/delete; INSERT by any
--     signed-in caller (client-driven notifications on behalf of others:
--     friend requests, project-joined, task events; spam potential inherent
--     to the client-driven design, unchanged from v1).
-- ----------------------------------------------------------------------------
CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT TO anon
  USING (user_id = (SELECT public.app_current_user_id()));

CREATE POLICY notifications_insert_signed_in ON public.notifications
  FOR INSERT TO anon
  WITH CHECK ((SELECT public.app_current_user_id()) IS NOT NULL);

CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE TO anon
  USING (user_id = (SELECT public.app_current_user_id()))
  WITH CHECK (user_id = (SELECT public.app_current_user_id()));

CREATE POLICY notifications_delete_own ON public.notifications
  FOR DELETE TO anon
  USING (user_id = (SELECT public.app_current_user_id()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO anon;

-- ----------------------------------------------------------------------------
-- 12. task_recurrence -- follows the parent task's project
--     visibility/membership (per-row EXISTS over tasks = pkey lookup; set
--     resolution once per statement).
-- ----------------------------------------------------------------------------
CREATE POLICY recurrence_select_viewer ON public.task_recurrence
  FOR SELECT TO anon
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id
        AND t.project_id IN (SELECT public.visible_project_ids())
    )
  );

CREATE POLICY recurrence_insert_member ON public.task_recurrence
  FOR INSERT TO anon
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id
        AND t.project_id IN (SELECT public.member_project_ids())
    )
  );

CREATE POLICY recurrence_update_member ON public.task_recurrence
  FOR UPDATE TO anon
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id
        AND t.project_id IN (SELECT public.member_project_ids())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id
        AND t.project_id IN (SELECT public.member_project_ids())
    )
  );

CREATE POLICY recurrence_delete_member ON public.task_recurrence
  FOR DELETE TO anon
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id
        AND t.project_id IN (SELECT public.member_project_ids())
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.task_recurrence TO anon;

-- ----------------------------------------------------------------------------
-- 13. friends -- see/accept own edges (either direction); insert own
--     outgoing; delete either own edge (unfriend deletes both directions).
-- ----------------------------------------------------------------------------
CREATE POLICY friends_select_own_edge ON public.friends
  FOR SELECT TO anon
  USING (
    user_id = (SELECT public.app_current_user_id())
    OR friend_id = (SELECT public.app_current_user_id())
  );

CREATE POLICY friends_insert_own_edge ON public.friends
  FOR INSERT TO anon
  WITH CHECK (user_id = (SELECT public.app_current_user_id()));

CREATE POLICY friends_update_either ON public.friends
  FOR UPDATE TO anon
  USING (
    user_id = (SELECT public.app_current_user_id())
    OR friend_id = (SELECT public.app_current_user_id())
  )
  WITH CHECK (
    user_id = (SELECT public.app_current_user_id())
    OR friend_id = (SELECT public.app_current_user_id())
  );

CREATE POLICY friends_delete_either ON public.friends
  FOR DELETE TO anon
  USING (
    user_id = (SELECT public.app_current_user_id())
    OR friend_id = (SELECT public.app_current_user_id())
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.friends TO anon;

-- ----------------------------------------------------------------------------
-- 14. ai_usage_logs -- anon SELECT-only (D-053). Zero client callers for
--     writes (consume_ai_usage() RPC, service_role-only EXECUTE per 003, is
--     the only writer). Anon-writable usage rows = forgeable counters.
-- ----------------------------------------------------------------------------
CREATE POLICY ai_usage_select_own ON public.ai_usage_logs
  FOR SELECT TO anon
  USING (user_id = (SELECT public.app_current_user_id()));

GRANT SELECT ON public.ai_usage_logs TO anon;

-- ----------------------------------------------------------------------------
-- 15. Sequence usage -- serial defaults need USAGE on sequences (001's
--     explicit grants do not include them; harmless: policies still gate
--     every row).
-- ----------------------------------------------------------------------------
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 15b. FK CASCADES FOR TASK DELETION (kept from run 15) -- all four child
--   FKs on tasks (001) have NO ON DELETE action and the app's delete flow
--   removes child rows first. Postgres filters DELETE targets through the
--   table's SELECT policies -- a manager-scoped DELETE on completion_logs/
--   notifications can NEVER reach rows hidden by their own-only SELECT
--   policies. The cascade is the only mechanism preserving the product flow
--   (owner/manager deletes a task -> ALL participants' statuses/logs/
--   notifications for it go with it). Client counterpart already live
--   (deletes key on task_id).
-- ----------------------------------------------------------------------------
ALTER TABLE public.task_statuses
  DROP CONSTRAINT task_statuses_task_id_fkey,
  ADD CONSTRAINT task_statuses_task_id_fkey
    FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE CASCADE;

ALTER TABLE public.completion_logs
  DROP CONSTRAINT completion_logs_task_id_fkey,
  ADD CONSTRAINT completion_logs_task_id_fkey
    FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE CASCADE;

ALTER TABLE public.notifications
  DROP CONSTRAINT notifications_task_id_fkey,
  ADD CONSTRAINT notifications_task_id_fkey
    FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE CASCADE;

ALTER TABLE public.task_recurrence
  DROP CONSTRAINT task_recurrence_task_id_fkey,
  ADD CONSTRAINT task_recurrence_task_id_fkey
    FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE CASCADE;

-- ----------------------------------------------------------------------------
-- 16. Gap 4 (004b): lock the leftover 001 SECURITY DEFINER functions --
--     EXECUTE to owner only. TRUNCATE re-revoke (table privilege, not
--     covered by policies).
-- ----------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.delete_task_completely(integer)
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.create_task_with_statuses(integer, integer, text, text, text, text, timestamp with time zone, integer, integer, boolean, integer[])
  FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users','user_stats','projects','project_participants','tasks',
    'task_statuses','completion_logs','notifications','task_recurrence',
    'magic_links','sessions','friends','ai_usage_logs'
  ] LOOP
    EXECUTE format('REVOKE TRUNCATE ON public.%I FROM anon', t);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';


-- ===================== 004x =====================
-- 004x — Claude gate add-ons to 004 v3 (fa9d9e8), 2026-12-02, Life OS D-20261123-01. Revision 2 (adds block j).
-- Apply AFTER 004_rls_scoped_policies.sql (v3), as postgres. Supersedes 004e / 004f drafts.
-- Each block fixes something the real clients do that v3 as built refuses or silently hides.

-- (e) Add member / join / re-add: both clients UPSERT {project_id,user_id,role,added_at,removed_at}
--     (projects.ts addParticipant). ON CONFLICT DO UPDATE needs UPDATE privilege on every payload
--     column even when no conflict happens. v3 grants (role, removed_at) only -> 42501.
GRANT UPDATE (project_id, user_id, added_at) ON public.project_participants TO anon;

-- (g) Leave a project: the client soft-removes the caller's OWN row (UPDATE removed_at, role =
--     'participant'; useLeaveProject -> removeParticipant) without checking the row count. v3 allows
--     UPDATE to managers only, so a plain member's "Leave" deletes their task statuses, says
--     "Left project", and leaves them a member. Rejoining a public project after leaving is the same
--     upsert as (e) and lands on the UPDATE path.
--     Rule: you may update your own row only to (1) stay/become a plain participant AND (2) either
--     mark yourself removed, or be active in a PUBLIC project (= the self-join rule) AND (3) only in a
--     project you can currently see (stops moving your row into someone's private project).
DROP POLICY IF EXISTS participants_update_self_leave_or_rejoin ON public.project_participants;
CREATE POLICY participants_update_self_leave_or_rejoin ON public.project_participants
  FOR UPDATE TO anon
  USING (user_id = (SELECT public.app_current_user_id()))
  WITH CHECK (
    user_id = (SELECT public.app_current_user_id())
    AND role = 'participant'::project_role
    AND project_id IN (SELECT public.visible_project_ids())
    AND (
      removed_at IS NOT NULL
      OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.is_public)
    )
  );

-- (h) Teammates' completion details: task cards read completion_logs for all members of a task
--     (useProjectCompletionLogs -> getAllForTasks, no user filter) to show who finished when, ring
--     colour and "late". v3 returns own rows only, so those silently disappear. Same visibility as
--     task_statuses: own rows, or rows of tasks in projects the caller can see.
DROP POLICY IF EXISTS completion_logs_select_own ON public.completion_logs;
DROP POLICY IF EXISTS completion_logs_select_own_or_viewer ON public.completion_logs;
CREATE POLICY completion_logs_select_own_or_viewer ON public.completion_logs
  FOR SELECT TO anon
  USING (
    user_id = (SELECT public.app_current_user_id())
    OR EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id
        AND t.project_id IN (SELECT public.visible_project_ids())
    )
  );

-- (f) Hardening: v3 lets any signed-in user insert an OWN task_statuses row for ANY task id, which
--     makes them appear on tasks of private projects. Own rows now need a task the caller can see.
--     The manager branch is unchanged. (Plain members creating tasks stays refused: the UI offers
--     task creation to owners/managers only.)
DROP POLICY IF EXISTS statuses_insert_own_or_manager ON public.task_statuses;
CREATE POLICY statuses_insert_own_or_manager ON public.task_statuses
  FOR INSERT TO anon
  WITH CHECK (
    (
      user_id = (SELECT public.app_current_user_id())
      AND EXISTS (
        SELECT 1 FROM public.tasks t
        WHERE t.id = task_id
          AND t.project_id IN (SELECT public.visible_project_ids())
      )
    )
    OR EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id
        AND t.project_id IN (SELECT public.managed_project_ids())
    )
  );

-- (i) Delete a project: project-level notifications (joined, role changed, project updated...) belong
--     to OTHER members and carry project_id. Under scoped rules the owner can delete only own
--     notifications, so the staging client's delete sequence leaves them behind and the final
--     DELETE on projects fails (23503, notifications_project_id_fkey). Proven on project 63.
--     Same answer v3 already uses for the four task child tables: let the database cascade.
ALTER TABLE public.notifications
  DROP CONSTRAINT notifications_project_id_fkey,
  ADD CONSTRAINT notifications_project_id_fkey
    FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

-- (j) Sessions: v3 lets a caller update its own-token row with no expiry check, and expires_at is
--     writable, so an EXPIRED (old or stolen) token could push its own expiry into the future and come
--     back to life. Both clients only extend a session they just read as unexpired
--     (sessions?token=eq...&expires_at=gt.now), so requiring an unexpired row costs them nothing.
DROP POLICY IF EXISTS sessions_update_own_token ON public.sessions;
CREATE POLICY sessions_update_own_token ON public.sessions
  FOR UPDATE TO anon
  USING (token = public.session_token() AND expires_at > now())
  WITH CHECK (token = public.session_token());

NOTIFY pgrst, 'reload schema';

-- ===================== 004y =====================
-- 004y — owner rulings of 2026-12-02 on top of 004 v3 + 004x (Life OS D-20261202-12..17, D-20261123-01).
-- Apply AFTER 004x, as postgres. DRAFT: psql-rehearsed on a scratch copy; NOT yet browser-gated.
-- U = (SELECT public.app_current_user_id())

-- (1) Only the project OWNER deletes a project (D-20261202-14). v3 allowed managers.
DROP POLICY IF EXISTS projects_delete_own ON public.projects;
DROP POLICY IF EXISTS projects_delete_owner ON public.projects;
CREATE POLICY projects_delete_owner ON public.projects
  FOR DELETE TO anon
  USING (owner_id = (SELECT public.app_current_user_id()));

--     Hard-deleting member rows is only used by the project-delete sequence (leave / remove are soft
--     updates). Managers could wipe a project's member list through the API: now own row or owner only.
DROP POLICY IF EXISTS participants_delete_self_or_manager ON public.project_participants;
DROP POLICY IF EXISTS participants_delete_self_or_owner ON public.project_participants;
CREATE POLICY participants_delete_self_or_owner ON public.project_participants
  FOR DELETE TO anon
  USING (
    user_id = (SELECT public.app_current_user_id())
    OR project_id IN (
      SELECT p.id FROM public.projects p
      WHERE p.owner_id = (SELECT public.app_current_user_id())
    )
  );

-- (2) Tasks (D-20261202-16/17): any member may ADD a task (as themselves); only owner and managers
--     may change or delete a task, member-created ones included.
DROP POLICY IF EXISTS tasks_insert_member ON public.tasks;
CREATE POLICY tasks_insert_member ON public.tasks
  FOR INSERT TO anon
  WITH CHECK (
    project_id IN (SELECT public.member_project_ids())
    AND creator_id = (SELECT public.app_current_user_id())
  );
DROP POLICY IF EXISTS tasks_update_member ON public.tasks;
DROP POLICY IF EXISTS tasks_update_manager ON public.tasks;
CREATE POLICY tasks_update_manager ON public.tasks
  FOR UPDATE TO anon
  USING (project_id IN (SELECT public.managed_project_ids()))
  WITH CHECK (project_id IN (SELECT public.managed_project_ids()));
DROP POLICY IF EXISTS tasks_delete_member ON public.tasks;
DROP POLICY IF EXISTS tasks_delete_manager ON public.tasks;
CREATE POLICY tasks_delete_manager ON public.tasks
  FOR DELETE TO anon
  USING (project_id IN (SELECT public.managed_project_ids()));

--     task_recurrence: no client inserts or updates it; only managers' delete clean-up touches it.
DROP POLICY IF EXISTS recurrence_insert_member ON public.task_recurrence;
DROP POLICY IF EXISTS recurrence_update_member ON public.task_recurrence;
DROP POLICY IF EXISTS recurrence_delete_member ON public.task_recurrence;
DROP POLICY IF EXISTS recurrence_insert_manager ON public.task_recurrence;
DROP POLICY IF EXISTS recurrence_update_manager ON public.task_recurrence;
DROP POLICY IF EXISTS recurrence_delete_manager ON public.task_recurrence;
CREATE POLICY recurrence_insert_manager ON public.task_recurrence
  FOR INSERT TO anon
  WITH CHECK (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id
                      AND t.project_id IN (SELECT public.managed_project_ids())));
CREATE POLICY recurrence_update_manager ON public.task_recurrence
  FOR UPDATE TO anon
  USING (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id
                 AND t.project_id IN (SELECT public.managed_project_ids())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id
                      AND t.project_id IN (SELECT public.managed_project_ids())));
CREATE POLICY recurrence_delete_manager ON public.task_recurrence
  FOR DELETE TO anon
  USING (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id
                 AND t.project_id IN (SELECT public.managed_project_ids())));

--     A member who adds a task also writes one status row per project member (createTaskAtomic).
--     Third branch: caller is a member of the task's project AND the target user is that project's
--     owner or an active participant.
DROP POLICY IF EXISTS statuses_insert_own_or_manager ON public.task_statuses;
DROP POLICY IF EXISTS statuses_insert_own_manager_or_member ON public.task_statuses;
CREATE POLICY statuses_insert_own_manager_or_member ON public.task_statuses
  FOR INSERT TO anon
  WITH CHECK (
    (
      user_id = (SELECT public.app_current_user_id())
      AND EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id
                  AND t.project_id IN (SELECT public.visible_project_ids()))
    )
    OR EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id
               AND t.project_id IN (SELECT public.managed_project_ids()))
    OR EXISTS (
      SELECT 1 FROM public.tasks t
      JOIN public.projects p ON p.id = t.project_id
      WHERE t.id = task_id
        AND t.project_id IN (SELECT public.member_project_ids())
        AND (
          p.owner_id = task_statuses.user_id
          OR EXISTS (SELECT 1 FROM public.project_participants pp
                     WHERE pp.project_id = t.project_id
                       AND pp.user_id = task_statuses.user_id
                       AND pp.removed_at IS NULL)
        )
    )
  );

-- (3) Friend requests cannot be forged (D-20261202-15): a request is always user_id = sender with
--     status 'pending' (the column default is 'accepted'); only the RECIPIENT can change it, and only
--     the status. Deleting stays allowed for either side (cancel, reject, unfriend, stale clean-up).
DROP POLICY IF EXISTS friends_insert_own_edge ON public.friends;
CREATE POLICY friends_insert_own_edge ON public.friends
  FOR INSERT TO anon
  WITH CHECK (user_id = (SELECT public.app_current_user_id()) AND status = 'pending');
DROP POLICY IF EXISTS friends_update_either ON public.friends;
DROP POLICY IF EXISTS friends_update_recipient ON public.friends;
CREATE POLICY friends_update_recipient ON public.friends
  FOR UPDATE TO anon
  USING (friend_id = (SELECT public.app_current_user_id()))
  WITH CHECK (friend_id = (SELECT public.app_current_user_id()));
REVOKE UPDATE ON public.friends FROM anon;
GRANT UPDATE (status) ON public.friends TO anon;

-- (4) Notifications cannot be sent to arbitrary users (D-20261202-15). Allowed recipients:
--     yourself; someone who shares a project with you (you are owner/active member, they are the
--     owner or have a member row, removed or not); or, for friend_request / friend_accepted only, the
--     other side of a friends row with you. A project_id / task_id on the row must be one you can see.
--     (project-deleted notices carry no project_id and are sent before the delete: covered by
--     "shares a project".)
DROP POLICY IF EXISTS notifications_insert_signed_in ON public.notifications;
DROP POLICY IF EXISTS notifications_insert_linked_recipient ON public.notifications;
CREATE POLICY notifications_insert_linked_recipient ON public.notifications
  FOR INSERT TO anon
  WITH CHECK (
    (SELECT public.app_current_user_id()) IS NOT NULL
    AND (project_id IS NULL OR project_id IN (SELECT public.visible_project_ids()))
    AND (task_id IS NULL OR EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id
                                     AND t.project_id IN (SELECT public.visible_project_ids())))
    AND (
      user_id = (SELECT public.app_current_user_id())
      OR EXISTS (SELECT 1 FROM public.project_participants pp
                 WHERE pp.user_id = notifications.user_id
                   AND pp.project_id IN (SELECT public.member_project_ids()))
      OR EXISTS (SELECT 1 FROM public.projects p
                 WHERE p.owner_id = notifications.user_id
                   AND p.id IN (SELECT public.member_project_ids()))
      OR (
        type IN ('friend_request'::notification_type, 'friend_accepted'::notification_type)
        AND EXISTS (SELECT 1 FROM public.friends f
                    WHERE (f.user_id = (SELECT public.app_current_user_id()) AND f.friend_id = notifications.user_id)
                       OR (f.friend_id = (SELECT public.app_current_user_id()) AND f.user_id = notifications.user_id))
      )
    )
  );

-- (5) First step of "other users see only display fields" (D-20261202-13): a read-only view with
--     id, name, handle, avatar, created_at for signed-in callers. Nothing uses it yet. Once both app
--     builds read OTHER users through this view, a later file narrows public.users to the own row.
CREATE OR REPLACE VIEW public.user_profiles AS
  SELECT u.id, u.name, u.handle, u.avatar, u.created_at
  FROM public.users u
  WHERE (SELECT public.app_current_user_id()) IS NOT NULL;
REVOKE ALL ON public.user_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.user_profiles TO anon;

NOTIFY pgrst, 'reload schema';

COMMIT;
