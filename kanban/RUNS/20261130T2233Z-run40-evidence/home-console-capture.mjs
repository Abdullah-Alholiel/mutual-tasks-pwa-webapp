// Capture CONSOLE errors on the crashing home (React boundary logs there).
import { createRequire } from 'node:module';
const require = createRequire('/home/ubuntu/projects/mutual-tasks-pwa-webapp/scripts/acceptance/.pw/');
const { chromium } = require('playwright');
const { execSync } = await import('node:child_process');
const sql = (q) => execSync(`docker exec momentum-db psql -U supabase_admin -d postgres -t -A -c "${q}"`).toString().trim();
const STAGING = 'https://staging.social-momentum-8zq.pages.dev';
const SHOTS = process.env.SHOTS;
const snap = () => sql(`SELECT (SELECT count(*) FROM public.projects WHERE owner_id=18 AND name='Morning Routine')||'|'||(SELECT count(*) FROM public.tasks t JOIN public.projects p ON p.id=t.project_id WHERE p.owner_id=18 AND p.name='Morning Routine')`);
console.log('BEFORE', snap());
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const msgs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') msgs.push(`[${m.type()}] ${m.text().slice(0, 400)}`); });
page.on('pageerror', (e) => msgs.push(`[pageerror] ${String(e).slice(0, 400)}`));
try {
  await page.goto(STAGING + '/projects', { waitUntil: 'networkidle', timeout: 45000 });
  await page.evaluate(([t, u]) => {
    localStorage.setItem('momentum_session_token', t);
    localStorage.setItem('momentum_session_expiry', new Date(Date.now() + 864e5).toISOString());
    localStorage.setItem('momentum_user_cache', u);
  }, [process.env.QA_TOKEN, process.env.QA_USER_JSON]);
  await page.goto(STAGING + '/projects', { waitUntil: 'networkidle', timeout: 45000 });
  await page.getByText('My Projects').first().waitFor({ timeout: 30000 });
  await page.locator('button.gradient-primary:not([aria-haspopup="menu"])').first().click();
  await page.locator('#name').fill('Morning Routine');
  await page.getByRole('button', { name: /Create Public Project/ }).click();
  await page.waitForURL(/\/projects\/\d+/, { timeout: 25000 });
  const addBtn = () => page.getByRole('button', { name: 'New', exact: true }).or(page.getByRole('button', { name: 'New Task' })).or(page.getByRole('button', { name: /Add Task/i })).first();
  for (const title of ['Drink a glass of water', '10-minute stretch']) {
    await addBtn().click();
    await page.locator('#title').fill(title);
    await page.getByRole('button', { name: 'Create Task' }).click();
    await page.waitForTimeout(1500);
  }
  await page.goto(STAGING + '/', { waitUntil: 'networkidle', timeout: 45000 });
  await page.waitForTimeout(4000);
  console.log('HOME_PAGE_ERROR:', await page.getByText('Page Error').first().isVisible().catch(() => false));
  console.log('CONSOLE (last 12):');
  console.log(msgs.slice(-12).join('\n').slice(0, 3500));
} catch (e) {
  console.error('FATAL', String(e).slice(0, 200));
  console.log(msgs.slice(-8).join('\n').slice(0, 2500));
} finally {
  await browser.close().catch(() => {});
}
sql(`DELETE FROM public.completion_logs WHERE user_id=18 AND task_id IN (SELECT id FROM public.tasks WHERE project_id IN (SELECT id FROM public.projects WHERE owner_id=18 AND name='Morning Routine'))`);
sql(`DELETE FROM public.task_statuses WHERE task_id IN (SELECT id FROM public.tasks WHERE project_id IN (SELECT id FROM public.projects WHERE owner_id=18 AND name='Morning Routine'))`);
sql(`DELETE FROM public.project_participants WHERE project_id IN (SELECT id FROM public.projects WHERE owner_id=18 AND name='Morning Routine')`);
sql(`DELETE FROM public.tasks WHERE project_id IN (SELECT id FROM public.projects WHERE owner_id=18 AND name='Morning Routine')`);
sql(`DELETE FROM public.projects WHERE owner_id=18 AND name='Morning Routine'`);
console.log('AFTER', snap(), snap() === '0|0' ? 'CLEANUP OK' : 'MISMATCH');
