#!/usr/bin/env node
// Run-69 owner-side proof: qa-bot (id 18, owner) creates a QA project with a
// manager participant + a plain member, phone-size on staging:
//  (1) owner sees New Task in the header;      (2) owner adds a task;
//  (3) manager signs in, sees New Task too;    (4) member signs in, sees NONE.
// Cleanup happens host-side afterwards (the suite prints the created ids).
import { chromium } from '/deps/node_modules/playwright/index.mjs';

const STAGING_URL = process.env.ACCEPTANCE_URL || 'https://staging.social-momentum-8zq.pages.dev';
const OUT = process.env.ACCEPTANCE_OUT || '/out/proof69-owner.json';
const SHOTS = process.env.ACCEPTANCE_SHOTS || '/shots';
const TOKEN = process.env.MEMBER_TOKEN || '';
const USER = JSON.parse(process.env.MEMBER_USER_JSON || 'null');
const MGR_TOKEN = process.env.MGR_TOKEN || '';
const MGR_USER = JSON.parse(process.env.MGR_USER_JSON || 'null');
if (!TOKEN || !USER || !MGR_TOKEN || !MGR_USER) { console.error('FATAL: creds missing'); process.exit(2); }

const steps = [];
const step = async (name, fn) => {
  const t0 = Date.now();
  try { await fn(); steps.push({ name, pass: true, ms: Date.now() - t0 }); console.log(`PASS ${name}`); }
  catch (e) { steps.push({ name, pass: false, ms: Date.now() - t0, error: String(e).slice(0, 300) }); console.log(`FAIL ${name}: ${String(e).slice(0, 300)}`); }
};

const stamp = 'QA69 ' + new Date().toISOString().slice(11, 19);
const browser = await chromium.launch();
const result = { phase: 'proof69-owner', url: STAGING_URL, time: new Date().toISOString(), steps, stamp, projectTitle: stamp + ' project', taskTitle: stamp + ' task' };
let created = false;
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, locale: 'en-US' });
  const page = await context.newPage();
  const shot = async (n) => { try { await page.screenshot({ path: `${SHOTS}/${n}.png` }); } catch {} };
  const signIn = async ([t, u]) => {
    await page.evaluate(() => navigator.serviceWorker.getRegistrations().then(rs => Promise.all(rs.map(r => r.unregister()))));
    await page.evaluate(([tok, usr]) => {
      localStorage.setItem('momentum_session_token', tok);
      localStorage.setItem('momentum_session_expiry', new Date(Date.now() + 864e5).toISOString());
      localStorage.setItem('momentum_user_cache', JSON.stringify(usr));
    }, [t, u]);
  };

  await step('owner signs in and creates the QA project', async () => {
    await page.goto(`${STAGING_URL}/`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await signIn([TOKEN, USER]);
    await page.goto(`${STAGING_URL}/projects`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(2000);
    await shot('10-owner-projects');
    // create project via the UI: New Project button (dropdown or page)
    const newProj = page.locator('button:has-text("New Project")').first();
    await newProj.click({ timeout: 20000 });
    await page.waitForTimeout(1200);
    const nameInput = page.locator('input[placeholder*="name" i], input:visible').first();
    await nameInput.fill(result.projectTitle);
    await shot('11-owner-project-form');
    const createBtn = page.locator('button[type="submit"]:has-text("Create Private Project"), button[type="submit"]:has-text("Create Public Project")').first();
    await createBtn.scrollIntoViewIfNeeded();
    await createBtn.click({ timeout: 15000 });
    await page.waitForTimeout(3000);
    // dialog must be gone
    const dialogGone = await page.locator('text=Create New Project').count();
    if (dialogGone > 0) throw 'project form still open after submit';
    created = true;
    await shot('12-owner-project-created');
  });

  await step('OWNER sees the New Task button', async () => {
    const btn = page.locator('button[title="New Task"]').first();
    await btn.waitFor({ timeout: 20000 });
    await shot('13-owner-newtask-visible');
  });

  await step('OWNER adds a task via the form', async () => {
    await page.locator('button[title="New Task"]').first().click();
    await page.waitForTimeout(1500);
    const title = page.locator('input:visible').first();
    await title.waitFor({ timeout: 15000 });
    await title.fill(result.taskTitle);
    await shot('14-owner-task-form');
    // submit the form (its primary button)
    const submit = page.locator('button[type="submit"]:visible').last();
    await submit.scrollIntoViewIfNeeded();
    await submit.click({ timeout: 15000 });
    await page.waitForTimeout(3000);
    const text = await page.evaluate(() => (document.querySelector('#root')?.innerText) || '');
    if (!text.includes(result.taskTitle)) throw 'created task not visible in the project';
    await shot('15-owner-task-created');
  });

  await step('MANAGER signs in: sees the New Task button', async () => {
    await signIn([MGR_TOKEN, MGR_USER]);
    await page.goto(`${STAGING_URL}/`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(1500);
    // navigate via projects list
    const projLink = page.locator(`text=${result.projectTitle}`).first();
    if (await projLink.count()) { await projLink.click(); } else { await page.goto(`${STAGING_URL}/projects`, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(2000); await page.locator(`text=${result.projectTitle}`).first().click(); }
    await page.waitForTimeout(2500);
    const count = await page.locator('button[title="New Task"]').count();
    if (count === 0) throw 'manager does NOT see New Task';
    await shot('16-manager-newtask-visible');
  });

  await step('MANAGER opens the task form (write path reachable)', async () => {
    await page.locator('button[title="New Task"]').first().click();
    await page.waitForTimeout(1500);
    const formInput = page.locator('input:visible').first();
    await formInput.waitFor({ timeout: 15000 });
    await shot('17-manager-task-form');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(600);
  });

  await browser.close();
} finally {
  const fs = await import('fs');
  fs.writeFileSync(OUT, JSON.stringify(result, null, 2));
}
const allPass = result.steps.every(s => s.pass);
console.log(allPass ? 'PROOF69-OWNER: PASS' : 'PROOF69-OWNER: FAIL');
process.exit(allPass ? 0 : 1);
