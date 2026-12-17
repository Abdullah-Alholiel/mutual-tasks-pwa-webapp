#!/usr/bin/env node
// Run-53 D-103/D-104 real-browser proof, phone-size, member side, on staging.
// pido (id 6) is a PLAIN MEMBER of production project 9 "Warm up routine".
// Proof: (1) member sees the New Task (+) button; (2) member opens the task
// form (write path reachable); (3) member's task cards expose NO edit/delete.
// Cleanup (host, after this): the member-created task is deleted host-side
// via psql; project 9 is REAL production data — created rows only.
import { chromium } from '/deps/node_modules/playwright/index.mjs';

const STAGING_URL = process.env.ACCEPTANCE_URL || 'https://staging.social-momentum-8zq.pages.dev';
const OUT = process.env.ACCEPTANCE_OUT || '/out/proof53.json';
const SHOTS = process.env.ACCEPTANCE_SHOTS || '/shots';
const MEMBER_TOKEN = process.env.MEMBER_TOKEN || '';
const MEMBER_USER = JSON.parse(process.env.MEMBER_USER_JSON || 'null');
if (!MEMBER_TOKEN || !MEMBER_USER) { console.error('FATAL: member creds missing'); process.exit(2); }

const steps = [];
const step = async (name, fn) => {
  const t0 = Date.now();
  try { await fn(); steps.push({ name, pass: true, ms: Date.now() - t0 }); console.log(`PASS ${name}`); }
  catch (e) { steps.push({ name, pass: false, ms: Date.now() - t0, error: String(e).slice(0, 300) }); console.log(`FAIL ${name}: ${String(e).slice(0, 300)}`); }
};

const browser = await chromium.launch();
const result = { phase: 'proof53', url: STAGING_URL, time: new Date().toISOString(), steps, taskTitle: 'QA53 member task' };
let created = false;
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, locale: 'en-US' });
  const page = await context.newPage();
  const shot = async (n) => { try { await page.screenshot({ path: `${SHOTS}/${n}.png` }); } catch {} };

  await step('member signed in and opens project 9', async () => {
    await page.goto(`${STAGING_URL}/`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.evaluate(() => navigator.serviceWorker.getRegistrations().then(rs => Promise.all(rs.map(r => r.unregister()))));
    await page.evaluate(([t, u]) => {
      localStorage.setItem('momentum_session_token', t);
      localStorage.setItem('momentum_session_expiry', new Date(Date.now() + 864e5).toISOString());
      localStorage.setItem('momentum_user_cache', JSON.stringify(u));
    }, [MEMBER_TOKEN, MEMBER_USER]);
    await page.goto(`${STAGING_URL}/projects/9`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(() => ((document.querySelector('#root')?.innerText) || '').includes('Warm up routine'), null, { timeout: 30000 });
    await shot('01-member-project');
  });

  await step('MEMBER sees the New Task button (ruling: members may add)', async () => {
    const btn = page.locator('button[title="New Task"]').first();
    await btn.waitFor({ timeout: 20000 });
    await shot('02-member-newtask-visible');
  });

  await step('MEMBER opens the task form (write path reachable)', async () => {
    await page.locator('button[title="New Task"]').first().click();
    await page.waitForTimeout(1500);
    const formInput = page.locator('input:visible').first();
    await formInput.waitFor({ timeout: 15000 });
    await shot('03-member-task-form');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(600);
  });

  await step('MEMBER creates a task (write allowed)', async () => {
    await page.locator('button[title="New Task"]').first().click();
    await page.waitForTimeout(1500);
    const title = page.locator('input:visible').first();
    await title.fill('QA53 member task');
    await shot('04-member-task-filled');
    await page.getByRole('button', { name: /create task|add task/i }).first().click();
    await page.getByText('QA53 member task').first().waitFor({ timeout: 25000 });
    created = true;
    await shot('05-member-task-created');
  });

  await step('MEMBER has NO edit/delete on task cards (ruling: never change/delete)', async () => {
    await page.getByText('QA53 member task').first().click();
    await page.waitForTimeout(1500);
    const editCount = await page.getByRole('button', { name: /edit/i }).count();
    const delCount = await page.getByRole('button', { name: /delete/i }).count();
    await shot('06-member-task-detail-no-edit');
    if (editCount > 0 || delCount > 0) {
      throw new Error(`member sees modify controls: edit=${editCount} delete=${delCount}`);
    }
  });

  result.ok = steps.every(s => s.pass);
  result.created = created;
} finally {
  await browser.close();
}
import { writeFileSync } from 'node:fs';
writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(`FINAL: ${result.ok ? 'OK' : 'FAILED'}`);
process.exit(result.ok ? 0 : 1);
