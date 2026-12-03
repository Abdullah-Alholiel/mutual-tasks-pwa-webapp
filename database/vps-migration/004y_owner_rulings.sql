-- 004y — owner rulings of 2026-12-02 on top of 004 v3 + 004x (Life OS D-20261202-12..17, D-20261123-01).
-- Apply AFTER 004x, as postgres. DRAFT: psql-rehearsed on a scratch copy; NOT yet browser-gated.
-- U = (SELECT public.app_current_user_id())
BEGIN;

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
