// Read window.__r41 errors injected by an init script on the crashed Home page.
import { createRequire } from 'node:module';
const require = createRequire('/home/ubuntu/projects/mutual-tasks-pwa-webapp/scripts/acceptance/.pw/');
const { chromium } = require('playwright');
const { execSync } = await import('node:child_process');
const STAGING = 'https://staging.social-momentum-8zq.pages.dev';
const sql = (q) => execSync(`docker exec momentum-db psql -U supabase_admin -d postgres -t -A -c "${q}"`).toString().trim();

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.addInitScript(() => {
  window.__r41 = { errors: [], console: [] };
  const push = (t) => { try { window.__r41.errors.push(String(t).slice(0, 3000)); } catch {} };
  window.addEventListener('error', (e) => push('ERROR ' + e.message + ' @ ' + e.filename + ':' + e.lineno + ':' + e.colno + ' | stack: ' + (e.error && e.error.stack ? e.error.stack.slice(0, 2500) : 'none')));
  window.addEventListener('unhandledrejection', (e) => push('REJECTION ' + String(e.reason && (e.reason.stack || e.reason.message || e.reason)).slice(0, 3000)));
  const orig = console.error;
  console.error = (...a) => { try { window.__r41.console.push(a.map(x => String(x && (x.stack || x.message || x))).join(' | ').slice(0, 3000)); } catch {} orig.apply(console, a); };
});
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
  console.log('tasks created');
  await page.goto(STAGING + '/', { waitUntil: 'networkidle', timeout: 45000 });
  await page.waitForTimeout(5000);
  const hasErr = await page.getByText('Page Error').first().isVisible().catch(() => false);
  const captured = await page.evaluate(() => window.__r41);
  console.log('HOME_PAGE_ERROR:', hasErr);
  console.log('CAPTURED errors:', JSON.stringify(captured.errors, null, 1).slice(0, 6000));
  console.log('CAPTURED console.error:', JSON.stringify(captured.console.slice(0, 10), null, 1).slice(0, 6000));
} catch (e) {
  console.error('FATAL', String(e).slice(0, 300));
  const captured = await page.evaluate(() => window.__r41).catch(() => null);
  if (captured) {
    console.log('CAPTURED errors:', JSON.stringify(captured.errors, null, 1).slice(0, 6000));
    console.log('CAPTURED console.error:', JSON.stringify(captured.console.slice(0, 10), null, 1).slice(0, 6000));
  }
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
function snap() { return sql(`SELECT (SELECT count(*) FROM public.projects WHERE owner_id=18 AND name='Morning Routine')||'|'||(SELECT count(*) FROM public.tasks t JOIN public.projects p ON p.id=t.project_id WHERE p.owner_id=18 AND p.name='Morning Routine')`); }
