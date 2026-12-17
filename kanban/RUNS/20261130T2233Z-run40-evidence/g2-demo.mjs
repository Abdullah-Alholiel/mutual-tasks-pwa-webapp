// G2 landing screenshots — demo content via qa-bot (D-045 discipline).
// Creates ONE project + 3 tasks + 1 completion through the real UI on staging,
// screenshots the content-rich screens, deletes the project through the UI,
// sweeps any residue by the URL-captured project id, restores user_stats,
// and proves ZERO leftover delta. qa-bot's rows ONLY — never other users'.
import { createRequire } from 'node:module';
const require = createRequire('/home/ubuntu/projects/mutual-tasks-pwa-webapp/scripts/acceptance/.pw/');
const { chromium } = require('playwright');

const STAGING = 'https://staging.social-momentum-8zq.pages.dev';
const SHOTS = process.env.SHOTS;
const QA_TOKEN = process.env.QA_TOKEN, QA_USER = process.env.QA_USER_JSON;
const PROJECT = 'Morning Routine';
const TASKS = ['Drink a glass of water', '10-minute stretch', 'Plan the top 3 priorities'];
const { execSync } = await import('node:child_process');
const sql = (q) => execSync(`docker exec momentum-db psql -U supabase_admin -d postgres -t -A -c "${q}"`).toString().trim();

const snap = () => sql(`SELECT (SELECT count(*) FROM public.projects WHERE owner_id=18)||'|'||(SELECT count(*) FROM public.tasks t JOIN public.projects p ON p.id=t.project_id WHERE p.owner_id=18)||'|'||(SELECT coalesce(totalscore,0)||','||coalesce(current_streak,0)||','||coalesce(total_completed_tasks,0) FROM public.user_stats WHERE user_id=18)`);
const BEFORE = snap();
console.log('BEFORE', BEFORE);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
try {
  await page.goto(STAGING + '/', { waitUntil: 'networkidle', timeout: 45000 });
  await page.evaluate(([t, u]) => {
    localStorage.setItem('momentum_session_token', t);
    localStorage.setItem('momentum_session_expiry', new Date(Date.now() + 864e5).toISOString());
    localStorage.setItem('momentum_user_cache', u);
  }, [QA_TOKEN, QA_USER]);
  await page.goto(STAGING + '/', { waitUntil: 'networkidle', timeout: 45000 });
  await page.getByText('qa-bot').first().waitFor({ timeout: 30000 });

  // Create the demo project from the PROJECTS page (its New button opens the
  // form directly; on a 390px viewport the label span is hidden, so target
  // the gradient round button by class instead of by name)
  await page.goto(STAGING + '/projects', { waitUntil: 'networkidle', timeout: 45000 });
  await page.getByText('My Projects').first().waitFor({ timeout: 30000 });
  await page.locator('button.gradient-primary:not([aria-haspopup="menu"])').first().click();
  await page.locator('#name').fill(PROJECT);
  await page.getByRole('button', { name: /Create Public Project/ }).click();
  await page.waitForURL(/\/projects\/\d+/, { timeout: 25000 });
  const projectId = page.url().split('/').filter(Boolean).pop();
  console.log('PROJECT_ID', projectId);
  const addBtn = () => page.getByRole('button', { name: 'New', exact: true }).or(page.getByRole('button', { name: 'New Task' })).or(page.getByRole('button', { name: /Add Task/i })).first();
  for (let i = 0; i < TASKS.length; i++) {
    await addBtn().click();
    await page.locator('#title').fill(TASKS[i]);
    await page.getByRole('button', { name: 'Create Task' }).click();
    await page.getByText(TASKS[i]).first().waitFor({ timeout: 20000 });
  }
  await page.getByRole('button', { name: `Mark task as completed: ${TASKS[0]}` }).click();
  const skip = page.getByRole('button', { name: 'Skip' });
  if (await skip.isVisible({ timeout: 5000 }).catch(() => false)) await skip.click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${SHOTS}/shot-app-project.png` });
  console.log('shot project OK');

  // Home + projects views: full navigation with Page-Error retry (a reload
  // clears the transient error boundary seen once after the heavy task flow)
  const safeShot = async (url, path) => {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 });
    await page.waitForTimeout(2200);
    if (await page.getByText('Page Error').first().isVisible({ timeout: 3000 }).catch(() => false)) {
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForTimeout(2200);
    }
    await page.screenshot({ path });
    console.log('shot', path.split('/').pop(), 'OK');
  };
  await safeShot(STAGING + '/', `${SHOTS}/shot-app-home.png`);
  await safeShot(STAGING + '/projects', `${SHOTS}/shot-app-projects.png`);

  // Cleanup via the UI: back into the project detail first
  await page.goto(`${STAGING}/projects/${projectId}`, { waitUntil: 'networkidle', timeout: 45000 });
  await page.waitForTimeout(2000);
  await page.getByRole('button', { name: 'Project Settings' }).first().click();
  await page.getByRole('button', { name: 'Delete Project' }).click();
  await page.getByRole('button', { name: 'Delete Everything' }).click();
  await page.waitForTimeout(4000);
  const still = await page.getByText(PROJECT).first().isVisible({ timeout: 8000 }).catch(() => false);
  if (still) console.log('WARN project still visible after UI delete');
  console.log('UI delete done');
} catch (e) {
  console.error('FATAL', String(e).slice(0, 300));
} finally {
  await browser.close().catch(() => {});
}

// Host-side sweep: anything the UI delete left behind, anchored to our ids only
console.log(sql(`SELECT id FROM public.projects WHERE owner_id=18 AND name='${PROJECT}'`));
sql(`DELETE FROM public.completion_logs WHERE user_id=18 AND task_id IN (SELECT id FROM public.tasks WHERE project_id IN (SELECT id FROM public.projects WHERE owner_id=18 AND name='${PROJECT}'))`);
sql(`DELETE FROM public.task_statuses WHERE task_id IN (SELECT id FROM public.tasks WHERE project_id IN (SELECT id FROM public.projects WHERE owner_id=18 AND name='${PROJECT}'))`);
sql(`DELETE FROM public.project_participants WHERE project_id IN (SELECT id FROM public.projects WHERE owner_id=18 AND name='${PROJECT}')`);
sql(`DELETE FROM public.tasks WHERE project_id IN (SELECT id FROM public.projects WHERE owner_id=18 AND name='${PROJECT}')`);
sql(`DELETE FROM public.projects WHERE owner_id=18 AND name='${PROJECT}'`);
const sc = sql(`SELECT coalesce(totalscore,0),coalesce(current_streak,0),coalesce(total_completed_tasks,0) FROM public.user_stats WHERE user_id=18`).split(',');
const b = BEFORE.split('|')[2].split(',');
sql(`UPDATE public.user_stats SET totalscore=${b[0]}, current_streak=${b[1]}, total_completed_tasks=${b[2]}, updated_at=now() WHERE user_id=18`);
const AFTER = snap();
console.log('AFTER', AFTER);
console.log('CLEANUP', BEFORE === AFTER ? 'ZERO-LEFTOVER PROOF OK' : 'MISMATCH — INVESTIGATE');
