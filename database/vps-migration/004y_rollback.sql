-- Undoes 004y only (back to 004 v3 + 004x revision 2).
BEGIN;
DROP VIEW IF EXISTS public.user_profiles;
DROP POLICY IF EXISTS projects_delete_owner ON public.projects;
DROP POLICY IF EXISTS projects_delete_own ON public.projects;
CREATE POLICY projects_delete_own ON public.projects FOR DELETE TO anon
  USING (id IN (SELECT public.managed_project_ids()));
DROP POLICY IF EXISTS participants_delete_self_or_owner ON public.project_participants;
DROP POLICY IF EXISTS participants_delete_self_or_manager ON public.project_participants;
CREATE POLICY participants_delete_self_or_manager ON public.project_participants FOR DELETE TO anon
  USING (user_id = (SELECT public.app_current_user_id()) OR project_id IN (SELECT public.managed_project_ids()));
DROP POLICY IF EXISTS tasks_insert_member ON public.tasks;
CREATE POLICY tasks_insert_member ON public.tasks FOR INSERT TO anon
  WITH CHECK (project_id IN (SELECT public.member_project_ids()));
DROP POLICY IF EXISTS tasks_update_manager ON public.tasks;
DROP POLICY IF EXISTS tasks_update_member ON public.tasks;
CREATE POLICY tasks_update_member ON public.tasks FOR UPDATE TO anon
  USING (project_id IN (SELECT public.member_project_ids()))
  WITH CHECK (project_id IN (SELECT public.member_project_ids()));
DROP POLICY IF EXISTS tasks_delete_manager ON public.tasks;
DROP POLICY IF EXISTS tasks_delete_member ON public.tasks;
CREATE POLICY tasks_delete_member ON public.tasks FOR DELETE TO anon
  USING (project_id IN (SELECT public.member_project_ids()));
DROP POLICY IF EXISTS recurrence_insert_manager ON public.task_recurrence;
DROP POLICY IF EXISTS recurrence_update_manager ON public.task_recurrence;
DROP POLICY IF EXISTS recurrence_delete_manager ON public.task_recurrence;
DROP POLICY IF EXISTS recurrence_insert_member ON public.task_recurrence;
DROP POLICY IF EXISTS recurrence_update_member ON public.task_recurrence;
DROP POLICY IF EXISTS recurrence_delete_member ON public.task_recurrence;
CREATE POLICY recurrence_insert_member ON public.task_recurrence FOR INSERT TO anon
  WITH CHECK (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND t.project_id IN (SELECT public.member_project_ids())));
CREATE POLICY recurrence_update_member ON public.task_recurrence FOR UPDATE TO anon
  USING (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND t.project_id IN (SELECT public.member_project_ids())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND t.project_id IN (SELECT public.member_project_ids())));
CREATE POLICY recurrence_delete_member ON public.task_recurrence FOR DELETE TO anon
  USING (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND t.project_id IN (SELECT public.member_project_ids())));
DROP POLICY IF EXISTS statuses_insert_own_manager_or_member ON public.task_statuses;
DROP POLICY IF EXISTS statuses_insert_own_or_manager ON public.task_statuses;
CREATE POLICY statuses_insert_own_or_manager ON public.task_statuses FOR INSERT TO anon
  WITH CHECK (
    (user_id = (SELECT public.app_current_user_id())
     AND EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND t.project_id IN (SELECT public.visible_project_ids())))
    OR EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND t.project_id IN (SELECT public.managed_project_ids()))
  );
DROP POLICY IF EXISTS friends_insert_own_edge ON public.friends;
CREATE POLICY friends_insert_own_edge ON public.friends FOR INSERT TO anon
  WITH CHECK (user_id = (SELECT public.app_current_user_id()));
DROP POLICY IF EXISTS friends_update_recipient ON public.friends;
DROP POLICY IF EXISTS friends_update_either ON public.friends;
CREATE POLICY friends_update_either ON public.friends FOR UPDATE TO anon
  USING (user_id = (SELECT public.app_current_user_id()) OR friend_id = (SELECT public.app_current_user_id()))
  WITH CHECK (user_id = (SELECT public.app_current_user_id()) OR friend_id = (SELECT public.app_current_user_id()));
REVOKE UPDATE (status) ON public.friends FROM anon;
GRANT UPDATE ON public.friends TO anon;
DROP POLICY IF EXISTS notifications_insert_linked_recipient ON public.notifications;
DROP POLICY IF EXISTS notifications_insert_signed_in ON public.notifications;
CREATE POLICY notifications_insert_signed_in ON public.notifications FOR INSERT TO anon
  WITH CHECK ((SELECT public.app_current_user_id()) IS NOT NULL);
NOTIFY pgrst, 'reload schema';
COMMIT;
