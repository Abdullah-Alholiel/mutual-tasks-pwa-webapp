// r41 crash probe: sign in as qa-bot, create project + due-today task, go Home, capture console + error.
import { createRequire } from 'node:module';
const require = createRequire('/home/ubuntu/projects/mutual-tasks-pwa-webapp/scripts/acceptance/.pw/');
const { chromium } = require('playwright');
const { execSync } = await import('node:child_process');
const STAGING = 'https://staging.social-momentum-8zq.pages.dev';
const SHOTS = '/home/ubuntu/projects/mutual-tasks-pwa-webapp/kanban/RUNS/20261201T2231Z-run41-evidence';

const sql = (q) => execSync(`docker exec momentum-db psql -U supabase_admin -d postgres -t -A -c "${q}"`).toString().trim();
const snap = () => sql(`SELECT (SELECT count(*) FROM public.projects WHERE owner_id=18 AND name='Morning Routine')||'|'||(SELECT count(*) FROM public.tasks t JOIN public.projects p ON p.id=t.project_id WHERE p.owner_id=18 AND p.name='Morning Routine')`);
console.log('BEFORE', snap());

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const consoleMsgs = [];
page.on('console', (m) => { const t = m.text(); if (t.length > 3) consoleMsgs.push(`[${m.type()}] ${t.slice(0, 800)}`); });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 2000)));
try {
  await page.goto(STAGING + '/projects', { waitUntil: 'networkidle', timeout: 45000 });
  const TOKEN = process.env.QA_TOKEN;
  const USER = process.env.QA_USER_JSON;
  await page.evaluate(([t, u]) => {
    localStorage.setItem('momentum_session_token', t);
    localStorage.setItem('momentum_session_expiry', new Date(Date.now() + 864e5).toISOString());
    localStorage.setItem('momentum_user_cache', u);
  }, [TOKEN, USER]);
  await page.goto(STAGING + '/projects', { waitUntil: 'networkidle', timeout: 45000 });
  await page.getByText('My Projects').first().waitFor({ timeout: 30000 });
  await page.locator('button.gradient-primary:not([aria-haspopup="menu"])').first().click();
  await page.locator('#name').fill('Morning Routine');
  await page.getByRole('button', { name: /Create Public Project/ }).click();
  await page.waitForURL(/\/projects\/\d+/, { timeout: 25000 });
  const projectId = page.url().split('/').filter(Boolean).pop();
  console.log('PROJECT_ID', projectId);
  const addBtn = () => page.getByRole('button', { name: 'New', exact: true }).or(page.getByRole('button', { name: 'New Task' })).or(page.getByRole('button', { name: /Add Task/i })).first();
  for (const title of ['Drink a glass of water', '10-minute stretch', 'Plan the top 3 priorities']) {
    await addBtn().click();
    await page.locator('#title').fill(title);
    await page.getByRole('button', { name: 'Create Task' }).click();
    await page.waitForTimeout(1500);
  }
  console.log('tasks created, errs so far:', errs.length);
  await page.goto(STAGING + '/', { waitUntil: 'networkidle', timeout: 45000 });
  await page.waitForTimeout(5000);
  const hasErr = await page.getByText('Page Error').first().isVisible().catch(() => false);
  console.log('HOME_PAGE_ERROR:', hasErr);
  console.log('PAGEERRORS:', JSON.stringify(errs, null, 1).slice(0, 4000));
  console.log('CONSOLE (all, last 40):');
  for (const m of consoleMsgs.slice(-40)) console.log('  ' + m);
  await page.screenshot({ path: `${SHOTS}/r41b-home-crash.png` });
} catch (e) {
  console.error('FATAL', String(e).slice(0, 300));
  console.log('PAGEERRORS:', JSON.stringify(errs, null, 1).slice(0, 4000));
  console.log('CONSOLE (last 15):');
  for (const m of consoleMsgs.slice(-15)) console.log('  ' + m);
} finally {
  await browser.close().catch(() => {});
  sql(`DELETE FROM public.completion_logs WHERE user_id=18 AND task_id IN (SELECT id FROM public.tasks WHERE project_id IN (SELECT id FROM public.projects WHERE owner_id=18 AND name='Morning Routine'))`);
  sql(`DELETE FROM public.task_statuses WHERE task_id IN (SELECT id FROM public.tasks WHERE project_id IN (SELECT id FROM public.projects WHERE owner_id=18 AND name='Morning Routine'))`);
  sql(`DELETE FROM public.project_participants WHERE project_id IN (SELECT id FROM public.projects WHERE owner_id=18 AND name='Morning Routine')`);
  sql(`DELETE FROM public.tasks WHERE project_id IN (SELECT id FROM public.projects WHERE owner_id=18 AND name='Morning Routine')`);
  sql(`DELETE FROM public.projects WHERE owner_id=18 AND name='Morning Routine'`);
  console.log('AFTER', snap());
  console.log('CLEANUP', snap() === '0|0' ? 'ZERO-LEFTOVER PROOF OK' : 'MISMATCH');
}
