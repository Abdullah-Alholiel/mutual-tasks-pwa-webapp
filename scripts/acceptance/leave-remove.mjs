#!/usr/bin/env node
// ============================================================================
// D-147 (run 89) — leave-project / remove-member acceptance on STAGING
// ============================================================================
// The brief (life-os/dispatch/momentum-leave-project-broken-brief.md): "Add
// leave + remove-member to scripts/acceptance." The core acceptance suite
// (acceptance.mjs) runs the owner core loop; leave/remove need a SECOND
// member, so this companion drives a two-account flow (selectors verified
// live on the 2ac214c staging deploy, run 89 debug sessions):
//
//   1. qa-bot creates a PUBLIC project via UI (Home → New → New Project,
//      Public selected).
//   2. The throwaway member (separate browser CONTEXT — session tokens are
//      per-context localStorage) joins via /projects → "Public Projects" TAB
//      → card "Join Project" button (direct navigation, no dialog).
//   3. The member LEAVES: project page → "Project Settings" → "Leave
//      Project" (danger zone) → confirmation dialog's "Leave Project" →
//      navigates back to /projects. THE D-147 PATH (was the silent 400).
//   4. The member rejoins; the OWNER removes them: "View Members" → kebab
//      → "Remove from team" → "Remove Member" → "Member removed." toast +
//      the member gone from the dialog. THE D-147 PATH 2.
//   5. Cleanup: owner deletes the project via Project Settings → Delete
//      Project → Delete Everything; the runner proves zero leftover rows.
//
// Same browser contract as acceptance.mjs: inputs are env (QA_TOKEN,
// QA_TOKEN2, QA_USER_JSON, QA_USER2_JSON, ACCEPTANCE_URL, ENGINE,
// ACCEPTANCE_OUT, ACCEPTANCE_SHOTS); exits 0 iff every step passed; the
// process has NO database access by design.
//
// Red-proof: against the pre-#90 bundle step 3 fails (the leave PATCH
// answers 400 → "Couldn't leave the project" toast, member row stays) and
// step 4 fails (same class on remove-member).
// ============================================================================

import { chromium, webkit } from '/deps/node_modules/playwright/index.mjs';

const ENGINE = process.env.ACCEPTANCE_ENGINE || 'chromium';
const STAGING_URL = process.env.ACCEPTANCE_URL || 'https://staging.social-momentum-8zq.pages.dev';
const OUT = process.env.ACCEPTANCE_OUT || `/tmp/FACTS-d147.${ENGINE}.json`;
const SHOTS = process.env.ACCEPTANCE_SHOTS || '/tmp/shots-d147';
const QA_TOKEN = process.env.QA_TOKEN || '';
const QA_TOKEN2 = process.env.QA_TOKEN2 || '';
const QA_USER = JSON.parse(process.env.QA_USER_JSON || 'null');
const QA_USER2 = JSON.parse(process.env.QA_USER2_JSON || 'null');
if (!QA_TOKEN || !QA_TOKEN2 || !QA_USER || !QA_USER2) {
  console.error('FATAL: QA_TOKEN / QA_TOKEN2 / QA_USER_JSON / QA_USER2_JSON not provided by the runner');
  process.exit(2);
}

const STAMP = new Date().toISOString();
const RUN_TAG = `QA2 ${STAMP.slice(0, 16)}`;
const PROJECT_NAME = `${RUN_TAG} leaveproject`;

const steps = [];
const result = { engine: ENGINE, url: STAGING_URL, time: STAMP, steps, projectName: PROJECT_NAME };
const step = async (name, fn) => {
  const t0 = Date.now();
  try {
    await fn();
    steps.push({ name, pass: true, ms: Date.now() - t0 });
    console.log(`PASS ${name} (${Date.now() - t0}ms)`);
  } catch (e) {
    steps.push({ name, pass: false, ms: Date.now() - t0, error: String(e).slice(0, 300) });
    console.log(`FAIL ${name}: ${String(e).slice(0, 300)}`);
  }
};

const waitAppVisible = (page) =>
  page.waitForFunction(() => ((document.querySelector('#root')?.innerText) || '').trim().length > 10, null, { timeout: 30000 });

(async () => {
  let browser;
  try {
    const fs = await import('node:fs');
    fs.mkdirSync(SHOTS, { recursive: true });
    browser = await (ENGINE === 'webkit' ? webkit : chromium).launch();
    const ownerCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const memberCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const shot = async (page, n) => page.screenshot({ path: `${SHOTS}/${n}.png` }).catch(() => {});

    // Sign in by planting the session token (the host runner read it from the
    // sessions table — qa-* rows ONLY).
    const openAs = async (page, token, user, landing = '/') => {
      await page.goto(`${STAGING_URL}/auth`, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.evaluate(([t, u]) => {
        localStorage.clear();
        localStorage.setItem('momentum_session_token', t);
        localStorage.setItem('momentum_session_expiry', new Date(Date.now() + 864e5).toISOString());
        localStorage.setItem('momentum_user_cache', JSON.stringify(u));
      }, [token, user]);
      await page.goto(`${STAGING_URL}${landing}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await waitAppVisible(page);
    };

    const owner = await ownerCtx.newPage();
    const member = await memberCtx.newPage();

    // 1. Owner creates a PUBLIC project so the member can find it
    await step('owner signs in and creates a public project', async () => {
      await openAs(owner, QA_TOKEN, QA_USER);
      await owner.getByText('qa-bot').first().waitFor({ timeout: 30000 });
      await owner.getByRole('button', { name: 'New', exact: true }).first().click();
      await owner.getByRole('menuitem', { name: 'New Project' }).click();
      await owner.locator('#name').fill(PROJECT_NAME);
      await shot(owner, '01-owner-form');
      await owner.getByRole('button', { name: /Create (Public|Private) Project/ }).click();
      await owner.getByText(PROJECT_NAME).first().waitFor({ timeout: 20000 });
      await shot(owner, '01-owner-created');
    });

    // 2. Member joins from the Public Projects tab
    await step('member joins the project (Public Projects tab → Join Project)', async () => {
      await openAs(member, QA_TOKEN2, QA_USER2, '/projects');
      await member.getByText('qa-bot2-r89').first().waitFor({ timeout: 30000 });
      await member.getByRole('tab', { name: /Public Projects/i }).click();
      await member.getByText(PROJECT_NAME).first().waitFor({ timeout: 20000 });
      await member.getByRole('button', { name: /Join Project/i }).first().click();
      await member.waitForURL(/\/projects\/\d+/, { timeout: 20000 });
      await member.getByText(PROJECT_NAME).first().waitFor({ timeout: 20000 });
      await shot(member, '02-member-joined');
    });

    // 3. THE D-147 PATH: member leaves via Project Settings
    await step('member leaves the project (Project Settings → Leave Project — D-147 path)', async () => {
      await member.getByRole('button', { name: 'Project Settings' }).first().click({ timeout: 20000 });
      await member.getByRole('button', { name: 'Leave Project' }).first().waitFor({ timeout: 10000 });
      await shot(member, '03-settings-dialog');
      // Danger zone button opens the confirmation dialog…
      await member.getByRole('button', { name: 'Leave Project' }).first().click();
      // …whose Leave Project button is the LAST one on screen.
      await member.getByRole('button', { name: 'Leave Project' }).last().click({ timeout: 10000 });
      // Success: handleLeaveProject navigates back to /projects (pre-#90 this
      // was the silent 400: "Couldn't leave the project" toast, no navigation).
      await member.waitForURL(/\/projects$/, { timeout: 20000 });
      await shot(member, '03-member-left');
    });

    // 4. Member rejoins; owner removes them via the members dialog
    await step('member rejoins, owner removes them (Remove Member — D-147 path 2)', async () => {
      // Member rejoins from the Public tab
      await openAs(member, QA_TOKEN2, QA_USER2, '/projects');
      await member.getByRole('tab', { name: /Public Projects/i }).click();
      await member.getByText(PROJECT_NAME).first().waitFor({ timeout: 20000 });
      await member.getByRole('button', { name: /Join Project/i }).first().click();
      await member.waitForURL(/\/projects\/\d+/, { timeout: 20000 });
      await shot(member, '04-member-rejoined');

      // Owner opens the project and removes the member
      await openAs(owner, QA_TOKEN, QA_USER, '/projects');
      await owner.getByText(PROJECT_NAME).first().waitFor({ timeout: 20000 });
      await owner.getByText(PROJECT_NAME).first().click();
      await owner.waitForURL(/\/projects\/\d+/, { timeout: 20000 });
      await owner.getByTitle('View Members').first().click();
      const dialog = owner.locator('[role="dialog"]');
      await dialog.getByText('qa-bot2-r89').first().waitFor({ timeout: 15000 });
      await shot(owner, '04-members-dialog');
      await dialog.locator('button:has(svg.lucide-settings)').first().click();
      await owner.getByRole('menuitem', { name: 'Remove from team' }).click();
      await owner.getByRole('button', { name: 'Remove Member' }).click();
      // Success proof: "Member removed." toast + the member gone from the dialog
      await owner.getByText('Member removed.').first().waitFor({ timeout: 15000 });
      await shot(owner, '04-member-removed');
      await owner.waitForTimeout(2000);
      const still = await dialog.getByText('qa-bot2-r89').first().isVisible({ timeout: 5000 }).catch(() => false);
      if (still) throw new Error('member still listed in Team Members after removal');
      await dialog.getByRole('button', { name: 'Close' }).first().click().catch(() => {});
    });

    // 5. Cleanup: owner deletes the project through the UI (core-suite pattern)
    await step('cleanup: owner deletes the project via UI', async () => {
      await owner.getByRole('button', { name: 'Project Settings' }).first().click({ timeout: 20000 });
      await owner.getByRole('button', { name: 'Delete Project' }).click();
      await shot(owner, '05-delete-confirm');
      await owner.getByRole('button', { name: 'Delete Everything' }).click();
      await owner.waitForTimeout(4000);
      const still = await owner.getByText(PROJECT_NAME).first().isVisible({ timeout: 8000 }).catch(() => false);
      if (still) throw new Error('project still visible after delete');
      await shot(owner, '05-cleaned');
    });
  } catch (e) {
    result.fatal = String(e).slice(0, 300);
  } finally {
    await browser?.close().catch(() => {});
  }

  result.browserPass = !result.fatal && steps.length > 0 && steps.every((s) => s.pass);
  const { writeFileSync } = await import('node:fs');
  writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n');
  console.log(`D147 PHASE ${ENGINE}: ${result.browserPass ? 'PASS' : 'FAIL'} (${steps.filter((s) => s.pass).length}/${steps.length})`);
  process.exit(result.browserPass ? 0 : 1);
})();
