// CDP-level console capture for the Home crash — bypasses JS hooking entirely.
import { createRequire } from 'node:module';
const require = createRequire('/home/ubuntu/projects/mutual-tasks-pwa-webapp/scripts/acceptance/.pw/');
const { chromium } = require('playwright');
const { execSync } = await import('node:child_process');
const STAGING = 'https://staging.social-momentum-8zq.pages.dev';
const sql = (q) => execSync(`docker exec momentum-db psql -U supabase_admin -d postgres -t -A -c "${q}"`).toString().trim();
const snap = () => sql(`SELECT (SELECT count(*) FROM public.projects WHERE owner_id=18 AND name='Morning Routine')||'|'||(SELECT count(*) FROM public.tasks t JOIN public.projects p ON p.id=t.project_id WHERE p.owner_id=18 AND p.name='Morning Routine')`);
console.log('BEFORE', snap());

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
const logs = [];
cdp.on('Runtime.consoleAPICalled', (e) => {
  const txt = (e.args || []).map(a => a.value !== undefined ? String(a.value) : (a.description || a.type)).join(' ');
  logs.push(`[console.${e.type}] ${txt.slice(0, 2000)}`);
});
cdp.on('Runtime.exceptionThrown', (e) => {
  const d = e.exceptionDetails;
  logs.push(`[EXCEPTION] ${d.text} ${d.exception && d.exception.description ? d.exception.description.slice(0, 2500) : ''} @ ${d.url || ''}:${d.lineNumber}:${d.columnNumber}`);
});
try {
  await page.goto(STAGING + '/projects', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.evaluate(([t, u]) => {
    localStorage.setItem('momentum_session_token', t);
    localStorage.setItem('momentum_session_expiry', new Date(Date.now() + 864e5).toISOString());
    localStorage.setItem('momentum_user_cache', u);
  }, [process.env.QA_TOKEN, process.env.QA_USER_JSON]);
  await page.goto(STAGING + '/projects', { waitUntil: 'domcontentloaded', timeout: 45000 });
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
  logs.length = 0; // clear pre-crash noise
  console.log('tasks created — navigating Home, capturing CDP console');
  await page.goto(STAGING + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(6000);
  const hasErr = await page.getByText('Page Error').first().isVisible().catch(() => false);
  console.log('HOME_PAGE_ERROR:', hasErr);
  console.log('=== CDP CAPTURE (' + logs.length + ' entries) ===');
  for (const l of logs) console.log(l.slice(0, 2200));
} catch (e) {
  console.error('FATAL', String(e).slice(0, 300));
  console.log('=== CDP CAPTURE (' + logs.length + ' entries) ===');
  for (const l of logs.slice(-25)) console.log(l.slice(0, 2200));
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
