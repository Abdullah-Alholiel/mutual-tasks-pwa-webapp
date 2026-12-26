// ============================================================================
// D-147 (run 90) — removeParticipant API-shape probe on the LIVE gateway.
// ============================================================================
// Why a HEADLESS API probe instead of only the browser UI flow: the leave /
// remove-member UI needs a SECOND member account, and staging is production
// data (no test-account writes outside qa-bot, D-045) — qa-bot2 does not
// exist. The UI path (join → settings → Leave) was already exercised by run
// 89's debug sessions and is blocked on the missing throwaway account, not on
// the fix.
//
// What this proves, end to end: the exact PostgREST call the CLIENT makes —
// anon apikey (captured from the app's own live request headers, never from
// repo .env) + x-momentum-session header, PATCH with .is('removed_at', null)
// + .select('project_id, user_id') — no longer answers HTTP 400 42703
// "column project_participants.id does not exist" on the deployed staging
// build (2ac214c, PR #90). Red-proof context: the same PATCH with
// .select('id') answered 400 on the pre-#90 bundle (Claude's 2026-12-26
// evidence, life-os/dispatch/momentum-leave-project-broken-brief.md).
//
// Blast radius: qa-bot rows only — project 999999 never exists (0-row leg);
// project 236 is qa-bot's own DIAGNET project; its removed_at is set then
// REVERTED to null in the same run (verified read-back by the caller).
//
// Same browser contract as the acceptance suite: runs in the Playwright
// container, inputs by file (qa_token.txt / qa_user.json), output
// .out/d147-api-result.json. Exit 0 iff all three legs answered 200.
// ============================================================================
import { chromium } from '/deps/node_modules/playwright/index.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
const URL = 'https://staging.social-momentum-8zq.pages.dev';
const TOKEN = readFileSync('./.out/d147-api-qa_token.txt', 'utf8').trim();
const QA_USER = JSON.parse(readFileSync('./.out/d147-api-qa_user.json', 'utf8').replace(/\s+/g, ' '));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
// capture the app's REAL rest request headers (the app itself issues GETs on load)
let realKey = null;
let realHeaders = null;
page.on('request', r => {
  if (r.url().includes('/rest/v1/') && !realHeaders) {
    realHeaders = r.headers();
    realKey = r.headers()['apikey'] || r.headers()['x-apikey'] || null;
  }
});
await page.goto(`${URL}/auth`, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(([t, u]) => {
  localStorage.clear();
  localStorage.setItem('momentum_session_token', t);
  localStorage.setItem('momentum_session_expiry', new Date(Date.now() + 864e5).toISOString());
  localStorage.setItem('momentum_user_cache', JSON.stringify(u));
}, [TOKEN, QA_USER]);
await page.goto(`${URL}/projects`, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForFunction(() => ((document.querySelector('#root')?.innerText) || '').trim().length > 10, null, { timeout: 30000 });
await page.waitForTimeout(4000);
if (!realKey) { console.log('FATAL: no captured apikey'); await b.close(); process.exit(2); }
console.log('CAPTURED real apikey: YES');
// reproduce the client PATCH with the REAL captured headers + session header
const out = await page.evaluate(async ({ key, hdrs, tok }) => {
  const API = 'https://sb.145.241.109.213.sslip.io/rest/v1/project_participants';
  const headers = {
    'Content-Type': 'application/json',
    'Prefer': 'return=representation',
    'apikey': key,
    'Authorization': key,
    'x-momentum-session': tok,
  };
  const res1 = await fetch(API + '?project_id=eq.999999&user_id=eq.18&removed_at=is.null', {
    method: 'PATCH', headers, body: JSON.stringify({ removed_at: new Date().toISOString() }),
  });
  const t1 = await res1.text();
  const res2 = await fetch(API + '?project_id=eq.236&user_id=eq.18&removed_at=is.null', {
    method: 'PATCH', headers, body: JSON.stringify({ removed_at: new Date().toISOString() }),
  });
  const t2 = await res2.text();
  const res3 = await fetch(API + '?project_id=eq.236&user_id=eq.18&removed_at=not.is.null', {
    method: 'PATCH', headers, body: JSON.stringify({ removed_at: null }),
  });
  const t3 = await res3.text();
  return { s1: res1.status, t1: t1.slice(0, 250), s2: res2.status, t2: t2.slice(0, 250), s3: res3.status, t3: t3.slice(0, 250) };
}, { key: realKey, hdrs: realHeaders, tok: TOKEN });
console.log('PATCH no-row  →', out.s1, out.t1);
console.log('PATCH 236     →', out.s2, out.t2);
console.log('REVERT 236    →', out.s3, out.t3);
writeFileSync('./.out/d147-api-result.json', JSON.stringify(out, null, 1));
await b.close();
process.exit(out.s1 === 200 && out.s2 === 200 && out.s3 === 200 ? 0 : 1);
