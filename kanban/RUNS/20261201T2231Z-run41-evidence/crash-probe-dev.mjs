// Dev-mode crash repro: same flow against a LOCAL vite dev server (React dev build
// logs the full error + component stack to console).
import { createRequire } from 'node:module';
const require = createRequire('/home/ubuntu/projects/mutual-tasks-pwa-webapp/scripts/acceptance/.pw/');
const { chromium } = require('playwright');
const { execSync } = await import('node:child_process');
const LOCAL = process.env.LOCAL_URL || 'http://localhost:5199';
const sql = (q) => execSync(`docker exec momentum-db psql -U supabase_admin -d postgres -t -A -c "${q}"`).toString().trim();
const snap = () => sql(`SELECT (SELECT count(*) FROM public.projects WHERE owner_id=18 AND name='Morning Routine')||'|'||(SELECT count(*) FROM public.tasks t JOIN public.projects p ON p.id=t.project_id WHERE p.owner_id=18 AND p.name='Morning Routine')`);
console.log('BEFORE', snap());

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const consoleMsgs = [];
page.on('console', (m) => consoleMsgs.push(`[${m.type()}] ${m.text().slice(0, 2500)}`));
page.on('pageerror', (e) => consoleMsgs.push(`[pageerror] ${String(e).slice(0, 3000)}`));
try {
  await page.goto(LOCAL + '/projects', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.evaluate(([t, u]) => {
    localStorage.setItem('momentum_session_token', t);
    localStorage.setItem('momentum_session_expiry', new Date(Date.now() + 864e5).toISOString());
    localStorage.setItem('momentum_user_cache', u);
  }, [process.env.QA_TOKEN, process.env.QA_USER_JSON]);
  await page.goto(LOCAL + '/projects', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.getByText('My Projects').first().waitFor({ timeout: 40000 });
  await page.locator('button.gradient-primary:not([aria-haspopup="menu"])').first().click();
  await page.locator('#name').fill('Morning Routine');
  await page.getByRole('button', { name: /Create Public Project/ }).click();
  await page.waitForURL(/\/projects\/\d+/, { timeout: 25000 });
  const addBtn = () => page.getByRole('button', { name: 'New', exact: true }).or(page.getByRole('button', { name: 'New Task' })).or(page.getByRole('button', { name: /Add Task/i })).first();
  for (const title of ['Drink a glass of water', '10-minute stretch']) {
    await addBtn().click();
    await page.locator('#title').fill(title);
    await page.getByRole('button', { name: 'Create Task' }).click();
    await page.waitForTimeout(1800);
  }
  console.log('tasks created');
  await page.goto(LOCAL + '/', { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(5000);
  const hasErr = await page.getByText('Page Error').first().isVisible().catch(() => false);
  console.log('HOME_PAGE_ERROR(local-dev):', hasErr);
  // Print every console message mentioning an error/stack
  const interesting = consoleMsgs.filter(m =>
    m.includes('Error') || m.includes('error') || m.includes('warn') || m.includes('stack') ||
    m.includes('Minified') || m.includes('component')
  );
  console.log('=== INTERESTING CONSOLE (last 25) ===');
  for (const m of interesting.slice(-25)) console.log(m.slice(0, 2200));
  await page.screenshot({ path: '/tmp/r41-local-dev.png' });
} catch (e) {
  console.error('FATAL', String(e).slice(0, 300));
  console.log('=== LAST 25 CONSOLE ===');
  for (const m of consoleMsgs.slice(-25)) console.log(m.slice(0, 2200));
} finally {
  await browser.close().catch(() => {});
  sql(`DELETE FROM public.completion_logs WHERE user_id=18 AND task_id IN (SELECT id FROM public.tasks WHERE project_id IN (SELECT id FROM public.projects WHERE owner_id=18 AND name='Morning Routine'))`);
  sql(`DELETE FROM public.task_statuses WHERE task_id IN (SELECT id FROM public.tasks WHERE project_id IN (SELECT id FROM public.projects WHERE owner_id=18 AND name='Morning Routine'))`);
  sql(`DELETE FROM public.project_participants WHERE project_id IN (SELECT id FROM public.projects WHERE owner_id=18 AND name='Morning Routine')`);
  sql(`DELETE FROM public.tasks WHERE project_id IN (SELECT id FROM public.projects WHERE owner_id=18 AND name='Morning Routine')`);
  sql(`DELETE FROM public.projects WHERE owner_id=18 AND name='Morning Routine'`);
  const after = snap();
  console.log('AFTER', after, after === '0|0' ? 'CLEANUP-OK' : 'CLEANUP-MISMATCH');
}
