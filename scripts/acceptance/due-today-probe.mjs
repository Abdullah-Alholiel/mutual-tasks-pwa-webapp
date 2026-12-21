#!/usr/bin/env node
// ============================================================================
// DUE-TODAY PROBE (D-106 item 1 / D-130, run 76) — host-side Playwright leg.
// ============================================================================
// Regression probe for the run-54 due-today crash class: qa-bot creates a task
// due TODAY, then re-visits Home and Projects. The run-54 crash was a persisted
// React Query cache desync after a deploy (promoted cache written by an older
// bundle, then re-hydrated by a newer one against different query shapes).
// This probe runs against the DEPLOYED staging preview (same env contract as
// acceptance.mjs) and FAILS on any pageerror / error-boundary text / failed
// API response on those two screens, with and without a pre-seeded persisted
// query cache (simulating the post-promote "old cache, new bundle" state).
//
// The runner (run-acceptance.sh) invokes this BETWEEN the two engine runs and
// feeds it QA_TOKEN / QA_USER_JSON / ACCEPTANCE_URL / ACCEPTANCE_OUT, identical
// to acceptance.mjs's contract. Exit 0 iff the probe passed both rounds.
// ============================================================================
import { chromium } from '/deps/node_modules/playwright/index.mjs';

const STAGING_URL = process.env.ACCEPTANCE_URL || 'https://staging.social-momentum-8zq.pages.dev';
const OUT = process.env.ACCEPTANCE_OUT || '/tmp/FACTS.duetoday.json';
const QA_TOKEN = process.env.QA_TOKEN || '';
const QA_USER = JSON.parse(process.env.QA_USER_JSON || 'null');
if (!QA_TOKEN || !QA_USER) {
  console.error('FATAL: QA_TOKEN / QA_USER_JSON not provided by the runner');
  process.exit(2);
}

const STAMP = new Date().toISOString();
const TASK_TITLE = `QA ${STAMP.slice(0, 16)} due-today`;
const steps = [];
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

// Sentry must never swallow/report in-suite: not touched here. The app's
// GlobalErrorBoundary renders this text when React crashes — its presence = fail.
const BOUNDARY_TEXT = 'something went wrong';

const watchPage = (page, sink) => {
  page.on('pageerror', (e) => sink.pageErrors.push(String(e).slice(0, 300)));
  page.on('response', (r) => {
    if ((r.url().includes('/api/') || r.url().includes('/rest/v1/')) && r.status() >= 400) {
      sink.badResponses.push(`${r.status()} ${r.url().split('?')[0]}`);
    }
  });
};

const visitHomeAndProjects = async (page) => {
  await page.goto(`${STAGING_URL}/`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(
    () => ((document.querySelector('#root')?.innerText) || '').trim().length > 10,
    null, { timeout: 30000 },
  );
  // Signed-in home: the "Today" due-today section must render its heading.
  const homeText = await page.evaluate(() => document.querySelector('#root')?.innerText || '');
  if (!/today/i.test(homeText)) throw new Error('Home: no Today section visible');
  // Projects screen: MainTabsShell renders Home/Projects/Friends/Profile as an
  // embla carousel (routes stay on one bundle); the nav is NavLink to=/projects
  // (MobileNav). Clicking it drives the same embla slide-to + lazy render path
  // the crash class lives on.
  await page.locator('a[href="/projects"]').first().click();
  await page.waitForFunction(
    () => /project/i.test((document.querySelector('#root')?.innerText) || ''),
    null, { timeout: 30000 },
  );
  if ((await page.evaluate(() => document.querySelector('#root')?.innerText || '')).toLowerCase().includes(BOUNDARY_TEXT)) {
    throw new Error('error boundary rendered on Projects');
  }
};

const browser = await chromium.launch();
const result = {
  phase: 'due-today', url: STAGING_URL, time: STAMP, taskTitle: TASK_TITLE, steps,
};
let context;
try {
  context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const sink = { pageErrors: [], badResponses: [] };
  watchPage(page, sink);

  // Sign in as qa-bot (token injection = the app's own storage contract).
  await step('sign in as @qa-bot', async () => {
    await page.goto(`${STAGING_URL}/`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((rs) => Promise.all(rs.map((r) => r.unregister()))));
    await page.evaluate(() => caches.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k)))));
    await page.evaluate(([t, u]) => {
      localStorage.setItem('momentum_session_token', t);
      localStorage.setItem('momentum_session_expiry', new Date(Date.now() + 864e5).toISOString());
      localStorage.setItem('momentum_user_cache', JSON.stringify(u));
    }, [QA_TOKEN, QA_USER]);
    await page.goto(`${STAGING_URL}/`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.getByText('qa-bot').first().waitFor({ timeout: 30000 });
  });

  // Create a task due TODAY (default new-task dueDate is end-of-today).
  // D-133: TaskForm.tsx:670 disables "Create Task" until a project is
  // selected (!project). Create a dedicated QA project via the UI first and
  // select it in the project combobox, then fill the title and submit.
  // The host runner's 'QA ' sweep removes the project (D-045 zero-leftover);
  // the probe's own finally-cleanup still deletes the TASK (personal tasks
  // live outside any project sweep).
  // NAME lives at this scope — the task step selects it in the combobox
  // (run 79: a const inside the project step is not visible there).
  const NAME = `QA ${STAMP.slice(0, 16)} due-today project`;
  await step('create a due-today project via the UI', async () => {
    await page.getByRole('button', { name: 'New', exact: true }).first().click();
    await page.getByRole('menuitem', { name: 'New Project', exact: true }).first().click();
    await page.locator('#name').fill(NAME);
    await page.getByRole('button', { name: /Create (Public|Private) Project/i }).last().click();
    // The new project must actually appear before the task form can use it.
    await page.getByText(NAME).first().waitFor({ timeout: 20000 });
    result.projectName = NAME;
    // Creating a project NAVIGATES to /projects/<id> (run 79 live proof:
    // the URL lands on the project page, so the Home dropdown is gone and
    // the next step's 'New Task' menuitem would never resolve). Return to
    // Home first — the dropdown lives there.
    await page.locator('a[href="/"]').first().click();
    await page.waitForURL(/\/(\?.*)?$/, { timeout: 15000 }).catch(async () => {
      await page.waitForFunction(() => location.pathname === '/', null, { timeout: 10000 });
    });
    await page.getByText('qa-bot').first().waitFor({ timeout: 30000 });
  });
  await step('create a due-today task', async () => {
    await page.getByRole('button', { name: 'New', exact: true }).first().click();
    await page.getByRole('menuitem', { name: 'New Task', exact: true }).first().click();
    await page.locator('#title').fill(TASK_TITLE);
    const due = await page.evaluate(() => document.querySelector('#title') !== null);
    if (!due) throw new Error('task form did not open');
    // Select the due-today project in the combobox (unblocks the submit).
    await page.getByRole('combobox').first().click();
    // Match THIS run's exact project name (reviewer MINOR, run 79: a pattern
    // match could pick a stale leftover QA project from a failed earlier run).
    await page.getByRole('option', { name: NAME }).first().click();
    // Poll until Create Task enables (reviewer IMPORTANT, run 79: React has
    // not re-rendered synchronously after the Select — a one-shot evaluate
    // can read the still-stale disabled state and fail the step falsely).
    await page.waitForFunction(
      () => {
        const b = [...document.querySelectorAll('button[type="submit"]')]
          .find((x) => /Create Task/i.test(x.textContent || ''));
        return !!b && !b.disabled;
      }, null, { timeout: 10000 },
    );
    await page.getByRole('button', { name: /Create Task/i }).click();
    await page.getByText(TASK_TITLE).first().waitFor({ timeout: 20000 });
  });

  // Round A — clean localStorage: revisit Home + Projects, expect no crash.
  await step('round A: revisit Home + Projects (clean cache)', async () => {
    await visitHomeAndProjects(page);
    if (sink.pageErrors.length) throw new Error(`page errors: ${sink.pageErrors[0]}`);
    const bad = sink.badResponses.filter((r) => !r.startsWith('401') && !r.startsWith('403'));
    if (bad.length) throw new Error(`rejected API calls: ${bad[0]}`);
  });

  // Round B — poisoned cache: seed a stale persisted React Query cache (the
  // post-promote "old cache, new bundle" state) then revisit. The app must
  // recover, not crash. The seeded busters value MATCHES the app's current
  // buster (reviewer IMPORTANT, run 77: a buster mismatch makes persist's
  // restore DISCARD the cache, which tests the wrong path) while the query
  // shape inside is legacy — so restore actually rehydrates stale shapes.
  await step('round B: revisit with a stale persisted cache seeded', async () => {
    // Derive the app's effective buster the SAME way App.tsx does (reviewer
    // round 3, run 77): /version.json commit first, then the build-time define
    // global, then 'no-buster'. Reading only the define global is wrong —
    // on a normal deploy the app's buster is the version.json commit.
    const appBuster = await page.evaluate(async () => {
      try {
        const res = await fetch('/version.json', { cache: 'no-store' });
        if (res.ok) {
          const v = await res.json();
          if (typeof v.commit === 'string' && v.commit) return v.commit;
        }
      } catch { /* fall through */ }
      return window.__MOMENTUM_BUILD_COMMIT__ || 'no-buster';
    });
    await page.evaluate(([buster]) => {
      const fake = {
        clientState: {
          mutations: [],
          queries: [
            {
              queryKey: ['tasks', 'legacy-shape-from-an-older-bundle'],
              queryHash: '["tasks","legacy-shape-from-an-older-bundle"]',
              state: {
                data: [{ id: 'legacy', title: 'legacy', status: 'pending' }],
                dataUpdateCount: 1, dataUpdatedAt: Date.now() - 86400000,
                error: null, errorUpdateCount: 0, errorUpdatedAt: 0,
                fetchFailureCount: 0, fetchFailureReason: null, fetchMeta: null,
                isInvalidated: false, status: 'success', fetchStatus: 'idle',
              },
            },
          ],
        },
        // v5 shape (reviewer round 2, run 77): persist.js writes a STRING
        // `buster` field and restore compares persistedClient.buster !==
        // buster — a `busters` array is the v3 shape and would make restore
        // DISCARD the cache (wrong path).
        buster: buster,
        timestamp: Date.now() - 3600000,
      };
      // The persister's real key is unknown by design (single-owner is not part
      // of the contract); seed BOTH the conventional key and a prefixed one.
      localStorage.setItem('momentum-query-cache', JSON.stringify(fake));
      const prefixed = {};
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k !== 'momentum-query-cache') prefixed[k] = localStorage.getItem(k);
      }
      prefixed['momentum-query-cache'] = JSON.stringify(fake);
      localStorage.clear();
      for (const [k, v] of Object.entries(prefixed)) localStorage.setItem(k, v);
    }, [appBuster]);
    await visitHomeAndProjects(page);
    if (sink.pageErrors.length) throw new Error(`page errors with stale cache: ${sink.pageErrors[0]}`);
    // Reviewer MINOR (run 77): Round B must report rejected API calls too.
    const bad = sink.badResponses.filter((r) => !r.startsWith('401') && !r.startsWith('403'));
    if (bad.length) throw new Error(`rejected API calls with stale cache: ${bad[0]}`);
  });

  // Cleanup: delete the due-today task via the UI. Personal tasks live in no
  // project, so the host runner's 'QA ' PROJECT sweep cannot remove this row —
  // the probe MUST delete it here or fail (zero-leftover contract, D-045).
  //
  // Run-80 live-debugged failure chain (root cause of the run-79 acc run-4
  // 5/6 FAIL — NOT the confirm-label PR #82 guessed at):
  //  1. The task title 'QA <stamp> due-today' is a PREFIX of the project name
  //     'QA <stamp> due-today project'. getByText(...).first() resolves to the
  //     PROJECT BADGE inside the card (earlier in DOM order than the title h3),
  //     and the badge onClick NAVIGATES to /projects/<id> (TaskCard.tsx:360)
  //     — the TaskViewModal never opens and 'Delete Task' never appears.
  //     Fix: click the CARD itself (role=article, aria-label 'Task: <title>'),
  //     filtered by the exact title text inside it (the title is unique per
  //     run via STAMP), and click the title element — never the badge.
  //  2. The delete chain is THREE confirms deep (live-proven run 80):
  //     card → modal footer 'Delete Task' (TaskViewModal.tsx:380 trigger,
  //     visible only when canModify && onDelete — qa-bot owns the project, so
  //     it renders) → AlertDialog action 'Delete' (TaskViewModal.tsx:405) →
  //     Index.tsx 'Delete task?' dialog button 'Delete Task' (Index.tsx:1445)
  //     → the row detaches. Both .first()/.last() guesses in earlier PRs
  //     matched the wrong element; each step waits explicitly below.
  const deleteViaCard = async (page, title) => {
    await page.goto(`${STAGING_URL}/`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(
      () => ((document.querySelector('#root')?.innerText) || '').trim().length > 10,
      null, { timeout: 30000 },
    );
    const card = page
      .locator('[role="article"][aria-label^="Task:"]')
      .filter({ has: page.getByText(title, { exact: true }) })
      .first();
    await card.waitFor({ timeout: 20000 });
    // Click the title heading INSIDE the card (dead-center of the header row;
    // the project badge sits above it and navigates — avoid it), which bubbles
    // to the card's onClick (handleCardClick → openTaskView).
    await card.getByText(title, { exact: true }).click();
    // Scope every confirm locator to the TOPMOST OPEN dialog (reviewer MINOR,
    // run 80: bare page-wide .first() relies on DOM order if an earlier dialog
    // stays mounted). The three dialogs open strictly in sequence.
    const topDialog = () => page.locator('[role="dialog"], [role="alertdialog"]').filter({ has: page.locator(':scope button:visible') }).last();
    const modalDel = topDialog().getByRole('button', { name: 'Delete Task' }).first();
    await modalDel.waitFor({ timeout: 10000 });
    await modalDel.click();
    const alDelete = topDialog().getByRole('button', { name: /^Delete$/ }).first();
    await alDelete.waitFor({ timeout: 10000 });
    await alDelete.click();
    const pageDel = topDialog().getByRole('button', { name: 'Delete Task' }).first();
    await pageDel.waitFor({ timeout: 10000 });
    await pageDel.click();
    await card.waitFor({ state: 'detached', timeout: 15000 });
  };
  await step('cleanup: delete the due-today task', async () => {
    await deleteViaCard(page, TASK_TITLE);
    result.taskDeleted = true;
  });
} catch (e) {
  result.fatal = String(e).slice(0, 300);
} finally {
  // Cleanup-in-finally (reviewer IMPORTANT, run 77): if a mid-suite step throws
  // BEFORE the cleanup step runs, the due-today task would be left behind and
  // later sweeps would find it (zero-leftover contract, D-045). Try the UI
  // delete here too; a failure here must not mask the original error, and the
  // host runner's creator_id-scoped defensive sweep is the backstop.
  if (!result.taskDeleted) {
    try {
      const page = context?.pages()[0];
      if (page) {
        await deleteViaCard(page, TASK_TITLE);
        result.taskDeleted = true;
        result.cleanedInFinally = true;
      }
    } catch { /* best-effort; the host sweep is the backstop */ }
  }
  await context?.close().catch(() => {});
  await browser.close().catch(() => {});
}

result.dueTodayPass = !result.fatal && steps.length > 0 && steps.every((s) => s.pass);
//eslint-disable-next-line no-undef
const { writeFileSync, mkdirSync } = await import('node:fs');
try { mkdirSync(OUT.slice(0, OUT.lastIndexOf('/')), { recursive: true }); } catch {}
writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n');
console.log(`DUE-TODAY PROBE: ${result.dueTodayPass ? 'PASS' : 'FAIL'} (${steps.filter((s) => s.pass).length}/${steps.length})`);
process.exit(result.dueTodayPass ? 0 : 1);
