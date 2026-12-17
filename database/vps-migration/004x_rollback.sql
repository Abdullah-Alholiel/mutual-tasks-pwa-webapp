-- Undoes 004x only (back to 004 v3 as built). To leave the scoped rules entirely, run this and then
-- 004_rollback_rls.sql (which also works on its own: it drops every policy on the 13 tables first).
BEGIN;
REVOKE UPDATE (project_id, user_id, added_at) ON public.project_participants FROM anon;
DROP POLICY IF EXISTS participants_update_self_leave_or_rejoin ON public.project_participants;
DROP POLICY IF EXISTS completion_logs_select_own_or_viewer ON public.completion_logs;
DROP POLICY IF EXISTS completion_logs_select_own ON public.completion_logs;
CREATE POLICY completion_logs_select_own ON public.completion_logs
  FOR SELECT TO anon
  USING (user_id = (SELECT public.app_current_user_id()));
DROP POLICY IF EXISTS statuses_insert_own_or_manager ON public.task_statuses;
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
ALTER TABLE public.notifications
  DROP CONSTRAINT notifications_project_id_fkey,
  ADD CONSTRAINT notifications_project_id_fkey
    FOREIGN KEY (project_id) REFERENCES public.projects(id);
DROP POLICY IF EXISTS sessions_update_own_token ON public.sessions;
CREATE POLICY sessions_update_own_token ON public.sessions
  FOR UPDATE TO anon
  USING (token = public.session_token())
  WITH CHECK (token = public.session_token());
NOTIFY pgrst, 'reload schema';
COMMIT;
