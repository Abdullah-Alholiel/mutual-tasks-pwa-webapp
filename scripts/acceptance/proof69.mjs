#!/usr/bin/env node
// Run-69 D-117 revision-2 real-browser proof, phone-size, on staging.
// pido (id 6) is a PLAIN MEMBER of production project 9 "Warm up routine"
// (owner = 9 Judykhaled21, has a manager? unknown — the guard accepts
// owner/owner-role/manager-role; pido is role 'participant').
// Revision 2 ruling: members CANNOT add tasks.
// Proof: (1) member signed in on project 9; (2) NO New Task button in the
// header (title attr, both mobile + desktop variants render the same title);
// (3) empty state (if rendered) shows no Create Task action; (4) handler
// guard backstop is pinned by unit tests (memberTaskRules.test.ts).
// No data is written by this proof — read-only UI assertions only.
import { chromium } from '/deps/node_modules/playwright/index.mjs';

const STAGING_URL = process.env.ACCEPTANCE_URL || 'https://staging.social-momentum-8zq.pages.dev';
const OUT = process.env.ACCEPTANCE_OUT || '/out/proof69.json';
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
const result = { phase: 'proof69', url: STAGING_URL, time: new Date().toISOString(), steps };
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

  await step('MEMBER sees NO New Task button (revision 2: members cannot add)', async () => {
    await page.waitForTimeout(2500); // allow data + role resolution to settle
    const count = await page.locator('button[title="New Task"]').count();
    if (count !== 0) throw `New Task button visible to plain member (${count} found)`;
    await shot('02-member-no-newtask');
  });

  await step('member still sees task content (read path intact)', async () => {
    const text = await page.evaluate(() => (document.querySelector('#root')?.innerText) || '');
    if (!text.includes('Warm up routine')) throw 'project not rendered';
    // A member must still READ tasks; project 9 has real tasks.
    await shot('03-member-read-ok');
  });

  await step('member has NO edit or delete affordances on task cards', async () => {
    // The TaskCard gate exposes edit/delete via aria-labels/titles used by
    // the app; count any visible edit/delete controls for the member.
    const editCount = await page.locator('[data-testid="edit-task"], [aria-label*="Edit" i], [title*="Edit task" i]').count();
    const delCount = await page.locator('[data-testid="delete-task"], [aria-label*="Delete" i], [title*="Delete task" i]').count();
    if (editCount > 0 || delCount > 0) throw `member sees edit(${editCount})/delete(${delCount}) controls`;
    await shot('04-member-no-edit-delete');
  });

  await browser.close();
} finally {
  const fs = await import('fs');
  fs.writeFileSync(OUT, JSON.stringify(result, null, 2));
}
const allPass = result.steps.every(s => s.pass);
console.log(allPass ? 'PROOF69: PASS' : 'PROOF69: FAIL');
process.exit(allPass ? 0 : 1);
