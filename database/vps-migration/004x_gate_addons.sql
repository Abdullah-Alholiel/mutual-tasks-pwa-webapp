-- 004x — Claude gate add-ons to 004 v3 (fa9d9e8), 2026-12-02, Life OS D-20261123-01. Revision 2 (adds block j).
-- Apply AFTER 004_rls_scoped_policies.sql (v3), as postgres. Supersedes 004e / 004f drafts.
-- Each block fixes something the real clients do that v3 as built refuses or silently hides.
BEGIN;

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
COMMIT;
