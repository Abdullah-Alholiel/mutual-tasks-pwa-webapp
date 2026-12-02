// Find WHEN the Error boundary renders: poll for 'Page Error' visibility right after load,
// and capture the React error report that React logs via reportError / window.reportError.
import { createRequire } from 'node:module';
const require = createRequire('/home/ubuntu/projects/mutual-tasks-pwa-webapp/scripts/acceptance/.pw/');
const { chromium } = require('playwright');
const { execSync } = await import('node:child_process');
const STAGING = 'https://staging.social-momentum-8zq.pages.dev';
const sql = (q) => execSync(`docker exec momentum-db psql -U supabase_admin -d postgres -t -A -c "${q}"`).toString().trim();

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.addInitScript(() => {
  window.__r41 = { events: [] };
  const push = (kind, txt) => { try { window.__r41.events.push(`[${kind}] ${String(txt).slice(0, 2000)}`); } catch {} };
  window.addEventListener('error', (e) => push('error', e.message + ' @ ' + e.filename + ':' + e.lineno + ' stack: ' + (e.error && e.error.stack ? e.error.stack.slice(0, 1800) : 'none')));
  window.addEventListener('unhandledrejection', (e) => push('rejection', String(e.reason && (e.reason.stack || e.reason.message || e.reason)).slice(0, 2000)));
  // React 19 calls window.reportError / console.error in dev; in prod builds it rethrows.
  const origErr = console.error.bind(console);
  console.error = (...a) => { push('console.error', a.map(x => { try { return x && x.stack ? x.stack : (typeof x === 'object' ? JSON.stringify(x).slice(0, 500) : String(x)); } catch { return String(x); } }).join(' | ')); origErr(...a); };
  const origReport = window.reportError;
  if (origReport) window.reportError = (e) => { push('reportError', e && e.stack ? e.stack : String(e)); return origReport.call(window, e); };
  // Hook Error.prototype.stack access? Too invasive. Instead: wrap window.onerror too.
});
try {
  await page.goto(STAGING + '/projects', { waitUntil: 'networkidle', timeout: 45000 });
  await page.evaluate(([t, u]) => {
    localStorage.setItem('momentum_session_token', t);
    localStorage.setItem('momentum_session_expiry', new Date(Date.now() + 864e5).toISOString());
    localStorage.setItem('momentum_user_cache', u);
  }, [process.env.QA_TOKEN, process.env.QA_USER_JSON]);
  // Listen on the NEW document — init scripts re-run after cross-document navigation.
  await page.goto(STAGING + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  // Poll every 300ms for the boundary or content, up to 8s.
  let sawBoundaryAt = -1, sawContentAt = -1;
  for (let i = 0; i < 27; i++) {
    const st = await page.evaluate(() => ({
      boundary: !!document.body && document.body.innerText.includes('Page Error'),
      content: !!document.body && (document.body.innerText.includes('Left Behind') || document.body.innerText.includes('Needs Action') || document.body.innerText.includes('Home')),
      events: (window.__r41 && window.__r41.events) || [],
      url: location.pathname,
    }));
    if (st.boundary && sawBoundaryAt < 0) { sawBoundaryAt = i * 300; console.log(`t+${sawBoundaryAt}ms BOUNDARY visible; path=${st.url}`); }
    if (st.content && sawContentAt < 0) { sawContentAt = i * 300; console.log(`t+${sawContentAt}ms CONTENT visible; path=${st.url}`); }
    if (st.events.length && i * 300 - (window.__lastLogged || 0) >= 0) { for (const ev of st.events.slice((window.__evIdx) || 0)) { console.log('EVENT:', ev.slice(0, 1500)); } window.__evIdx = st.events.length; }
    if (st.boundary) break;
    await page.waitForTimeout(300);
  }
  const final = await page.evaluate(() => ({ events: (window.__r41 && window.__r41.events) || [], inner: document.body.innerText.slice(0, 600) }));
  console.log('EVENTS TOTAL:', final.events.length);
  for (const ev of final.events) console.log('EVENT:', ev.slice(0, 2000));
  console.log('BODY TEXT:', final.inner.replace(/\n+/g, ' | ').slice(0, 400));
} catch (e) {
  console.error('FATAL', String(e).slice(0, 300));
} finally {
  await browser.close().catch(() => {});
  sql(`DELETE FROM public.completion_logs WHERE user_id=18 AND task_id IN (SELECT id FROM public.tasks WHERE project_id IN (SELECT id FROM public.projects WHERE owner_id=18 AND name='Morning Routine'))`);
  sql(`DELETE FROM public.task_statuses WHERE task_id IN (SELECT id FROM public.tasks WHERE project_id IN (SELECT id FROM public.projects WHERE owner_id=18 AND name='Morning Routine'))`);
  sql(`DELETE FROM public.project_participants WHERE project_id IN (SELECT id FROM public.projects WHERE owner_id=18 AND name='Morning Routine')`);
  sql(`DELETE FROM public.tasks WHERE project_id IN (SELECT id FROM public.projects WHERE owner_id=18 AND name='Morning Routine')`);
  sql(`DELETE FROM public.projects WHERE owner_id=18 AND name='Morning Routine'`);
  console.log('AFTER', sql(`SELECT (SELECT count(*) FROM public.projects WHERE owner_id=18 AND name='Morning Routine')`), 'CLEANUP-DONE');
}
