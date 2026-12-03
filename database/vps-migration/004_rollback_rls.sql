-- FULL ROLLBACK of 004 v3 + 004x + 004y in one file (Claude, 2026-12-02, revision 2: rules first, FK second).
-- Safe from any state. Part 1 is 004_rollback_rls.sql (v3) unchanged.
-- ============================================================================
-- 004_rollback_rls.sql (v3, 2026-11-29) — restore the CURRENT pre-apply
-- production state (the 39 Allow-all policies of 001)
-- ============================================================================
-- Use ONLY if 004_rls_scoped_policies.sql (v3) must be undone (owner
-- instruction or rehearsal failure). Restores exactly the state production is
-- in TODAY (verified live 2026-11-29 ~22:35 UTC via pg_policies):
--   * Allow-all FOR ALL policies for anon/authenticated/service_role on all
--     13 tables (USING(true) WITH CHECK(true)) — the KNOWN-INSECURE state.
--   * anon full DML on every table (001's grants), TRUNCATE included.
--   * the two 001-era SECURITY DEFINER functions re-granted EXECUTE to
--     PUBLIC (undoing 004b/v3's section 16).
--   * FK constraints WITHOUT ON DELETE action (undoing section 15b).
-- The 2026-11-29 17:11 apply + 17:14 rollback left two residues this file
-- does NOT "fix" (they are the live state and harmless):
--   * anon REFERENCES on sessions/magic_links stays revoked.
--   * the six SECURITY DEFINER helpers still exist on prod (unused). This
--     rollback drops the ones v3 adds/changes that shadow prod names only if
--     trivially safe — in fact it leaves ALL functions untouched: prod
--     already carries v1 helper bodies; after a rollback they are unused
--     (no policy references them). Stated per the brief: residue honest.
--
-- Idempotent: drops EVERY policy on the 13 tables (scoped ones included)
-- before recreating Allow-all, so 004 v3 can be re-applied afterwards.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  t text;
  pol_name text;
BEGIN
  -- 1. Drop EVERY existing policy on the 13 tables (scoped or Allow-all)
  FOREACH t IN ARRAY ARRAY[
    'users','user_stats','projects','project_participants','tasks',
    'task_statuses','completion_logs','notifications','task_recurrence',
    'magic_links','sessions','friends','ai_usage_logs'
  ] LOOP
    FOR pol_name IN
      SELECT policyname FROM pg_policies
      WHERE schemaname = 'public' AND tablename = t
    LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', pol_name, t);
    END LOOP;
  END LOOP;

  -- 2. Undo v3's privilege changes: re-grant anon full DML everywhere
  --    (001-era parity). GRANTs are additive/idempotent. REFERENCES is NOT
  --    re-granted (live prod residue, harmless — see header).
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.sessions TO anon';
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.magic_links TO anon';
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.users TO anon';
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_stats TO anon';
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.projects TO anon';
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_participants TO anon';
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.tasks TO anon';
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.task_statuses TO anon';
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.completion_logs TO anon';
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO anon';
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.task_recurrence TO anon';
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.friends TO anon';
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_usage_logs TO anon';

  -- 2b. Undo v3's FK cascades: recreate 001's constraint definitions with
  --     NO ON DELETE action.
  EXECUTE 'ALTER TABLE public.task_statuses DROP CONSTRAINT task_statuses_task_id_fkey';
  EXECUTE 'ALTER TABLE public.task_statuses ADD CONSTRAINT task_statuses_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.tasks(id)';
  EXECUTE 'ALTER TABLE public.completion_logs DROP CONSTRAINT completion_logs_task_id_fkey';
  EXECUTE 'ALTER TABLE public.completion_logs ADD CONSTRAINT completion_logs_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.tasks(id)';
  EXECUTE 'ALTER TABLE public.notifications DROP CONSTRAINT notifications_task_id_fkey';
  EXECUTE 'ALTER TABLE public.notifications ADD CONSTRAINT notifications_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.tasks(id)';
  EXECUTE 'ALTER TABLE public.task_recurrence DROP CONSTRAINT task_recurrence_task_id_fkey';
  EXECUTE 'ALTER TABLE public.task_recurrence ADD CONSTRAINT task_recurrence_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.tasks(id)';

  -- 2c. Undo 004b/v3 section 16: restore the 001-era EXECUTE grants on the
  --     two leftover SECURITY DEFINER functions.
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.delete_task_completely(integer) TO PUBLIC, anon, authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.create_task_with_statuses(integer, integer, text, text, text, text, timestamp with time zone, integer, integer, boolean, integer[]) TO PUBLIC, anon, authenticated';

  -- 3. Recreate the Allow-all policies (001-era state, insecure by design)
  FOREACH t IN ARRAY ARRAY[
    'users','user_stats','projects','project_participants','tasks',
    'task_statuses','completion_logs','notifications','task_recurrence',
    'magic_links','sessions','friends','ai_usage_logs'
  ] LOOP
    pol_name := 'Allow all for anon on ' || t;
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO anon USING (true) WITH CHECK (true)', pol_name, t);

    pol_name := 'Allow all for authenticated on ' || t;
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true)', pol_name, t);

    pol_name := 'Allow all for service_role on ' || t;
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)', pol_name, t);
  END LOOP;

  -- 4. Restore the anon TRUNCATE grants of the Allow-all era (insecure by
  --    design; this file exists to reproduce the pre-apply state exactly).
  FOREACH t IN ARRAY ARRAY[
    'users','user_stats','projects','project_participants','tasks',
    'task_statuses','completion_logs','notifications','task_recurrence',
    'magic_links','sessions','friends','ai_usage_logs'
  ] LOOP
    EXECUTE format('GRANT TRUNCATE ON public.%I TO anon', t);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;


-- Part 2 (after the rules are open again): undo the one schema change 004x made.
-- Do NOT run 004x_rollback.sql or 004y_rollback.sql after this file (they would put scoped rules back).
BEGIN;
DROP VIEW IF EXISTS public.user_profiles;
ALTER TABLE public.notifications
  DROP CONSTRAINT notifications_project_id_fkey,
  ADD CONSTRAINT notifications_project_id_fkey
    FOREIGN KEY (project_id) REFERENCES public.projects(id);
COMMIT;
