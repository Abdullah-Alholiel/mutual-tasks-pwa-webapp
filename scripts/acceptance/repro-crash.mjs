// run42 D-097 browser proof (mobile, deterministic): qa-bot signs in on
// DEPLOYED staging, creates a project on /projects, opens it, adds a task
// with the default due date (Today 11:59 PM = the D-095 trigger), lets the
// tasks INSERT realtime event land, then navigates Home and Projects.
// NO Page Error allowed anywhere; screenshots archived as evidence.
import { chromium } from '/deps/node_modules/playwright/index.mjs';

const BASE = process.env.REPRO_URL || 'https://staging.social-momentum-8zq.pages.dev';
const QA_TOKEN = process.env.QA_TOKEN || '';
const QA_USER = JSON.parse(process.env.QA_USER_JSON || 'null');
if (!QA_TOKEN || !QA_USER) { console.error('FATAL: no QA env'); process.exit(2); }

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on('pageerror', (e) => errors.push('[pageerror] ' + String(e).slice(0, 1000)));
page.on('console', (m) => { if (m.type() === 'error') errors.push('[console.error] ' + m.text().slice(0, 600)); });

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

  // 1. Projects page -> New Project button (mobile floating action, proven by
  //    run-41 probe4: button.gradient-primary without aria-haspopup)
  await page.goto(BASE + '/projects', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.getByText('My Projects').first().waitFor({ timeout: 30000 });
  await page.locator('button.gradient-primary:not([aria-haspopup="menu"])').first().click();
  await page.locator('#name').fill('R42 Proof');
  await page.getByRole('button', { name: /Create Public Project/ }).click();
  await page.waitForURL(/\/projects\/\d+/, { timeout: 25000 });
  console.log('PROJECT created + opened');

  // 2. Add a task with the DEFAULT due date (today 23:59 — the D-095 trigger).
  const addBtn = () => page.getByRole('button', { name: 'New', exact: true })
    .or(page.getByRole('button', { name: 'New Task' }))
    .or(page.getByRole('button', { name: /Add Task/i })).first();
  await addBtn().click();
  await page.locator('#title').fill('R42 due-today proof task');
  await page.screenshot({ path: '/shots/proof-1-modal.png' });
  await page.getByRole('button', { name: 'Create Task' }).click();
  await page.getByText('R42 due-today proof task').first().waitFor({ timeout: 20000 });
  console.log('TASK created (due today default)');
  await page.waitForTimeout(4000); // realtime INSERT lands in caches

  // 3. The crash legs: Home and Projects after the poisoned-cache window.
  errors.length = 0; // only errors from HERE on count
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(6000);
  const homeErr = await page.getByText('Page Error').first().isVisible().catch(() => false);
  console.log('HOME_PAGE_ERROR:', homeErr);
  await page.screenshot({ path: '/shots/proof-2-home.png' });

  await page.goto(BASE + '/projects', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(6000);
  const projErr = await page.getByText('Page Error').first().isVisible().catch(() => false);
  console.log('PROJECTS_PAGE_ERROR:', projErr);
  await page.screenshot({ path: '/shots/proof-3-projects.png' });

  if (homeErr || projErr) {
    // capture the real error text via the D-097 debug affordance
    await page.goto(BASE + '/?debug-error=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(4000);
    const detail = await page.getByTestId('page-error-detail').textContent().catch(() => '(none)');
    console.log('DEBUG_DETAIL:', String(detail).slice(0, 800));
  }
  console.log('CAPTURED ' + errors.length + ' console/page errors (post-realtime):');
  for (const e of errors.slice(0, 8)) console.log(e);
  const pass = !homeErr && !projErr;
  console.log('R42_PROOF: ' + (pass ? 'PASS' : 'FAIL'));
  process.exit(pass ? 0 : 1);
} catch (e) {
  console.log('FATAL ' + String(e).slice(0, 400));
  for (const e2 of errors.slice(0, 8)) console.log(e2);
  await page.screenshot({ path: '/shots/proof-fatal.png' }).catch(() => {});
  process.exit(2);
} finally {
  await browser.close().catch(() => {});
}
