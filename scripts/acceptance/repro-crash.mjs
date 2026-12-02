// run42 D-097 repro: signed-in qa-bot creates a due-today task, realtime INSERT
// fires, then navigate Home + Projects and check for the Page Error boundary.
// Runs INSIDE the playwright docker container against the host dev server.
import { chromium } from '/deps/node_modules/playwright/index.mjs';

const BASE = process.env.REPRO_URL || 'http://127.0.0.1:8931';
const QA_TOKEN = process.env.QA_TOKEN || '';
const QA_USER = JSON.parse(process.env.QA_USER_JSON || 'null');
if (!QA_TOKEN || !QA_USER) { console.error('FATAL: no QA env'); process.exit(2); }

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on('pageerror', (e) => errors.push('[pageerror] ' + String(e).slice(0, 800)));
page.on('console', (m) => { if (m.type() === 'error') errors.push('[console.error] ' + m.text().slice(0, 800)); });

try {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.evaluate(() => navigator.serviceWorker?.getRegistrations?.().then(rs => rs.map(r => r.unregister())));
  await page.evaluate(([t, u]) => {
    localStorage.setItem('momentum_session_token', t);
    localStorage.setItem('momentum_session_expiry', new Date(Date.now() + 864e5).toISOString());
    localStorage.setItem('momentum_user_cache', JSON.stringify(u));
  }, [QA_TOKEN, QA_USER]);
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.getByText('qa-bot').first().waitFor({ timeout: 30000 });
  console.log('SIGNED-IN ok');

  // Create a project (menu: New → New Project)
  await page.getByRole('button', { name: 'New', exact: true }).first().click();
  await page.getByRole('menuitem', { name: 'New Project' }).click();
  await page.locator('#name').fill('R42 Crash Repro');
  await page.getByRole('button', { name: /Create (Public|Private) Project/ }).click();
  await page.getByText('R42 Crash Repro').first().waitFor({ timeout: 20000 });
  console.log('PROJECT created');
  await page.waitForTimeout(2500); // let the realtime INSERT event land

  // Open it, add a task with the DEFAULT due date (= today, per Index createTask default)
  await page.getByText('R42 Crash Repro').first().click();
  await page.waitForURL(/project/, { timeout: 20000 });
  await page.getByRole('button', { name: 'New', exact: true })
    .or(page.getByRole('button', { name: 'New Task' }))
    .or(page.getByRole('button', { name: /Add Task/i })).first().click();
  await page.locator('#title').fill('Due today repro task');
  await page.getByRole('button', { name: 'Create Task' }).click();
  await page.getByText('Due today repro task').first().waitFor({ timeout: 20000 });
  console.log('TASK created (due today by default)');
  await page.waitForTimeout(3000); // realtime INSERT lands in every cached array

  errors.length = 0; // only errors from HERE on matter (post-realtime navigation)
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(6000);
  const homeErr = await page.getByText('Page Error').first().isVisible().catch(() => false);
  console.log('HOME_PAGE_ERROR:', homeErr);
  await page.screenshot({ path: '/shots/repro-home.png' });

  await page.goto(BASE + '/projects', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(6000);
  const projErr = await page.getByText('Page Error').first().isVisible().catch(() => false);
  console.log('PROJECTS_PAGE_ERROR:', projErr);
  await page.screenshot({ path: '/shots/repro-projects.png' });

  console.log('CAPTURED ' + errors.length + ' errors:');
  for (const e of errors.slice(0, 10)) console.log(e);
} catch (e) {
  console.log('FATAL ' + String(e).slice(0, 400));
  for (const e2 of errors.slice(0, 10)) console.log(e2);
  await page.screenshot({ path: '/shots/repro-fatal.png' }).catch(() => {});
} finally {
  await browser.close().catch(() => {});
}
