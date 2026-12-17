// r41: window.onerror probe — capture the error inside the page itself via an early
// inline script injected through addInitScript BEFORE any app code, storing to
// sessionStorage so it survives the error boundary render, then read it out.
import { createRequire } from 'node:module';
const require = createRequire('/home/ubuntu/projects/mutual-tasks-pwa-webapp/scripts/acceptance/.pw/');
const { chromium } = require('playwright');
const { execSync } = await import('node:child_process');
const STAGING = 'https://staging.social-momentum-8zq.pages.dev';
const sql = (q) => execSync(`docker exec momentum-db psql -U supabase_admin -d postgres -t -A -c "${q}"`).toString().trim();
const snap = () => sql(`SELECT (SELECT count(*) FROM public.projects WHERE owner_id=18 AND name='Morning Routine')||'|'||(SELECT count(*) FROM public.tasks t JOIN public.projects p ON p.id=t.project_id WHERE p.owner_id=18 AND p.name='Morning Routine')`);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.addInitScript(() => {
  // Must survive error boundary: write to sessionStorage on EVERY error path.
  const store = (tag, txt) => {
    try {
      const key = 'r41_errors';
      const prev = JSON.parse(sessionStorage.getItem(key) || '[]');
      prev.push(`[${tag}] ${String(txt).slice(0, 2500)}`);
      sessionStorage.setItem(key, JSON.stringify(prev.slice(-30)));
    } catch {}
  };
  window.addEventListener('error', (e) => store('win-error', e.message + ' @ ' + e.filename + ':' + e.lineno + ':' + e.colno + ' stack=' + (e.error && e.error.stack ? e.error.stack.slice(0, 2000) : 'none')));
  window.addEventListener('unhandledrejection', (e) => store('rejection', String(e.reason && (e.reason.stack || e.reason.message || e.reason)).slice(0, 2500)));
  const orig = console.error;
  console.error = (...a) => { store('console.error', a.map(x => { try { return x && x.stack ? x.stack : (typeof x === 'object' ? JSON.stringify(x) : String(x)); } catch { return String(x); } }).join(' || ')); orig.apply(console, a); };
  const origWarn = console.warn;
  console.warn = (...a) => { store('console.warn', a.map(x => { try { return typeof x === 'object' ? JSON.stringify(x) : String(x); } catch { return String(x); } }).join(' || ')); origWarn.apply(console, a); };
});
try {
  await page.goto(STAGING + '/projects', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.evaluate(([t, u]) => {
    sessionStorage.clear();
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
  await page.evaluate(() => sessionStorage.removeItem('r41_errors'));
  console.log('tasks created — sessionStorage cleared, navigating Home');
  await page.goto(STAGING + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(6000);
  const hasErr = await page.getByText('Page Error').first().isVisible().catch(() => false);
  console.log('HOME_PAGE_ERROR:', hasErr);
  const captured = await page.evaluate(() => JSON.parse(sessionStorage.getItem('r41_errors') || '[]'));
  console.log('CAPTURED (' + captured.length + '):');
  for (const c of captured) console.log(c.slice(0, 2500));
} catch (e) {
  console.error('FATAL', String(e).slice(0, 300));
  const captured = await page.evaluate(() => JSON.parse(sessionStorage.getItem('r41_errors') || '[]')).catch(() => []);
  for (const c of captured) console.log(c.slice(0, 2500));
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
